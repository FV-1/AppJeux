// Recherche rapide (Ctrl + K) : jeux de la Bibliothèque, de Découvrir et de Steam (possédés, non installés), par nom.
import type { Collection, DiscoverItem, Game, SteamOwnedGame } from '@shared/types'
import type { Route } from './app'
import { displayName } from './format'
import { matchesSearch } from './libraryFacets'
import { bestNameRank, bestTypoRank, plain } from './search'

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

/** Un nom qui ne fait que ressembler à la recherche passe après les vrais noms, avant les genres et les notes. */
const CLOSE = 3.5

export function quickSearch(query: string, src: { games: Game[]; collections: Collection[]; discover: DiscoverItem[]; steam: SteamOwnedGame[] }, limit = 8): QuickResult[] {
  if (!plain(query)) return []
  const found: { r: QuickResult; rank: number; source: number; recent: number }[] = []
  /** Jeux dont le nom ne correspond pas : repris pour leurs fautes de frappe, si aucun nom ne correspond. */
  const others: { names: (string | undefined)[]; entry: (typeof found)[number] }[] = []
  const add = (names: (string | undefined)[], entry: Omit<(typeof found)[number], 'rank'>) => {
    const rank = bestNameRank(names, query)
    if (rank !== null) found.push({ ...entry, rank })
    else others.push({ names, entry: { ...entry, rank: 4 } })
  }
  const ids = new Set<number>()
  const names = new Set<string>()

  for (const g of src.games) {
    const title = displayName(g)
    if (g.platform === 'steam' && g.platformId) ids.add(Number(g.platformId))
    if (!g.emulation && g.fiche?.steamAppId) ids.add(g.fiche.steamAppId)
    names.add(`${g.emulation?.system ?? 'pc'}:${plain(title)}`)
    add([title, g.fiche?.title], { source: 0, recent: g.lastPlayedAt ?? 0, r: { key: 'g:' + g.id, title, route: { page: 'game', id: g.id }, game: g } })
  }
  for (const s of src.steam) {
    if (ids.has(s.appId)) continue
    ids.add(s.appId)
    names.add('pc:' + plain(s.name))
    add([s.name], { source: 1, recent: 0, r: { key: 's:' + s.appId, title: s.name, from: 'Steam, non installé', route: { page: 'steamGame', appId: s.appId, title: s.name }, cover: `${STEAM_CDN}/${s.appId}/library_600x900.jpg`, fallback: `${STEAM_CDN}/${s.appId}/header.jpg` } })
  }
  for (const i of src.discover) {
    // Pas encore identifié : Découvrir n'ouvre pas sa fiche non plus. Déjà dans la Bibliothèque : sa vraie fiche suffit.
    if (!i.appId && !i.notFound) continue
    const title = i.name ?? i.title
    if ((!i.system && i.appId && ids.has(i.appId)) || names.has(`${i.system ?? 'pc'}:${plain(title)}`)) continue
    add([title, i.title], { source: 2, recent: 0, r: { key: `d:${i.system ?? 'pc'}:${i.title}`, title, from: i.system ? 'Découvrir · Switch' : 'Découvrir', route: { page: 'discoverGame', appId: i.appId, title: i.title }, cover: i.cover ?? (i.appId ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined), fallback: i.header } })
  }
  const close = found.length ? [] : others.map((o) => ({ entry: o.entry, typos: bestTypoRank(o.names, query) })).filter((o) => o.typos !== null)
  const min = Math.min(...close.map((o) => o.typos!))
  const near = new Set(close.filter((o) => o.typos === min).map((o) => o.entry))
  for (const e of near) found.push({ ...e, rank: CLOSE })
  // Genres, studios, collections et notes : après tous les noms, quelle que soit leur origine.
  for (const { entry } of others) if (entry.r.game && !near.has(entry) && matchesSearch(entry.r.game, query, src.collections)) found.push(entry)
  return found
    .sort((a, b) => a.rank - b.rank || a.source - b.source || b.recent - a.recent || a.r.title.localeCompare(b.r.title, 'fr'))
    .slice(0, limit)
    .map((x) => x.r)
}
