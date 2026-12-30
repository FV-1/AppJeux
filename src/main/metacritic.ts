// Metascore d'un jeu lu sur sa page publique Metacritic, pour les fiches de Découvrir quand Steam ne le donne pas.
import { debugFetch } from './debugLog'

export interface Metascore {
  score: number
  url: string
}

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppJeux (launcher personnel)' }
/** Réponses gardées pour la session, « pas de note » compris : une fiche rouverte ne relance pas la requête. */
const cache = new Map<string, Metascore | null>()

/** Adresse de la page d'un jeu : « Baldur's Gate 3 » → baldurs-gate-3, « 1666: Amsterdam » → 1666-amsterdam. */
export function metacriticSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Metascore annoncé dans les données structurées de la page (JSON-LD « aggregateRating ») ; null sans note. */
export function parseMetascore(html: string): number | null {
  const m = /"aggregateRating"\s*:\s*\{[^}]*?"ratingValue"\s*:\s*(\d{1,3})/.exec(html)
  if (!m) return null
  const score = Number(m[1])
  return score >= 0 && score <= 100 ? score : null
}

/**
 * Metascore du jeu : la note, null si la page n'existe pas ou que le jeu n'est pas encore noté, undefined si le site
 * n'a pas répondu (à retenter plus tard).
 */
export async function lookupMetascore(name: string): Promise<Metascore | null | undefined> {
  const slug = metacriticSlug(name)
  if (!slug) return null
  if (cache.has(slug)) return cache.get(slug)!
  const url = `https://www.metacritic.com/game/${slug}/`
  try {
    const res = await debugFetch(url, { headers: UA, signal: AbortSignal.timeout(8000) }, 'Découvrir / Metacritic')
    if (!res.ok && res.status !== 404) return undefined
    const score = res.ok ? parseMetascore(await res.text()) : null
    const result = score == null ? null : { score, url }
    cache.set(slug, result)
    return result
  } catch {
    return undefined
  }
}

/** Metascore du jeu, ou null : page absente, jeu pas encore noté, site injoignable. */
export async function metacriticScore(name: string): Promise<Metascore | null> {
  return (await lookupMetascore(name)) ?? null
}
