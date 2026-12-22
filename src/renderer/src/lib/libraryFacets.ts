// Familles de filtres de la Bibliothèque, recherche et collections automatiques (qui réutilisent les mêmes filtres).
import { PLATFORM_NAMES, STATUS_NAMES, statusOf, type Collection, type Game } from '@shared/types'
import { normalizeGenres } from '@shared/genres'
import { SYSTEM_LABELS, systemLabel } from '@shared/emulation'
import { passes, type Facet, type Selection } from '../components/Filters'
import { displayName } from './format'
import { matchesText, smartFilter } from './search'
import { STATUS_ORDER } from '../components/GameStatus'

const GB = 1024 ** 3
const DAY = 86_400_000

const SIZES: [string, (b: number) => boolean][] = [
  ['Moins de 10 Go', (b) => b < 10 * GB],
  ['10 à 50 Go', (b) => b >= 10 * GB && b < 50 * GB],
  ['Plus de 50 Go', (b) => b >= 50 * GB]
]

const LAST: [string, (g: Game) => boolean][] = [
  ['Cette semaine', (g) => !!g.lastPlayedAt && Date.now() - g.lastPlayedAt < 7 * DAY],
  ['Ce mois-ci', (g) => !!g.lastPlayedAt && Date.now() - g.lastPlayedAt < 30 * DAY],
  ['Pas depuis 6 mois', (g) => !!g.lastPlayedAt && Date.now() - g.lastPlayedAt > 182 * DAY],
  ['Jamais', (g) => !g.lastPlayedAt]
]

const OTHER: [string, (g: Game) => boolean][] = [
  ['Favoris', (g) => g.favorite],
  ['Introuvables', (g) => !!g.missing]
]

const stars = (n: number) => '★'.repeat(n)

/** Familles de filtres : plusieurs valeurs d'une famille s'additionnent, les familles se combinent. */
export const FACETS: Facet<Game>[] = [
  // Système : PC ou console émulée (Nintendo Switch…). Plateforme : service de distribution des jeux PC.
  { key: 'system', label: 'Système', values: (g) => [systemLabel(g)], order: SYSTEM_LABELS },
  { key: 'platform', label: 'Plateforme', values: (g) => (g.emulation ? [] : [g.platform ? PLATFORM_NAMES[g.platform] : 'Hors plateforme']) },
  { key: 'genre', label: 'Genre', values: (g) => normalizeGenres(g.fiche?.genres) },
  { key: 'collection', label: 'Collection', values: g => g.collectionIds ?? [] },
  { key: 'mode', label: 'Mode de jeu', values: (g) => g.fiche?.modes ?? [] },
  { key: 'theme', label: 'Thème', values: (g) => g.fiche?.themes ?? [] },
  { key: 'status', label: 'Statut', values: (g) => [STATUS_NAMES[statusOf(g)]], order: STATUS_ORDER.map((s) => STATUS_NAMES[s]) },
  { key: 'rating', label: 'Ma note', values: (g) => [g.rating ? stars(g.rating) : 'Sans note'], order: [5, 4, 3, 2, 1].map(stars).concat('Sans note') },
  { key: 'state', label: 'Autres', values: (g) => OTHER.filter(([, f]) => f(g)).map(([l]) => l), order: OTHER.map(([l]) => l) },
  { key: 'size', label: 'Poids', values: (g) => (g.sizeBytes == null ? [] : SIZES.filter(([, f]) => f(g.sizeBytes!)).map(([l]) => l)), order: SIZES.map(([l]) => l) },
  { key: 'last', label: 'Dernière session', values: (g) => LAST.filter(([, f]) => f(g)).map(([l]) => l), order: LAST.map(([l]) => l) }
]

/** Familles qui n'existent pas pour les jeux Steam non installés (sans Fiche locale). */
export const LOCAL_FACETS = ['genre', 'collection', 'mode', 'theme', 'status', 'rating', 'state', 'size', 'last']

/** Le jeu correspond à la recherche : nom (sigles compris), genres, développeurs, éditeurs, collections et notes. */
export function matchesSearch(g: Game, term: string, collections: Collection[]): boolean {
  if (!term.trim()) return true
  const f = g.fiche
  const names = (g.collectionIds ?? []).map((id) => collections.find((c) => c.id === id)?.name ?? '')
  const text = [g.emulation ? systemLabel(g) : '', ...(f?.genres ?? []), ...(f?.developers ?? []), ...(f?.publishers ?? []), ...names, g.notes].filter(Boolean).join('\n')
  return matchesText([displayName(g), f?.title], text, term)
}

/** Jeux qui correspondent à la recherche ; à défaut, ceux dont le nom lui ressemble (fautes de frappe). */
export const searchGames = (games: Game[], term: string, collections: Collection[]): Game[] =>
  smartFilter(games, term, (g) => [displayName(g), g.fiche?.title], (g) => matchesSearch(g, term, collections))

/** Jeux d'une Collection : ceux qui la portent, ou ceux qui passent ses règles pour une collection automatique. */
export function collectionGames(c: Collection, games: Game[], collections: Collection[]): Game[] {
  if (!c.rules) return games.filter((g) => g.collectionIds?.includes(c.id))
  const sel = c.rules.sel as Selection
  return searchGames(games, c.rules.q ?? '', collections).filter((g) => passes(g, FACETS, sel))
}
