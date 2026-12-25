// Mode manette : onglet Bibliothèque (recherche, filtres, tri, sauts de lettre en lettre).
import { useEffect, useMemo, useState } from 'react'
import { PLATFORM_NAMES, SYSTEM_NAMES, type Collection, type EmuSystem, type Game, type Platform } from '@shared/types'
import { letterOf, type Chip } from '../components/PadViews'
import { displayName } from './format'
import type { PadAction } from './gamepad'
import { collectionGames } from './libraryFacets'
import { cycle } from './padNav'
import type { PadTools } from './padTools'
import { smartFilter } from './search'

type LibSort = 'az' | 'recent' | 'time' | 'size'
const SORTS: [LibSort, string][] = [
  ['az', 'Nom'],
  ['recent', 'Joués récemment'],
  ['time', 'Temps de jeu'],
  ['size', 'Poids']
]

export const byName = (a: Game, b: Game) => displayName(a).localeCompare(displayName(b), 'fr')

/** Place du premier jeu de la lettre suivante (ou précédente), dans une liste triée par nom. */
export function letterJump(list: Game[], from: number, forward: boolean): number {
  const here = letterOf(list[from])
  let j = from
  if (forward) {
    while (j < list.length - 1 && letterOf(list[j]) === here) j++
    return j
  }
  while (j > 0 && letterOf(list[j - 1]) === here) j--
  if (j > 0) {
    j--
    const prev = letterOf(list[j])
    while (j > 0 && letterOf(list[j - 1]) === prev) j--
  }
  return j
}

/** `typing` : recherche en cours de frappe dans le clavier virtuel. */
export function usePadLibrary(o: { games: Game[]; collections: Collection[]; typing?: string; cols: number; openSearch: (query: string) => void } & Pick<PadTools, 'play' | 'toast'>) {
  const { games: all, collections, cols, play, toast } = o
  const [sort, setSort] = useState<LibSort>('az')
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  /** Position dans la barre de filtres (null = dans la grille). */
  const [bar, setBar] = useState<number | null>(null)
  /** Lettre atteinte avec LT / RT, montrée un instant par-dessus la grille. */
  const [letter, setLetter] = useState<{ l: string; n: number } | null>(null)
  useEffect(() => {
    if (!letter) return
    const t = setTimeout(() => setLetter(null), 750)
    return () => clearTimeout(t)
  }, [letter])

  const liveQuery = o.typing ?? query
  const chips = useMemo<Chip[]>(() => {
    const platforms = [...new Set(all.map((g) => g.platform).filter(Boolean))] as Platform[]
    // Consoles émulées présentes : filtres PC / Nintendo Switch…
    const systems = [...new Set(all.map((g) => g.emulation?.system).filter(Boolean))] as EmuSystem[]
    return [
      { key: 'search', label: query ? `« ${query} »` : 'Rechercher' },
      { key: 'all', label: 'Tous' },
      { key: 'fav', label: 'Favoris' },
      { key: 'never', label: 'Jamais joués' },
      ...(systems.length ? [{ key: 'pc', label: 'PC' }, ...systems.map((s) => ({ key: 's:' + s, label: SYSTEM_NAMES[s] }))] : []),
      ...platforms.map((p) => ({ key: 'p:' + p, label: PLATFORM_NAMES[p] })),
      ...(all.some((g) => !g.platform && !g.emulation) ? [{ key: 'local', label: 'Hors plateforme' }] : []),
      ...collections.map((c) => ({ key: 'c:' + c.id, label: c.name }))
    ]
  }, [all, collections, query])
  // Jeux de chaque collection (une collection automatique se calcule d'après ses règles).
  const inCollection = useMemo(() => new Map(collections.map((c) => [c.id, new Set(collectionGames(c, all, collections).map((g) => g.id))])), [collections, all])
  const games = useMemo(() => {
    const by: Record<LibSort, (a: Game, b: Game) => number> = {
      az: byName,
      recent: (a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || byName(a, b),
      time: (a, b) => b.playtimeSec - a.playtimeSec,
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0)
    }
    const keep = (g: Game): boolean => {
      if (filter === 'fav') return g.favorite
      if (filter === 'never') return !g.playtimeSec
      if (filter === 'local') return !g.platform && !g.emulation
      if (filter === 'pc') return !g.emulation
      if (filter.startsWith('s:')) return g.emulation?.system === filter.slice(2)
      if (filter.startsWith('p:')) return g.platform === filter.slice(2)
      if (filter.startsWith('c:')) return !!inCollection.get(filter.slice(2))?.has(g.id)
      return true
    }
    return smartFilter(all, liveQuery, (g) => [displayName(g), g.fiche?.title]).filter(keep).sort(by[sort])
  }, [all, sort, filter, liveQuery, inCollection])

  const nextSort = () => setSort((x) => cycle(SORTS.map(([k]) => k), x, 1))
  const current = Math.min(index, games.length - 1)

  /** LT / RT. Hors du tri par nom, la liste passe d'abord en A → Z (en le disant), en partant du jeu choisi. */
  const jump = (forward: boolean) => {
    const list = sort === 'az' ? games : [...games].sort(byName)
    const j = letterJump(list, Math.max(0, list.indexOf(games[current])), forward)
    if (sort !== 'az') {
      setSort('az')
      toast('Bibliothèque triée par nom pour aller de lettre en lettre')
    }
    play('tab')
    setIndex(j)
    setLetter({ l: letterOf(list[j]), n: Date.now() })
  }

  return {
    games,
    chips,
    filter,
    query,
    liveQuery,
    bar,
    letter,
    index: current,
    sortLabel: SORTS.find(([k]) => k === sort)![1],
    /** Recherche validée au clavier virtuel. */
    search(value: string) {
      setQuery(value)
      setIndex(0)
      setBar(null)
    },
    /** Touche dans la barre de recherche et de filtres. */
    barInput(a: PadAction) {
      if (bar == null) return
      if (a === 'left' || a === 'right') {
        play('move')
        setBar((bar + (a === 'right' ? 1 : -1) + chips.length) % chips.length)
      } else if (a === 'down' && games.length) {
        play('move')
        setBar(null)
      } else if (a === 'a') {
        play('select')
        const chip = chips[bar]
        if (chip.key === 'search') o.openSearch(query)
        else {
          setFilter(chip.key)
          setIndex(0)
        }
      } else if (a === 'x' && query) {
        // X efface la recherche en cours.
        play('back')
        setQuery('')
      } else if (a === 'select') {
        play('tab')
        nextSort()
      } else if (a === 'b') {
        // B redescend dans la grille (un second B ramène à l'Accueil).
        play('back')
        setBar(null)
      }
    },
    /** Touche dans la grille (celles du jeu choisi, A, X, Y et B, sont communes avec l'Accueil). */
    gridInput(a: PadAction) {
      if (a === 'select') {
        play('tab')
        nextSort()
        setIndex(0)
        return
      }
      if (!games.length) {
        if (a === 'up') setBar(0)
        return
      }
      if (a === 'lt' || a === 'rt') return jump(a === 'rt')
      if (a === 'up' && current < cols) {
        // Depuis la première rangée, ↑ monte dans la barre de filtres.
        play('move')
        setBar(Math.max(0, chips.findIndex((c) => c.key === filter)))
        return
      }
      const delta: Partial<Record<PadAction, number>> = { left: -1, right: 1, up: -cols, down: cols }
      if (delta[a] != null) {
        play('move')
        setIndex(Math.max(0, Math.min(games.length - 1, current + delta[a]!)))
      }
    }
  }
}
