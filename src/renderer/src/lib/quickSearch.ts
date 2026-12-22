// Recherche rapide (Ctrl + K) : jeux de la Bibliothèque, de Découvrir et de Steam (possédés, non installés), par nom.
import type { Collection, DiscoverItem, Game, SteamOwnedGame } from '@shared/types'
import type { Route } from './app'
import { displayName } from './format'
import { matchesSearch } from './libraryFacets'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

export interface QuickResult {
  key: string
  title: string
  route: Route
  /** Jeu de la Bibliothèque : lui seul peut être lancé (Ctrl + Entrée). */
  game?: Game
  /** Origine affichée à droite, pour un jeu hors de la Bibliothèque. */
  from?: 'Découvrir' | 'Découvrir · Switch' | 'Steam, non installé'
  cover?: string
  fallback?: string
}

/** Sans accents, majuscules, apostrophes ni ponctuation : « pokemon » trouve « Pokémon », « spider man » « Spider-Man ». */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** 0 : nom exact ; 1 : début du nom ; 2 : début d'un mot ; 3 : tous les mots présents ; null : le nom ne correspond pas. */
export function nameRank(name: string, term: string): number | null {
  const n = plain(name)
  if (!term) return null
  if (n === term) return 0
  if (n.startsWith(term)) return 1
  if (` ${n}`.includes(` ${term}`)) return 2
  return term.split(' ').every((w) => n.includes(w)) ? 3 : null
}

export function quickSearch(query: string, src: { games: Game[]; collections: Collection[]; discover: DiscoverItem[]; steam: SteamOwnedGame[] }, limit = 8): QuickResult[] {
  const term = plain(query)
  if (!term) return []
  const raw = query.trim().toLowerCase()
  const found: { r: QuickResult; rank: number; source: number; recent: number }[] = []
  const ids = new Set<number>()
  const names = new Set<string>()

  for (const g of src.games) {
    const title = displayName(g)
    if (g.platform === 'steam' && g.platformId) ids.add(Number(g.platformId))
    if (!g.emulation && g.fiche?.steamAppId) ids.add(g.fiche.steamAppId)
    names.add(`${g.emulation?.system ?? 'pc'}:${plain(title)}`)
    // Le nom d'abord ; genres, studios, collections et notes ensuite, après les autres sources.
    const rank = nameRank(title, term) ?? (g.fiche?.title ? nameRank(g.fiche.title, term) : null) ?? (matchesSearch(g, raw, src.collections) ? 4 : null)
    if (rank !== null) found.push({ rank, source: 0, recent: g.lastPlayedAt ?? 0, r: { key: 'g:' + g.id, title, route: { page: 'game', id: g.id }, game: g } })
  }
  for (const s of src.steam) {
    if (ids.has(s.appId)) continue
    ids.add(s.appId)
    names.add('pc:' + plain(s.name))
    const rank = nameRank(s.name, term)
    if (rank !== null)
      found.push({ rank, source: 1, recent: 0, r: { key: 's:' + s.appId, title: s.name, from: 'Steam, non installé', route: { page: 'steamGame', appId: s.appId, title: s.name }, cover: `${STEAM_CDN}/${s.appId}/library_600x900.jpg`, fallback: `${STEAM_CDN}/${s.appId}/header.jpg` } })
  }
  for (const i of src.discover) {
    // Pas encore identifié : Découvrir n'ouvre pas sa fiche non plus. Déjà dans la Bibliothèque : sa vraie fiche suffit.
    if (!i.appId && !i.notFound) continue
    const title = i.name ?? i.title
    if ((!i.system && i.appId && ids.has(i.appId)) || names.has(`${i.system ?? 'pc'}:${plain(title)}`)) continue
    const rank = nameRank(title, term) ?? nameRank(i.title, term)
    if (rank !== null)
      found.push({ rank, source: 2, recent: 0, r: { key: `d:${i.system ?? 'pc'}:${i.title}`, title, from: i.system ? 'Découvrir · Switch' : 'Découvrir', route: { page: 'discoverGame', appId: i.appId, title: i.title }, cover: i.cover ?? (i.appId ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined), fallback: i.header } })
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.source - b.source || b.recent - a.recent || a.r.title.localeCompare(b.r.title, 'fr'))
    .slice(0, limit)
    .map((x) => x.r)
}
