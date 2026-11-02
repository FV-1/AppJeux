// Wikis Fandom des jeux : personnages, boss, ennemis, armes, objets, pouvoirs et cartes d'un jeu, avec leur
// image et un court résumé, pour compléter les Séries de cartes au-delà de ce que fournit IGDB. Un wiki est
// désigné par son sous-domaine, suivi de sa langue s'il n'est pas en anglais : « hades », « zelda/fr ».
import type { CardKind, WikiPreview } from '@shared/cards'
import { debugFetch } from './debugLog'
import { similarity, titleVariants } from './naming'

/** Une entrée d'un wiki (page de personnage, d'arme…). */
export interface WikiEntry {
  name: string
  image: string
  description?: string
  /** Importance de la page (sa taille) : les personnages principaux ont les pages les plus longues. */
  weight?: number
}

export type WikiFamilies = Partial<Record<CardKind, WikiEntry[]>>

/**
 * Catégories cherchées pour chaque famille, en anglais puis en français (les noms varient d'un wiki à l'autre).
 * Les boss passent avant les personnages : un boss rangé aussi dans « Characters » reste une carte de boss.
 */
export const WIKI_CATEGORIES: Partial<Record<CardKind, string[]>> = {
  boss: ['Bosses', 'Boss'],
  character: ['Characters', 'NPCs', 'NPC', 'Allies', 'Personnages', 'PNJ'],
  enemy: ['Enemies', 'Monsters', 'Creatures', 'Ennemis', 'Monstres', 'Créatures'],
  weapon: ['Weapons', 'Weapon', 'Armes'],
  item: ['Items', 'Equipment', 'Armor', 'Armour', 'Keepsakes', 'Charms', 'Relics', 'Artifacts', 'Consumables', 'Objets', 'Équipement', 'Armures', 'Reliques'],
  spell: ['Spells', 'Abilities', 'Skills', 'Boons', 'Magic', 'Powers', 'Sorts', 'Compétences', 'Pouvoirs'],
  card: ['Cards', 'Cartes']
}

/** Pages au plus lues par famille (une Série reste faisable). */
const FAMILY_READ_MAX = 120
const SUBCATEGORIES_MAX = 15
const THUMB_PX = 600
/** Le wiki français n'est retenu que s'il donne au moins ce nombre de cartes ; sinon, le wiki anglais. */
const FRENCH_MIN_CARDS = 15

interface ApiPage {
  title: string
  ns?: number
  thumbnail?: { source: string }
  extract?: string
  length?: number
}

/** « zelda/fr » → https://zelda.fandom.com/fr/api.php */
const apiUrl = (wiki: string) => {
  const [host, lang] = wiki.split('/')
  return `https://${host}.fandom.com${lang ? `/${lang}` : ''}/api.php`
}

async function api<T>(wiki: string, params: Record<string, string>): Promise<T> {
  const url = apiUrl(wiki) + '?' + new URLSearchParams({ format: 'json', ...params }).toString()
  const res = await debugFetch(url, { headers: { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }, signal: AbortSignal.timeout(15000) }, 'Cartes / Fandom')
  // Sous-domaine ou langue inconnus : 404, ou une page web (« ce wiki n'existe pas ») au lieu de JSON.
  if (res.status === 404 || res.status === 410) throw new NotAWiki()
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${wiki}.fandom.com`)
  if (!(res.headers.get('content-type') ?? '').includes('json')) throw new NotAWiki()
  return (await res.json()) as T
}

class NotAWiki extends Error {}

/** Nom d'un wiki (« Hades Wiki »), ou null s'il n'existe pas. */
async function siteName(wiki: string): Promise<string | null> {
  try {
    const r = await api<{ query?: { general?: { sitename?: string } } }>(wiki, { action: 'query', meta: 'siteinfo', siprop: 'general' })
    return r.query?.general?.sitename ?? null
  } catch (err) {
    if (err instanceof NotAWiki) return null
    throw err
  }
}

/**
 * Identifiant d'un wiki d'après ce que l'on tape : « hades », « hades.fandom.com »,
 * « https://zelda.fandom.com/fr/wiki/Link » ou « zelda/fr ». Null si ce n'est pas une adresse Fandom.
 */
export function normalizeWiki(input: string): string | null {
  const m = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .match(/^([a-z0-9][a-z0-9-]*)(?:\.fandom\.com)?(?:\/([a-z]{2,3}(?:-[a-z]{2,4})?))?(?:\/.*)?$/)
  if (!m) return null
  const lang = m[2] && m[2] !== 'en' && m[2] !== 'wiki' ? m[2] : ''
  return lang ? `${m[1]}/${lang}` : m[1]
}

/** Sous-domaines possibles d'après le titre : « eldenring », « elden-ring », « hades »… */
export function wikiSlugs(title: string): string[] {
  const out: string[] = []
  for (const { term } of titleVariants(title)) {
    const words = term
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
    const w = words[0] === 'the' && words.length > 1 ? words.slice(1) : words
    for (const slug of [w.join(''), w.join('-'), w.length > 2 ? w.slice(0, 2).join('') : '', w[0]?.length >= 5 ? w[0] : '']) if (slug && !out.includes(slug)) out.push(slug)
  }
  return out.slice(0, 6)
}

/** Wiki Fandom du jeu (sous-domaine), ou null s'il n'y en a pas : le nom du wiki doit ressembler au titre. */
export async function findWiki(title: string): Promise<string | null> {
  for (const slug of wikiSlugs(title)) {
    const name = (await siteName(slug))?.replace(/\s*(wiki|fandom)\s*$/i, '').trim()
    if (name && (similarity(name, title) >= 0.5 || similarity(name, titleVariants(title).at(-1)?.term ?? title) >= 0.6)) return slug
  }
  return null
}

/** Titre sans son espace de noms, quelle que soit la langue (« Catégorie:Armes » → « Armes »). */
const bare = (title: string) => title.replace(/^[^:]+:/, '')

/** Pages d'une catégorie (espace principal), et pages de ses sous-catégories sur un niveau. */
async function categoryPages(wiki: string, category: string): Promise<string[]> {
  const list = async (cmtype: 'page' | 'subcat', title: string) =>
    (await api<{ query?: { categorymembers?: { title: string }[] } }>(wiki, { action: 'query', list: 'categorymembers', cmtitle: title, cmtype, cmlimit: '500', ...(cmtype === 'page' ? { cmnamespace: '0' } : {}) })).query?.categorymembers?.map((m) => m.title) ?? []
  const pages = await list('page', `Category:${category}`)
  const subcats = (await list('subcat', `Category:${category}`)).slice(0, SUBCATEGORIES_MAX)
  const hubs = new Set([category, ...subcats.map(bare)].map((t) => t.toLowerCase()))
  for (const sub of subcats) {
    if (pages.length >= FAMILY_READ_MAX) break
    pages.push(...(await list('page', sub)))
  }
  // Pages de synthèse (« Weapons », « List of bosses », « Liste des armes », sous-pages) : pas des cartes.
  return [...new Set(pages)].filter((t) => !hubs.has(t.toLowerCase()) && !/^(list of|liste d|minor |unused )|\/|\((disambiguation|homonymie)\)/i.test(t)).slice(0, FAMILY_READ_MAX)
}

/** Image réduite, résumé (deux phrases) et taille de chaque page ; les pages sans image sont écartées. */
async function pageCards(wiki: string, titles: string[]): Promise<WikiEntry[]> {
  const out: WikiEntry[] = []
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20)
    const r = await api<{ query?: { pages?: Record<string, ApiPage> } }>(wiki, {
      action: 'query',
      titles: chunk.join('|'),
      prop: 'pageimages|extracts|info',
      piprop: 'thumbnail',
      pithumbsize: String(THUMB_PX),
      pilimit: '20',
      exintro: '1',
      explaintext: '1',
      exsentences: '2',
      exlimit: '20'
    })
    const pages = Object.values(r.query?.pages ?? {})
    // Ordre de la catégorie (l'API renvoie les pages dans un ordre quelconque).
    for (const t of chunk) {
      const p = pages.find((x) => x.title === t)
      if (p?.thumbnail?.source) out.push({ name: p.title, image: p.thumbnail.source, description: p.extract?.trim() || undefined, ...(p.length ? { weight: p.length } : {}) })
    }
  }
  return out
}

/** Familles d'un wiki donné (sans vérifier qu'il correspond au jeu). */
async function familiesOf(wiki: string): Promise<WikiFamilies> {
  const names = [...new Set(Object.values(WIKI_CATEGORIES).flat())] as string[]
  const info = await api<{ query?: { pages?: Record<string, { title: string; categoryinfo?: { pages?: number; subcats?: number } }> } }>(wiki, {
    action: 'query',
    prop: 'categoryinfo',
    titles: names.map((n) => `Category:${n}`).join('|')
  })
  const exists = new Set(
    Object.values(info.query?.pages ?? {})
      .filter((p) => (p.categoryinfo?.pages ?? 0) + (p.categoryinfo?.subcats ?? 0) > 0)
      .map((p) => bare(p.title))
  )
  const families: WikiFamilies = {}
  const taken = new Set<string>()
  for (const [kind, categories] of Object.entries(WIKI_CATEGORIES) as [CardKind, string[]][]) {
    const titles: string[] = []
    for (const c of categories.filter((x) => exists.has(x))) {
      if (titles.length >= FAMILY_READ_MAX) break
      titles.push(...(await categoryPages(wiki, c)))
    }
    // Une page dans deux familles (boss aussi rangé dans « Characters ») : la première famille la garde.
    const own = [...new Set(titles)].filter((t) => !taken.has(t)).slice(0, FAMILY_READ_MAX)
    for (const t of own) taken.add(t)
    if (own.length) families[kind] = await pageCards(wiki, own)
  }
  return families
}

const cardCount = (f: WikiFamilies) => Object.values(f).reduce((t, l) => t + (l?.length ?? 0), 0)

export interface WikiChoice {
  /** Wiki imposé (choisi à la main ou celui d'une Série déjà faite) ; null : aucun wiki. Absent : recherche. */
  wiki?: string | null
}

/**
 * Familles de cartes d'un jeu d'après son wiki Fandom : le wiki imposé, sinon celui retrouvé d'après le titre,
 * en français s'il donne assez de cartes. Null si le jeu n'a pas de wiki ; une erreur réseau est remontée (la
 * Série sera complétée plus tard).
 */
export async function wikiFamilies(title: string, choice: WikiChoice = {}): Promise<{ wiki: string; families: WikiFamilies } | null> {
  if (choice.wiki === null) return null
  if (choice.wiki) return (await siteName(choice.wiki)) ? { wiki: choice.wiki, families: await familiesOf(choice.wiki) } : null
  const wiki = await findWiki(title)
  if (!wiki) return null
  // Même wiki en français : son nom peut être traduit (« Sorceleur Wiki »), il n'est donc pas comparé au titre.
  if (await siteName(`${wiki}/fr`)) {
    const fr = await familiesOf(`${wiki}/fr`)
    if (cardCount(fr) >= FRENCH_MIN_CARDS) return { wiki: `${wiki}/fr`, families: fr }
  }
  return { wiki, families: await familiesOf(wiki) }
}

/** Aperçu d'un wiki tapé à la main : son nom et le nombre de cartes par famille. */
export async function previewWiki(input: string): Promise<WikiPreview> {
  const wiki = normalizeWiki(input)
  if (!wiki) throw new Error('Adresse de wiki Fandom invalide (ex. hades, zelda/fr ou https://hades.fandom.com)')
  const name = await siteName(wiki)
  if (!name) throw new Error(`Aucun wiki Fandom à l'adresse ${apiUrl(wiki).replace('/api.php', '')}`)
  const families = await familiesOf(wiki)
  return { wiki, name, families: Object.fromEntries(Object.entries(families).map(([k, l]) => [k, l?.length ?? 0])) }
}
