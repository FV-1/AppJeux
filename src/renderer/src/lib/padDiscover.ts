// Mode manette : onglet Découvrir (grille, filtres, liste de souhaits, téléchargement, fiche en thème PS5).
import { useEffect, useState } from 'react'
import type { DiscoverItem } from '@shared/types'
import type { Ps5CardCommand } from '../components/Ps5CardScreen'
import { useDiscoverSources, usePadDiscover, type PadDiscoverFilter } from '../components/PadTabs'
import { useDownloads } from './downloads'
import { glyph, type PadAction } from './gamepad'
import type { LegendItem } from './padLegend'
import type { PadTools } from './padTools'
import { toggleWish } from './wishlist'

export function usePadDiscoverTab(o: { active: boolean; ps5: boolean; cols: number; wishlist: number[]; leave: () => void } & PadTools) {
  const { active, ps5, cols, wishlist, leave, run, toast, play, style } = o
  const [filter, setFilter] = useState<PadDiscoverFilter>('all')
  const [index, setIndex] = useState(0)
  /** Position dans la barre des filtres (null = dans la grille). */
  const [bar, setBar] = useState<number | null>(null)
  /** Thème classique : A appuyé une fois sur ce jeu, le prochain A lance le téléchargement. */
  const [armed, setArmed] = useState<number | null>(null)
  /** Thème PS5 : fiche d'un jeu (comme une page de la boutique), qui reçoit toutes les touches. */
  const [store, setStore] = useState<DiscoverItem | null>(null)
  const [storeCommand, setStoreCommand] = useState<Ps5CardCommand | null>(null)
  const [storeLegend, setStoreLegend] = useState<LegendItem[]>([])
  const { refresh } = useDownloads()
  const sourcesOf = useDiscoverSources()
  const { items, chips } = usePadDiscover(filter, wishlist, active)
  const storeOpen = !!store && ps5 && active
  useEffect(() => {
    if (store && !(ps5 && active)) setStore(null)
  }, [store, ps5, active])

  const n = items.length
  const current = Math.min(index, Math.max(0, n - 1))
  const item = items[current]
  const wish = (appId: number) => void run(toggleWish(appId, wishlist), wishlist.includes(appId) ? 'Retiré de ta liste de souhaits' : 'Ajouté à ta liste de souhaits')

  const download = (it: DiscoverItem & { appId: number }) => {
    const sources = sourcesOf(it)
    const single = sources.length === 1 && sources[0].direct ? sources[0] : undefined
    if (single && armed !== it.appId) {
      // Un téléchargement ne part pas sur un seul appui : A une seconde fois pour confirmer.
      setArmed(it.appId)
      toast(`Appuie encore sur ${glyph('A', style)} pour télécharger ${it.name ?? it.title}`)
    } else if (single) {
      setArmed(null)
      void run(window.api.downloadStart(single.id), `Téléchargement de ${it.name ?? it.title} lancé`).then(() => refresh())
    } else if (sources.length) toast('Plusieurs fichiers à choisir : lance ce téléchargement depuis le mode bureau', true)
    else if (it.free) void run(window.api.openSteam(it.appId, 'install'), 'Steam s’ouvre pour installer le jeu')
    else void run(window.api.openSteam(it.appId, 'store'))
  }

  /** Barre des filtres : tout, liste de souhaits, Solo / Multijoueur / Coop, puis les genres. */
  const barInput = (a: PadAction, at: number) => {
    if (a === 'left' || a === 'right') {
      play('move')
      setBar(Math.max(0, Math.min(chips.length - 1, at + (a === 'right' ? 1 : -1))))
    } else if (a === 'a' && chips[at]) {
      play('select')
      setFilter(chips[at].key)
      setIndex(0)
    } else if (a === 'down' || a === 'b') {
      // B redescend dans la grille, comme ↓ (un second B ramène à l'Accueil).
      play(a === 'b' ? 'back' : 'move')
      setBar(null)
    }
  }

  const gridInput = (a: PadAction) => {
    const delta: Partial<Record<PadAction, number>> = { left: -1, right: 1, up: -cols, down: cols, lt: -cols * 3, rt: cols * 3 }
    if (a === 'up' && (current < cols || !n)) {
      // Depuis la première rangée, ↑ monte dans la barre des filtres, sur le filtre actuel.
      play('move')
      setBar(Math.max(0, chips.findIndex((c) => c.key === filter)))
    } else if (delta[a] != null && n) {
      play('move')
      setIndex(Math.max(0, Math.min(n - 1, current + delta[a]!)))
    } else if (a === 'a' && item?.appId) {
      play('select')
      // Thème PS5 : la fiche du jeu (vidéos, captures, présentation, config), d'où il se télécharge.
      if (ps5) setStore(item)
      else download({ ...item, appId: item.appId })
    } else if (a === 'y' && item?.appId) {
      play('select')
      wish(item.appId)
    } else if (a === 'b') {
      play('back')
      leave()
    }
  }

  const shown = active && bar == null ? item : undefined
  return {
    items,
    chips,
    filter,
    bar,
    index: current,
    store: storeOpen ? store : null,
    storeCommand,
    storeLegend,
    setStoreLegend,
    closeStore: () => setStore(null),
    sendStore: (key: PadAction) => setStoreCommand((c) => ({ key, n: (c?.n ?? 0) + 1 })),
    wish,
    /** Toute autre touche que A annule un téléchargement en attente de confirmation. */
    disarm: (a: PadAction) => a !== 'a' && setArmed(null),
    input: (a: PadAction) => (bar != null ? barInput(a, bar) : gridInput(a)),
    /** Ce que la légende annonce pour le jeu choisi. */
    legend: {
      discoverPrimary: shown ? (ps5 ? 'Voir la fiche' : sourcesOf(shown).length ? 'Télécharger' : shown.free ? 'Installer avec Steam' : 'Voir sur Steam') : undefined,
      discoverWished: !!shown?.appId && wishlist.includes(shown.appId),
      discoverConfirm: !!shown?.appId && armed === shown.appId,
      discoverBar: active && bar != null
    }
  }
}
