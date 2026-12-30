// Cartes à collectionner : album lu auprès du processus principal, et calculs d'affichage.
import { useEffect, useRef, useState } from 'react'
import { rarityOf, type CardDef, type CardKind, type CardsAlbum, type DrawnCard, type GameCards, type OwnedCard, type Pack, type Rarity, type SeriesSummary, type TestPackOptions } from '@shared/cards'
import { useApp } from './app'
import { errorMessage } from './format'

/**
 * Relit `load` quand l'état des cartes change (Booster gagné, ouvert…), et toutes les 3 s tant que des Séries
 * sont en cours de création. `reload` force une relecture (après une ouverture).
 */
function useCardsData<T extends { building?: boolean }>(load: (() => Promise<T>) | null, deps: unknown[]): { data: T | null; reload: () => void } {
  const { state } = useApp()
  const [data, setData] = useState<T | null>(null)
  const [tick, setTick] = useState(0)
  const key = JSON.stringify(state.cards ?? null) + state.games.length
  useEffect(() => {
    if (!load) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const read = () =>
      void load().then(
        (d) => {
          if (!alive) return
          setData(d)
          if (d.building) timer = setTimeout(read, 3000)
        },
        () => undefined
      )
    read()
    return () => {
      alive = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, !!load, ...deps])
  return { data, reload: () => setTick((t) => t + 1) }
}

/** Album : une ligne par Série (sans ses cartes), Boosters en attente, Poussière et compteurs. */
export function useCardsAlbum(active = true): { album: CardsAlbum | null; reload: () => void } {
  const { data, reload } = useCardsData(active ? () => window.api.cardsAlbum() : null, [])
  return { album: data, reload }
}

/** Cartes d'une Série (null : aucune Série ouverte). */
export function useGameCards(gameId: string | null | undefined): { data: GameCards | null; reload: () => void } {
  const r = useCardsData(gameId ? () => window.api.cardsGame(gameId) : null, [gameId])
  return { data: gameId && r.data?.series?.gameId === gameId ? r.data : null, reload: r.reload }
}

/** Boosters en attente regroupés : ceux de chaque jeu, puis les généraux. */
export function packGroups(packs: Pack[], series: SeriesSummary[]): { key: string; label: string; first: Pack; count: number }[] {
  const groups = new Map<string, { key: string; label: string; first: Pack; count: number }>()
  for (const p of packs) {
    const key = p.gameId ?? ''
    const g = groups.get(key)
    if (g) g.count++
    else groups.set(key, { key, label: p.gameId ? (series.find((s) => s.gameId === p.gameId)?.title ?? 'Booster du jeu') : 'Booster général', first: p, count: 1 })
  }
  return [...groups.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || a.label.localeCompare(b.label, 'fr'))
}

/** Titre d'un Booster ouvert : le jeu si toutes ses cartes en viennent. */
export function packTitle(cards: DrawnCard[] | null, pack?: Pack): string {
  if (cards?.length && cards.every((c) => c.gameId === cards[0].gameId) && pack?.gameId) return cards[0].title
  return pack?.gameId && !cards ? 'Booster du jeu' : 'Booster général'
}

export type OwnedFilter = 'all' | 'owned' | 'missing'
export interface CardFilter {
  kind: CardKind | null
  rarity: Rarity | null
  owned: OwnedFilter
  holo: boolean
}
export const NO_FILTER: CardFilter = { kind: null, rarity: null, owned: 'all', holo: false }

export function filterCards(cards: CardDef[], owned: Record<string, OwnedCard>, f: CardFilter): CardDef[] {
  return cards.filter((c) => {
    const o = owned[c.id]
    if (f.kind && c.kind !== f.kind) return false
    if (f.rarity && rarityOf(c) !== f.rarity) return false
    if (f.owned === 'owned' && !o) return false
    if (f.owned === 'missing' && o) return false
    if (f.holo && !o?.h) return false
    return true
  })
}

export const minutes = (sec: number) => `${Math.floor(sec / 60)} min`

export interface BoosterFlow {
  open: boolean
  label: string
  result: { pack: Pack; cards: DrawnCard[] } | null
  error?: string
  /** Booster en attente montré fermé : rien n'est tiré (ni retiré du compte) avant `draw`. */
  pack?: Pack
  /** Change à chaque nouveau paquet présenté. */
  round: number
  /** Tire les cartes du paquet présenté, quand on le déchire. */
  draw(): void
  /** Ouvre un Booster en attente (le premier si `pack` est absent). */
  start(pack?: Pack, label?: string): void
  /** Booster de test (illimité) ; « suivant » en rouvre un avec les mêmes réglages. */
  startTest(options: TestPackOptions, label: string): void
  /** Booster de test en cours : il y en a toujours un suivant. */
  test: boolean
  next(): void
  close(): void
}

/** Ouverture des Boosters, d'un paquet au suivant ; `reload` relit l'album une fois les cartes reçues. */
export function useBoosterFlow(album: CardsAlbum | null, reload: () => void): BoosterFlow {
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState('Booster')
  const [result, setResult] = useState<BoosterFlow['result']>(null)
  const [error, setError] = useState<string>()
  const [test, setTest] = useState<{ options: TestPackOptions; label: string } | null>(null)
  const [pack, setPack] = useState<Pack>()
  const [round, setRound] = useState(0)
  // Le tirage attend que le paquet soit déchiré : le fermer avant ne coûte pas de Booster.
  const pending = useRef<(() => Promise<{ pack: Pack; cards: DrawnCard[] }>) | null>(null)
  const begin = (name: string, call: () => Promise<{ pack: Pack; cards: DrawnCard[] }>, p?: Pack) => {
    pending.current = call
    setOpen(true)
    setResult(null)
    setError(undefined)
    setLabel(name)
    setPack(p)
    setRound((r) => r + 1)
  }
  const draw = () => {
    const call = pending.current
    if (!call) return
    pending.current = null
    setError(undefined)
    call().then(
      (r) => {
        setResult(r)
        reload()
      },
      (e: unknown) => {
        pending.current = call
        setError(errorMessage(e))
      }
    )
  }
  const start = (pack?: Pack, name?: string) => {
    const p = pack ?? album?.packs[0]
    setTest(null)
    begin(name ?? (p?.gameId ? (album?.series.find((s) => s.gameId === p.gameId)?.title ?? 'Booster du jeu') : 'Booster général'), () => window.api.cardsOpen(p?.id), p)
  }
  const startTest = (options: TestPackOptions, name: string) => {
    setTest({ options, label: name })
    begin(name, () => window.api.cardsTestOpen(options))
  }
  return {
    open,
    label,
    result,
    error,
    pack,
    round,
    draw,
    start,
    startTest,
    test: !!test,
    // Le Booster suivant est le premier de l'album relu (celui qui vient d'être ouvert n'y est plus).
    next: () => (test ? startTest(test.options, test.label) : start(album?.packs.find((p) => p.id !== result?.pack.id))),
    close: () => {
      pending.current = null
      setOpen(false)
      setResult(null)
      reload()
    }
  }
}
