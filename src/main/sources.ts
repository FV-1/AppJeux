// Sources en ligne des Fiches : Steam (sans clé), IGDB et SteamGridDB (clés gratuites, facultatives).
import type { ControllerSupport, EmuSystem, TimeToBeat, Fiche, MatchResult, SgdbImage, Settings, Trailer, VisualKind } from '@shared/types'
import { sameGame, similarity, steamRequirements, titleVariants } from './naming'
import { sanitizeHtml } from './sanitize'
import { debugFetch } from './debugLog'
import { hasIgdb, hasSgdb, ownIgdb, relay } from '@shared/relay'

const UA = { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }
const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await debugFetch(url, { ...init, headers: { ...UA, ...init?.headers }, signal: AbortSignal.timeout(15000) }, 'Fiches / API')
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${new URL(url).host}`)
  return (await res.json()) as T
}

/* ---------------- Steam ---------------- */

interface SteamSearch {
  items?: { type: string; name: string; id: number; tiny_image?: string }[]
}

async function steamSearch(term: string): Promise<MatchResult[]> {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=french&cc=FR`
  const r = await getJson<SteamSearch>(url)
  return (r.items ?? [])
    .filter((i) => i.type === 'app')
    .map((i) => ({
      source: 'steam' as const,
      id: i.id,
      title: i.name,
      steamAppId: i.id,
      coverUrl: `${STEAM_CDN}/${i.id}/library_600x900.jpg`
    }))
}

interface SteamDetails {
  name: string
  short_description?: string
  about_the_game?: string
  genres?: { description: string }[]
  developers?: string[]
  publishers?: string[]
  release_date?: { date?: string }
  pc_requirements?: unknown
  screenshots?: { path_full: string }[]
  header_image?: string
  controller_support?: 'full' | 'partial'
  categories?: { id: number }[]
}

/**
 * Prise en charge des manettes d'après la fiche Steam. Le champ `controller_support` est souvent absent :
 * les catégories (28 complète, 18 partielle, 57/58 DualSense) sont plus fiables.
 */
export function controllerOf(d: Pick<SteamDetails, 'controller_support' | 'categories'>): ControllerSupport {
  const ids = new Set((d.categories ?? []).map((c) => c.id))
  if (d.controller_support === 'full' || ids.has(28)) return 'full'
  if (d.controller_support === 'partial' || ids.has(18) || ids.has(57) || ids.has(58)) return 'partial'
  return 'none'
}

/** Steam annonce la prise en charge directe de la DualSense (catégories 57 et 58). */
export const dualSenseOf = (d: Pick<SteamDetails, 'categories'>): boolean => (d.categories ?? []).some((c) => c.id === 57 || c.id === 58)

/** Texte brut à partir du HTML de la page Steam (paragraphes conservés, images retirées). */
export function htmlToText(html?: string): string | undefined {
  if (!html) return undefined
  const text = html
    .replace(/<(br|\/p|\/h\d|\/li|\/ul)\s*\/?>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim()
  return text || undefined
}

async function steamDetails(appId: number): Promise<SteamDetails | null> {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=french&cc=FR`
  const r = await getJson<Record<string, { success: boolean; data?: SteamDetails }>>(url)
  const entry = r[String(appId)]
  return entry?.success && entry.data ? entry.data : null
}

/** Prise en charge des manettes d'un jeu Steam (Steam n'indique rien quand il se joue au clavier et à la souris). */
export async function steamController(appId: number): Promise<{ support: ControllerSupport; dualsense: boolean } | null> {
  const d = await steamDetails(appId)
  return d ? { support: controllerOf(d), dualsense: dualSenseOf(d) } : null
}

export interface SteamArt {
  /** Vraie jaquette verticale (600×900) ; absente quand Steam n'a que son image fabriquée (« portrait.png »). */
  cover?: string
  /** Affiche verticale de la boutique (« hero capsule », ~750×900) : vraie image, à défaut de jaquette. */
  portrait?: string
  hero?: string
  header?: string
  capsule?: string
  /** Nom du jeu dans la boutique (en français). */
  name?: string
  /** Contenu additionnel (DLC, bande-son, artbook) : numéro de son jeu de base. */
  parent?: number
}

/**
 * « portrait.png » : jaquette que Steam fabrique lui-même quand le studio n'en a jamais fourni.
 * C'est l'image horizontale du jeu collée en haut, avec le reste de la hauteur étiré ou flou : pas une jaquette.
 */
export const isGeneratedSteamCover = (url?: string): boolean => !!url && /\/portrait\.png(\?|$)/i.test(url)

/**
 * Adresses réelles des visuels Steam. Les jeux récents n'ont plus d'image à l'ancienne adresse
 * (cdn…/steam/apps/ID/library_600x900.jpg) : leurs fichiers portent un identifiant en plus.
 */
export async function steamArt(appIds: number[]): Promise<Map<number, SteamArt>> {
  const out = new Map<number, SteamArt>()
  for (let i = 0; i < appIds.length; i += 50) {
    const input = {
      ids: appIds.slice(i, i + 50).map((appid) => ({ appid })),
      context: { language: 'french', country_code: 'FR' },
      data_request: { include_assets: true }
    }
    const r = await getJson<{
      response?: { store_items?: { appid?: number; id?: number; name?: string; type?: number; related_items?: { parent_appid?: number }; assets?: Record<string, string> }[] }
    }>(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`).catch(() => null)
    for (const it of r?.response?.store_items ?? []) {
      const id = it.appid ?? it.id
      const a = it.assets
      if (!id || !a?.asset_url_format) continue
      const url = (file?: string) =>
        file ? `https://shared.akamai.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', file)}` : undefined
      const cover = url(a['library_capsule_2x'] ?? a['library_capsule'])
      out.set(id, {
        cover: isGeneratedSteamCover(cover) ? undefined : cover,
        portrait: url(a['hero_capsule_2x'] ?? a['hero_capsule']),
        hero: url(a['library_hero_2x'] ?? a['library_hero']),
        header: url(a['header'] ?? a['header_2x']),
        capsule: url(a['main_capsule'] ?? a['main_capsule_2x']),
        name: it.name,
        // Type 0 : jeu. Les autres (4 : DLC…) renvoient à leur jeu de base.
        parent: it.type && it.related_items?.parent_appid ? it.related_items.parent_appid : undefined
      })
    }
  }
  return out
}

export interface SteamMovie {
  name: string
  thumbnail: string
  hls_h264?: string
  highlight?: boolean
}

/** Bandes-annonces Steam (flux HLS), la plus mise en avant en premier. */
export function steamTrailersFrom(movies?: SteamMovie[]): Trailer[] {
  return (movies ?? [])
    .filter((m) => m.hls_h264)
    .map((m) => ({ name: m.name, thumb: m.thumbnail, hls: m.hls_h264, highlight: !!m.highlight }))
    .sort((a, b) => Number(b.highlight) - Number(a.highlight))
    .slice(0, 8)
}

export async function steamTrailers(appId: number): Promise<Trailer[]> {
  const r = await getJson<Record<string, { success: boolean; data?: { movies?: SteamMovie[] } }>>(
    `https://store.steampowered.com/api/appdetails?appids=${appId}&l=french&cc=FR&filters=movies`
  ).catch(() => null)
  const d = r?.[String(appId)]?.data
  return steamTrailersFrom(d?.movies)
}

const youtubeTrailers = (videos?: { video_id: string; name?: string }[]): Trailer[] =>
  (videos ?? []).slice(0, 6).map((v) => ({
    name: v.name || 'Bande-annonce',
    thumb: `https://img.youtube.com/vi/${v.video_id}/hqdefault.jpg`,
    youtube: v.video_id
  }))

/** Bandes-annonces d'un jeu par son nom, via IGDB (vidéos YouTube). */
export async function igdbTrailers(s: Settings, title: string): Promise<Trailer[]> {
  return (await igdbLookup(s, title).catch(() => null))?.videos ?? []
}

/** Présentation Steam mise en forme et nettoyée, en français. */
export async function steamAboutHtml(appId: number): Promise<string | undefined> {
  const d = await steamDetails(appId).catch(() => null)
  return sanitizeHtml(d?.about_the_game)
}

/* ---------------- IGDB ---------------- */

let igdbToken: { key: string; token: string; expires: number } | null = null

async function igdbAuth(s: Settings): Promise<string> {
  const key = s.igdbClientId + ':' + s.igdbClientSecret
  if (igdbToken && igdbToken.key === key && igdbToken.expires > Date.now() + 60_000) return igdbToken.token
  const url = `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(s.igdbClientId)}&client_secret=${encodeURIComponent(s.igdbClientSecret)}&grant_type=client_credentials`
  const r = await getJson<{ access_token: string; expires_in: number }>(url, { method: 'POST' }).catch((error: unknown) => {
    // 400 : Client ID inconnu ; 401 / 403 : secret faux ou régénéré.
    if (/^40[013] /.test(String((error as Error)?.message))) throw new IgdbKeysRefused()
    throw error
  })
  igdbToken = { key, token: r.access_token, expires: Date.now() + r.expires_in * 1000 }
  return r.access_token
}

/** Twitch refuse les clés IGDB enregistrées : rien ne sert de réessayer avant qu'elles changent. */
export class IgdbKeysRefused extends Error {
  constructor() {
    super('Clés IGDB refusées par Twitch : vérifie-les dans Paramètres › Clés API')
    this.name = 'IgdbKeysRefused'
  }
}

interface IgdbGame {
  id: number
  name: string
  summary?: string
  first_release_date?: number
  cover?: { image_id: string }
  artworks?: { image_id: string }[]
  screenshots?: { image_id: string }[]
  genres?: { name: string }[]
  game_modes?: { name: string }[]
  themes?: { name: string }[]
  involved_companies?: { company: { name: string }; developer: boolean; publisher: boolean }[]
  external_games?: { uid?: string; category?: number; external_game_source?: number }[]
}

const IGDB_FIELDS =
  'fields name,summary,first_release_date,cover.image_id,artworks.image_id,screenshots.image_id,genres.name,game_modes.name,themes.name,' +
  'involved_companies.company.name,involved_companies.developer,involved_companies.publisher,' +
  'external_games.uid,external_games.category,external_games.external_game_source;'

async function igdbQuery(s: Settings, body: string): Promise<IgdbGame[]> {
  return igdbPost<IgdbGame[]>(s, 'games', body)
}

/** Requête IGDB : avec les clés personnelles si elles sont renseignées, sinon par le relais AppJeux. */
async function igdbPost<T>(s: Settings, endpoint: string, body: string): Promise<T> {
  if (!ownIgdb(s) && relay.url) return getJson<T>(`${relay.url}/igdb/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body })
  const token = await igdbAuth(s)
  return getJson<T>(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: { 'Client-ID': s.igdbClientId, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body
  })
}

export interface TtbQuery {
  key: string
  title: string
  steamAppId?: number
  igdbId?: number
}

/**
 * Durées pour finir (IGDB, en secondes) d'une liste de jeux. Les jeux Steam sont retrouvés par leur
 * numéro Steam en une requête, les autres par leur nom. null = jeu ou durée inconnus d'IGDB.
 */
export async function igdbTimeToBeat(s: Settings, games: TtbQuery[]): Promise<Map<string, TimeToBeat | null>> {
  const out = new Map<string, TimeToBeat | null>()
  if (!hasIgdb(s) || !games.length) return out
  const idOf = await igdbIds(s, games)
  const ids = [...new Set(idOf.values())]
  const ttb = new Map<number, TimeToBeat>()
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await igdbPost<{ game_id: number; hastily?: number; normally?: number; completely?: number; count?: number }[]>(
      s,
      'game_time_to_beats',
      `fields game_id,hastily,normally,completely,count; where game_id = (${ids.slice(i, i + 200).join(',')}); limit 500;`
    )
    // Une seule contribution donne parfois des durées absurdes : on en demande au moins deux.
    for (const r of rows) if ((r.count ?? 0) >= 2 && (r.hastily || r.normally || r.completely)) ttb.set(r.game_id, { hastily: r.hastily, normally: r.normally, completely: r.completely })
  }
  for (const g of games) {
    const id = idOf.get(g.key)
    out.set(g.key, id != null ? (ttb.get(id) ?? null) : null)
  }
  return out
}

/**
 * Identifiants IGDB d'une liste de jeux : déjà connus, retrouvés par leur numéro Steam en une requête, sinon
 * par leur nom.
 */
async function igdbIds(s: Settings, games: TtbQuery[]): Promise<Map<string, number>> {
  const idOf = new Map<string, number>()
  for (const g of games) if (g.igdbId) idOf.set(g.key, g.igdbId)
  const bySteam = games.filter((g) => !idOf.has(g.key) && g.steamAppId)
  for (let i = 0; i < bySteam.length; i += 100) {
    const chunk = bySteam.slice(i, i + 100)
    const uids = chunk.map((g) => `"${g.steamAppId}"`).join(',')
    const found = await igdbPost<{ id: number; external_games?: { uid?: string; external_game_source?: number; category?: number }[] }[]>(
      s,
      'games',
      `fields id,external_games.uid,external_games.external_game_source,external_games.category; where external_games.uid = (${uids}) & external_games.external_game_source = 1; limit 500;`
    )
    for (const f of found)
      for (const e of f.external_games ?? []) {
        if (e.external_game_source !== 1 && e.category !== 1) continue
        const g = chunk.find((x) => String(x.steamAppId) === e.uid)
        if (g && !idOf.has(g.key)) idOf.set(g.key, f.id)
      }
  }
  for (const g of games) {
    if (idOf.has(g.key)) continue
    const info = await igdbLookup(s, g.title).catch(() => null)
    if (info) idOf.set(g.key, info.igdbId)
    await new Promise((r) => setTimeout(r, 300)) // IGDB : 4 requêtes par seconde au plus
  }
  return idOf
}

/* ---------------- Catégories : modes de jeu et thèmes ---------------- */

/** Catégories Steam (numéros) regroupées en modes de jeu lisibles. */
const STEAM_MODES: [string, number[]][] = [
  ['Solo', [2]],
  ['Multijoueur', [1, 20, 27, 36, 37, 47, 49]],
  ['Coopération', [9, 38, 39, 48]],
  ['En ligne', [20, 27, 36, 38]],
  ['Écran partagé', [24, 37, 39]],
  ['Jouable à la manette', [18, 28]],
  ['Réalité virtuelle', [31, 53, 54]],
  ['Mods (Workshop)', [30]]
]

export function modesFromSteam(categories: { id: number }[] | undefined): string[] {
  const ids = new Set((categories ?? []).map((c) => c.id))
  return STEAM_MODES.filter(([, list]) => list.some((id) => ids.has(id))).map(([mode]) => mode)
}

const IGDB_MODES: Record<string, string[]> = {
  'Single player': ['Solo'],
  Multiplayer: ['Multijoueur'],
  'Co-operative': ['Coopération'],
  'Split screen': ['Écran partagé'],
  'Massively Multiplayer Online (MMO)': ['Multijoueur', 'En ligne'],
  'Battle Royale': ['Multijoueur', 'En ligne']
}

/** Thèmes IGDB traduits ; « Action » (déjà un genre) et les thèmes pour adultes sont écartés. */
const IGDB_THEMES: Record<string, string> = {
  Fantasy: 'Fantastique',
  'Science fiction': 'Science-fiction',
  Horror: 'Horreur',
  Thriller: 'Thriller',
  Survival: 'Survie',
  Historical: 'Historique',
  Stealth: 'Infiltration',
  Comedy: 'Comédie',
  Business: 'Gestion',
  Drama: 'Drame',
  'Non-fiction': 'Non-fiction',
  Sandbox: 'Bac à sable',
  Educational: 'Éducatif',
  Kids: 'Enfants',
  'Open world': 'Monde ouvert',
  Warfare: 'Guerre',
  Party: 'Party game',
  '4X (explore, expand, exploit, and exterminate)': '4X',
  Mystery: 'Mystère',
  Romance: 'Romance'
}

export function modesFromIgdb(modes: { name: string }[] | undefined): string[] {
  return [...new Set((modes ?? []).flatMap((m) => IGDB_MODES[m.name] ?? []))]
}

export function themesFromIgdb(themes: { name: string }[] | undefined): string[] {
  return [...new Set((themes ?? []).map((t) => IGDB_THEMES[t.name]).filter((t): t is string => !!t))]
}

/**
 * Modes de jeu (catégories Steam, sinon IGDB) et thèmes (IGDB) d'une liste de jeux. Les jeux absents des deux
 * sources reçoivent des listes vides : ils ne sont pas recherchés à nouveau.
 */
export async function gameCategories(s: Settings, games: TtbQuery[]): Promise<Map<string, { modes: string[]; themes: string[] }>> {
  const out = new Map<string, { modes: string[]; themes: string[] }>()
  for (const g of games) {
    out.set(g.key, { modes: [], themes: [] })
    if (!g.steamAppId) continue
    const d = await steamDetails(g.steamAppId).catch(() => null)
    out.get(g.key)!.modes = modesFromSteam(d?.categories)
    await new Promise((r) => setTimeout(r, 400)) // boutique Steam : environ 200 requêtes par 5 minutes
  }
  if (!hasIgdb(s)) return out
  const idOf = await igdbIds(s, games).catch(() => new Map<string, number>())
  const ids = [...new Set(idOf.values())]
  const byId = new Map<number, { game_modes?: { name: string }[]; themes?: { name: string }[] }>()
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await igdbPost<{ id: number; game_modes?: { name: string }[]; themes?: { name: string }[] }[]>(
      s,
      'games',
      `fields id,game_modes.name,themes.name; where id = (${ids.slice(i, i + 200).join(',')}); limit 500;`
    ).catch(() => [])
    for (const r of rows) byId.set(r.id, r)
  }
  for (const g of games) {
    const row = byId.get(idOf.get(g.key) ?? -1)
    if (!row) continue
    const entry = out.get(g.key)!
    if (!entry.modes.length) entry.modes = modesFromIgdb(row.game_modes)
    entry.themes = themesFromIgdb(row.themes)
  }
  return out
}

/* ---------------- Cartes à collectionner ---------------- */

/** Visuels IGDB d'un jeu pour sa Série de cartes. */
export interface CardArt {
  characters: { name: string; description?: string; image: string }[]
  artworks: string[]
  screenshots: string[]
}

/**
 * Personnages (avec portrait), illustrations et captures IGDB d'une liste de jeux. Un jeu introuvable sur IGDB
 * est absent du résultat ; null si les clés IGDB ne sont pas renseignées. Une erreur réseau est remontée : la
 * Série sera créée plus tard, plutôt que figée sans ses personnages.
 */
export async function igdbCardArt(s: Settings, games: TtbQuery[]): Promise<Map<string, CardArt> | null> {
  if (!hasIgdb(s)) return null
  const out = new Map<string, CardArt>()
  if (!games.length) return out
  const idOf = await igdbIds(s, games)
  const ids = [...new Set(idOf.values())]
  const art = new Map<number, CardArt>(ids.map((id) => [id, { characters: [], artworks: [], screenshots: [] }]))
  for (let i = 0; i < ids.length; i += 10) {
    const chunk = ids.slice(i, i + 10).join(',')
    const [characters, artworks, screenshots] = await Promise.all([
      igdbPost<{ name?: string; description?: string; games?: number[]; mug_shot?: { image_id: string } }[]>(s, 'characters', `fields name,description,games,mug_shot.image_id; where games = (${chunk}) & mug_shot != null; limit 500;`),
      igdbPost<{ game: number; image_id: string }[]>(s, 'artworks', `fields game,image_id; where game = (${chunk}); limit 500;`),
      igdbPost<{ game: number; image_id: string }[]>(s, 'screenshots', `fields game,image_id; where game = (${chunk}); limit 500;`)
    ])
    for (const c of characters)
      for (const id of c.games ?? []) if (c.name && c.mug_shot) art.get(id)?.characters.push({ name: c.name, description: c.description, image: igdbImg(c.mug_shot.image_id, '720p') })
    for (const a of artworks) art.get(a.game)?.artworks.push(igdbImg(a.image_id, '1080p'))
    for (const a of screenshots) art.get(a.game)?.screenshots.push(igdbImg(a.image_id, '1080p'))
    await new Promise((r) => setTimeout(r, 800)) // IGDB : 4 requêtes par seconde au plus
  }
  for (const g of games) {
    const id = idOf.get(g.key)
    if (id != null) out.set(g.key, art.get(id)!)
  }
  return out
}

const igdbImg = (id: string, size: string) =>`https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`

function igdbSteamId(g: IgdbGame): number | undefined {
  const steam = g.external_games?.find((e) => e.category === 1 || e.external_game_source === 1)
  const n = steam?.uid ? Number(steam.uid) : NaN
  return Number.isFinite(n) ? n : undefined
}

async function igdbSearch(s: Settings, term: string, platforms?: number[]): Promise<MatchResult[]> {
  const q = term.replace(/"/g, '\\"')
  const only = platforms?.length ? ` & platforms = (${platforms.filter(Number.isInteger).join(',')})` : ''
  const games = await igdbQuery(s, `search "${q}"; ${IGDB_FIELDS} where version_parent = null${only}; limit 10;`)
  return games.map((g) => ({
    source: 'igdb' as const,
    id: g.id,
    title: g.name,
    year: g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : undefined,
    coverUrl: g.cover ? igdbImg(g.cover.image_id, 'cover_big') : undefined,
    steamAppId: igdbSteamId(g)
  }))
}

/* ---------------- SteamGridDB ---------------- */

async function sgdb<T>(s: Settings, path: string): Promise<T | null> {
  try {
    // Clé personnelle si elle est renseignée, sinon le relais AppJeux.
    const own = !!s.steamGridDbKey || !relay.url
    const r = await getJson<{ success: boolean; data: T }>(own ? `https://www.steamgriddb.com/api/v2${path}` : `${relay.url}/sgdb${path}`, {
      headers: own ? { Authorization: `Bearer ${s.steamGridDbKey}` } : {}
    })
    return r.success ? r.data : null
  } catch {
    return null
  }
}

async function sgdbGameId(s: Settings, title: string, steamAppId?: number): Promise<number | undefined> {
  let gameId: number | undefined
  if (steamAppId) gameId = (await sgdb<{ id: number }>(s, `/games/steam/${steamAppId}`))?.id
  if (!gameId) {
    const matches = await sgdb<{ id: number; name: string }[]>(s, `/search/autocomplete/${encodeURIComponent(title)}`)
    gameId = matches?.filter(g => sameGame(title, g.name, false))
      .sort((a, b) => similarity(title, b.name) - similarity(title, a.name))[0]?.id
  }
  return gameId
}

interface SgdbAsset {
  id: number
  url: string
  thumb: string
  style?: string
  width?: number
  height?: number
  author?: { name?: string }
}

const SGDB_PATHS: Record<VisualKind, (id: number, types: string) => string> = {
  cover: (id, types) => `/grids/game/${id}?dimensions=600x900,342x482,660x930&types=${types}&nsfw=false`,
  hero: (id, types) => `/heroes/game/${id}?types=${types}&nsfw=false`,
  logo: (id, types) => `/logos/game/${id}?types=${types}&nsfw=false`
}

/** Tous les visuels proposés par la communauté SteamGridDB pour un jeu. */
export async function sgdbAssets(s: Settings, kind: VisualKind, title: string, steamAppId?: number, animated = false): Promise<SgdbImage[]> {
  if (!hasSgdb(s)) throw new Error('Ajoute ta clé SteamGridDB dans Paramètres › Clés API')
  const gameId = await sgdbGameId(s, title, steamAppId)
  if (!gameId) return []
  const items = (await sgdb<SgdbAsset[]>(s, SGDB_PATHS[kind](gameId, animated ? 'animated' : 'static'))) ?? []
  return items.map((i) => ({
    id: i.id,
    url: i.url,
    thumb: i.thumb,
    style: i.style,
    width: i.width,
    height: i.height,
    author: i.author?.name,
    animated
  }))
}

async function sgdbImages(s: Settings, title: string, steamAppId?: number) {
  const gameId = await sgdbGameId(s, title, steamAppId)
  if (!gameId) return {}
  const [grids, heroes, logos] = await Promise.all([
    sgdb<{ url: string }[]>(s, `/grids/game/${gameId}?dimensions=600x900&types=static`),
    sgdb<{ url: string }[]>(s, `/heroes/game/${gameId}?types=static`),
    sgdb<{ url: string }[]>(s, `/logos/game/${gameId}?types=static`)
  ])
  return { cover: grids?.[0]?.url, hero: heroes?.[0]?.url, logo: logos?.[0]?.url }
}

/** Ce qu'IGDB sait d'un jeu, pour les jeux absents de la boutique Steam. */
export interface IgdbInfo {
  igdbId: number
  name: string
  slug?: string
  summary?: string
  storyline?: string
  genres: string[]
  developers: string[]
  publishers: string[]
  releaseDate?: string
  rating?: number
  platforms: string[]
  cover?: string
  hero?: string
  screenshots: string[]
  website?: string
  videos: Trailer[]
  steamAppId?: number
}

interface IgdbFull extends IgdbGame {
  slug?: string
  storyline?: string
  total_rating?: number
  platforms?: { name: string }[]
  websites?: { url: string; category?: number; type?: number }[]
  videos?: { video_id: string; name?: string }[]
}

const IGDB_FULL_FIELDS = IGDB_FIELDS.replace(/;$/, '') + ',slug,storyline,total_rating,platforms.name,websites.url,websites.category,websites.type,videos.video_id,videos.name;'

/** Charge exactement la fiche sélectionnée ; le filtre de plateforme est vérifié côté API. */
export async function igdbById(s: Settings, id: number, platforms?: number[]): Promise<IgdbInfo | null> {
  if (!hasIgdb(s)) throw new Error('Ajoute tes clés IGDB dans Paramètres › Clés API')
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Identifiant IGDB invalide')
  const only = platforms?.length ? ` & platforms = (${platforms.filter(Number.isInteger).join(',')})` : ''
  const [g] = await igdbQuery(s, `${IGDB_FULL_FIELDS} where id = ${id}${only}; limit 1;`) as IgdbFull[]
  return g ? igdbInfoOf(g) : null
}

/** Recherche un jeu sur IGDB par son nom ; null si aucun résultat assez proche ou pas de clé. */
export async function igdbLookup(s: Settings, title: string, platforms?: number[]): Promise<IgdbInfo | null> {
  if (!hasIgdb(s)) return null
  const fields = IGDB_FULL_FIELDS
  const only = platforms?.length ? `where platforms = (${platforms.filter(Number.isInteger).join(',')});` : ''
  // Plusieurs écritures du nom : telle quelle, sans mention d'édition, sans sous-titre.
  let g: IgdbFull | undefined
  for (const { term, strict } of titleVariants(title)) {
    const games = (await igdbQuery(s, `search "${term.replace(/"/g, '\\"')}"; ${fields} ${only} limit 10;`)) as IgdbFull[]
    const ranked = games.map((x) => ({ x, score: similarity(term, x.name) })).sort((a, b) => b.score - a.score)
    g = ranked.find(({ x }) => sameGame(term, x.name, false, strict))?.x ?? (games[0] && sameGame(term, games[0].name, true, strict) ? games[0] : undefined)
    if (g) break
    await new Promise((r) => setTimeout(r, 300)) // IGDB : 4 requêtes par seconde au plus
  }
  if (!g) return null
  return igdbInfoOf(g)
}

function igdbInfoOf(g: IgdbFull): IgdbInfo {
  const companies = g.involved_companies ?? []
  const official = g.websites?.find((w) => w.category === 1 || w.type === 1)?.url
  const art = g.artworks?.[0] ?? g.screenshots?.[0]
  return {
    igdbId: g.id,
    name: g.name,
    slug: g.slug,
    summary: g.summary,
    storyline: g.storyline,
    genres: g.genres?.map((x) => x.name) ?? [],
    developers: companies.filter((c) => c.developer).map((c) => c.company.name),
    publishers: companies.filter((c) => c.publisher).map((c) => c.company.name),
    releaseDate: g.first_release_date
      ? new Date(g.first_release_date * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
      : undefined,
    rating: g.total_rating ? Math.round(g.total_rating) : undefined,
    platforms: g.platforms?.map((p) => p.name) ?? [],
    cover: g.cover ? igdbImg(g.cover.image_id, 'cover_big_2x') : undefined,
    hero: art ? igdbImg(art.image_id, '1080p') : undefined,
    screenshots: (g.screenshots ?? []).slice(0, 12).map((x) => igdbImg(x.image_id, '1080p')),
    website: official,
    videos: youtubeTrailers(g.videos),
    steamAppId: igdbSteamId(g)
  }
}

/** Jaquette, bannière et logo SteamGridDB d'un jeu, par son nom (vide sans clé ni relais). */
export async function sgdbArt(s: Settings, title: string, steamAppId?: number): Promise<{ cover?: string; hero?: string; logo?: string }> {
  if (!hasSgdb(s)) return {}
  return sgdbImages(s, title, steamAppId).catch(() => ({}))
}

/* ---------------- API publique ---------------- */

/** Plateformes IGDB de chaque système émulé (130 : Nintendo Switch). */
export const IGDB_PLATFORMS: Record<EmuSystem, number[]> = { switch: [130] }

export interface MatchOptions {
  /** Seulement les jeux sortis sur ces plateformes IGDB, sans repli sur Steam (jeux de console émulés). */
  igdbPlatforms?: number[]
}

/** Recherche de correspondances, triées de la plus proche à la plus lointaine. */
export async function searchMatches(s: Settings, term: string, opts: MatchOptions = {}): Promise<MatchResult[]> {
  let results: MatchResult[] = []
  if (hasIgdb(s)) {
    try {
      results = await igdbSearch(s, term, opts.igdbPlatforms)
    } catch (err) {
      console.warn('IGDB indisponible, repli sur Steam', err)
    }
  }
  // Un jeu de console n'est pas sur Steam : un résultat Steam serait un autre jeu.
  if (!results.length && !opts.igdbPlatforms) results = await steamSearch(term)
  return results
    .map((r, i) => ({ r, score: similarity(term, r.title) - i * 0.01 }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r)
}

export async function findMatch(s: Settings, name: string, opts: MatchOptions = {}) {
  const results = await searchMatches(s, name, opts).catch(() => [] as MatchResult[])
  const best = results[0]
  const confidence = best ? Math.round(similarity(name, best.title) * 100) : 0
  return { match: confidence >= 60 ? best : undefined, alternatives: results.slice(confidence >= 60 ? 1 : 0, 4), confidence }
}

/** Sources d'images candidates, de la meilleure à la plus sûre. */
export interface ImageSources {
  cover: string[]
  hero: string[]
  logo: string[]
}

export async function buildFiche(s: Settings, match: MatchResult): Promise<{ fiche: Fiche; images: ImageSources }> {
  const steamAppId = match.steamAppId ?? (match.source === 'steam' ? match.id : undefined)
  const fiche: Fiche = {
    source: match.source,
    title: match.title,
    steamAppId,
    igdbId: match.source === 'igdb' ? match.id : undefined,
    summary: '',
    genres: [],
    developers: [],
    publishers: [],
    releaseDate: match.year ? String(match.year) : undefined,
    screenshots: []
  }
  const images: ImageSources = { cover: [], hero: [], logo: [] }

  if (hasSgdb(s)) {
    const g = await sgdbImages(s, match.title, steamAppId)
    if (g.cover) images.cover.push(g.cover)
    if (g.hero) images.hero.push(g.hero)
    if (g.logo) images.logo.push(g.logo)
  }

  if (steamAppId) {
    const d = await steamDetails(steamAppId).catch(() => null)
    if (d) {
      fiche.title = match.source === 'steam' ? d.name : fiche.title
      fiche.summary = d.short_description ?? ''
      fiche.description = htmlToText(d.about_the_game)
      fiche.descriptionHtml = sanitizeHtml(d.about_the_game)
      fiche.genres = d.genres?.map((x) => x.description) ?? []
      fiche.developers = d.developers ?? []
      fiche.publishers = d.publishers ?? []
      fiche.releaseDate = d.release_date?.date || fiche.releaseDate
      fiche.requirements = steamRequirements(d.pc_requirements)
      fiche.screenshots = (d.screenshots ?? []).slice(0, 8).map((x) => x.path_full)
      fiche.controller = controllerOf(d)
      fiche.dualsense = dualSenseOf(d)
      fiche.modes = modesFromSteam(d.categories)
    }
    const art = (await steamArt([steamAppId])).get(steamAppId)
    if (art?.cover) images.cover.push(art.cover)
    if (art?.hero) images.hero.push(art.hero)
    images.cover.push(`${STEAM_CDN}/${steamAppId}/library_600x900_2x.jpg`, `${STEAM_CDN}/${steamAppId}/library_600x900.jpg`)
    if (art?.portrait) images.cover.push(art.portrait)
    images.hero.push(`${STEAM_CDN}/${steamAppId}/library_hero.jpg`)
    images.logo.push(`${STEAM_CDN}/${steamAppId}/logo.png`)
    if (d?.header_image) images.hero.push(d.header_image)
  }

  if (match.source === 'igdb' && hasIgdb(s)) {
    const [g] = await igdbQuery(s, `${IGDB_FIELDS} where id = ${match.id};`).catch(() => [] as IgdbGame[])
    if (g) {
      if (!fiche.summary) fiche.summary = g.summary ?? ''
      if (!fiche.genres.length) fiche.genres = g.genres?.map((x) => x.name) ?? []
      if (!fiche.modes?.length) fiche.modes = modesFromIgdb(g.game_modes)
      fiche.themes = themesFromIgdb(g.themes)
      const companies = g.involved_companies ?? []
      if (!fiche.developers.length) fiche.developers = companies.filter((c) => c.developer).map((c) => c.company.name)
      if (!fiche.publishers.length) fiche.publishers = companies.filter((c) => c.publisher).map((c) => c.company.name)
      if (!fiche.screenshots.length) fiche.screenshots = (g.screenshots ?? []).slice(0, 8).map((x) => igdbImg(x.image_id, '1080p'))
      if (g.cover) images.cover.push(igdbImg(g.cover.image_id, 'cover_big_2x'))
      const art = g.artworks?.[0] ?? g.screenshots?.[0]
      if (art) images.hero.push(igdbImg(art.image_id, '1080p'))
    }
  }
  return { fiche, images }
}

/** Teste les clés personnelles (pas le relais) : null pour une clé non renseignée. */
export async function testKeys(s: Settings) {
  const igdb = ownIgdb(s)
    ? await igdbSearch(s, 'Elden Ring').then(() => true, () => false)
    : null
  const steamGridDb = s.steamGridDbKey
    ? await sgdb<unknown>(s, '/search/autocomplete/hades').then((r) => r !== null)
    : null
  return { igdb, steamGridDb }
}
