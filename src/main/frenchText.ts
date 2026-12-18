// Présentations en français : quand Steam ou IGDB ne donnent qu'un texte en anglais (ou rien), l'introduction
// de l'article de Wikipédia en français prend sa place.
import type { Fiche } from '@shared/types'
import { debugFetch } from './debugLog'
import { normalize, titleVariants } from './naming'
import { htmlToText } from './sources'

const UA = { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }

// Mots-outils propres à chaque langue. Ceux qui existent dans les deux (« a », « on », « or », « an », « but »,
// « son », « plus ») ne comptent pas.
const FR_WORDS = new Set('le la les de des du un une et est en dans pour par sur avec qui que au aux ses sa ce cette il ils elle elles ou mais leur leurs sont être été entre vous votre vos nous notre l d qu'.split(' '))
const EN_WORDS = new Set('the and of to in is are you your with for it its this that be by from will can their they them have has been into which while'.split(' '))

/** Le texte est-il surtout en français ? Faux pour un texte vide ou sans mot-outil reconnu. */
export function looksFrench(text: string | undefined): boolean {
  if (!text) return false
  let fr = 0
  let en = 0
  for (const w of text.toLowerCase().split(/[^a-zà-ÿœæ]+/)) {
    if (FR_WORDS.has(w)) fr++
    else if (EN_WORDS.has(w)) en++
  }
  return fr > en
}

/** Fiche dont la présentation est absente ou surtout en anglais (fiches et présentations écrites à la main exceptées). */
export function needsFrench(f: Fiche): boolean {
  if (f.source === 'manual' || f.descriptionSource) return false
  const body = f.description ?? htmlToText(f.descriptionHtml)
  return !looksFrench([f.summary, body].filter(Boolean).join('\n'))
}

/** Une page de résultat de la recherche Wikipédia. */
export interface WikiPage {
  title: string
  index?: number
  /** Description courte de Wikidata (« jeu vidéo de 2018 »). */
  description?: string
  extract?: string
  fullurl?: string
}

// Pages qui parlent d'un jeu sans être son article : séries, listes, personnages, films, années…
const NOT_AN_ARTICLE = /série|liste|personnage|film|glossaire|franchise|événement|organisation|entreprise|studio/i

const isGameArticle = (p: WikiPage) => {
  const about = p.description ?? p.extract?.slice(0, 200) ?? ''
  return /\bjeux? vid/i.test(about) && !NOT_AN_ARTICLE.test(about)
}

/** Noms acceptés pour l'article : le nom du jeu, sans symbole, sans mention d'édition (« Deluxe », « Remastered »…). */
const namesOf = (title: string) => new Set(titleVariants(title).filter((v) => !v.strict).map((v) => normalize(v.term)))

/**
 * Article d'un jeu parmi les résultats de la recherche : le mieux classé qui parle d'un jeu vidéo et porte son
 * nom, à la précision entre parenthèses près (« Raft (jeu vidéo) »). Un nom seulement proche ne suffit pas :
 * « Outlast » n'est pas « Outlast 2 ».
 */
export function pickArticle(title: string, pages: WikiPage[]): WikiPage | null {
  const names = namesOf(title)
  const ranked = [...pages].sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
  return (
    ranked.find((p) => {
      if (!isGameArticle(p)) return false
      const base = p.title.replace(/\s*\([^)]*\)\s*$/, '')
      return [...namesOf(base)].some((n) => names.has(n))
    }) ?? null
  )
}

/** Introduction de Wikipédia en paragraphes, sans les noms japonais, chinois ou coréens entre parenthèses. */
export function cleanExtract(text: string): string {
  return text
    .replace(/\s*\([^()]*[぀-ヿ㐀-鿿가-힯][^()]*\)/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]+([,.])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n\n')
}

/** Accroche : le premier paragraphe, réduit à ses premières phrases s'il dépasse `max` caractères. */
export function leadOf(text: string, max = 320): string {
  const first = text.split(/\n\s*\n/)[0].trim()
  if (first.length <= max) return first
  // Une phrase finit par un point suivi d'une majuscule : « R.E.P.O. (The… » n'est pas coupé.
  const sentences = first.split(/(?<=[.!?…])\s+(?=[A-ZÀ-Ý«])/)
  let out = ''
  for (const s of sentences) {
    if (out && out.length + s.length + 1 > max) break
    out = out ? `${out} ${s}` : s
  }
  return out
}

export interface FrenchText {
  summary: string
  description: string
  url: string
}

/** Wikipédia refuse pour l'instant les requêtes (trop de demandes) ou ne répond pas : à retenter plus tard. */
export class WikipediaUnavailable extends Error {}

/**
 * Introduction de l'article de Wikipédia en français consacré à un jeu ; null si Wikipédia n'en a pas.
 * Une seule requête : recherche « <nom> jeu vidéo » avec les introductions des cinq premiers résultats.
 */
export async function wikipediaFr(title: string): Promise<FrenchText | null> {
  const term = title.replace(/[™®©]/g, '').trim()
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    generator: 'search',
    gsrsearch: `${term} jeu vidéo`,
    gsrlimit: '5',
    prop: 'extracts|description|info',
    inprop: 'url',
    exintro: '1',
    explaintext: '1',
    exlimit: '5',
    redirects: '1'
  })
  let res: Response
  try {
    res = await debugFetch(`https://fr.wikipedia.org/w/api.php?${params}`, { headers: UA, signal: AbortSignal.timeout(15000) }, 'Fiches / Wikipédia')
  } catch (err) {
    throw new WikipediaUnavailable(String(err))
  }
  if (res.status === 429 || res.status >= 500) throw new WikipediaUnavailable(`${res.status} ${res.statusText}`)
  if (!res.ok) return null
  const r = (await res.json()) as { query?: { pages?: WikiPage[] } }
  const page = pickArticle(title, r.query?.pages ?? [])
  const description = page?.extract ? cleanExtract(page.extract) : ''
  if (!page || description.length < 60) return null
  return {
    summary: leadOf(description),
    description,
    url: page.fullurl ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`
  }
}

/** Fiche avec la présentation de Wikipédia ; le résumé d'origine est gardé s'il est déjà en français. */
export function withFrench(f: Fiche, t: FrenchText, now = Date.now()): Fiche {
  return {
    ...f,
    summary: looksFrench(f.summary) ? f.summary : t.summary,
    description: t.description,
    descriptionHtml: undefined,
    descriptionSource: 'wikipedia',
    descriptionUrl: t.url,
    frenchCheckedAt: now
  }
}
