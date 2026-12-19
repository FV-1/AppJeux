// Mode manette : onglets Découvrir (catalogue et liste de souhaits) et Téléchargements (progression, pause).
// La sélection et les commandes restent dans BigPicture ; ce fichier fournit les données et l'affichage.
import { LARGE_COVER_SIZES } from '@shared/thumbs'
import { useEffect, useMemo, useRef, useState } from 'react'
import { normalizeGenres, PLAY_MODES } from '@shared/genres'
import type { DiscoverItem, DiscoverState, DownloadSource, DownloadTask } from '@shared/types'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { Cover } from './common'
import { PadBtn } from './PadExtras'
import type { PadStyle } from '../lib/gamepad'
import { useGridWindow } from '../lib/padGrid'
import type { Chip } from './PadViews'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

/** 'all', 'wish' (liste de souhaits), 'm:<façon de jouer>' (Solo, Multijoueur, Coop) ou 'g:<genre>'. */
export type PadDiscoverFilter = string

/** Dernier état de Découvrir reçu : l'onglet s'affiche aussitôt en y revenant, puis se met à jour. */
let discoverCache: DiscoverState | null = null
const byTitle = new Intl.Collator('fr')

/**
 * Jeux de Découvrir pour le mode manette (trouvés sur Steam et encore en vente), selon le filtre, et les filtres
 * proposés : tout, liste de souhaits, façons de jouer, puis les genres du plus courant au plus rare.
 */
export function usePadDiscover(filter: PadDiscoverFilter, wishlist: number[], active: boolean): { items: DiscoverItem[]; chips: Chip[] } {
  const [d, setD] = useState<DiscoverState | null>(discoverCache)
  useEffect(() => {
    if (!active) return
    const keep = (x: DiscoverState) => {
      discoverCache = x
      setD(x)
    }
    void window.api.discoverState().then(keep, () => undefined)
    return window.api.onDiscover(keep)
  }, [active])
  const all = useMemo(
    () => (d?.items ?? []).filter((i) => i.appId && !i.delisted && !i.notFound).sort((a, b) => byTitle.compare(a.name ?? a.title, b.name ?? b.title)),
    [d]
  )
  const chips = useMemo<Chip[]>(() => {
    const genres = new Map<string, number>()
    for (const i of all) for (const g of normalizeGenres(i.genres)) genres.set(g, (genres.get(g) ?? 0) + 1)
    return [
      { key: 'all', label: 'Tout le catalogue' },
      { key: 'wish', label: 'Liste de souhaits' },
      ...PLAY_MODES.filter((m) => all.some((i) => i.modes?.includes(m))).map((m) => ({ key: 'm:' + m, label: m })),
      ...[...genres].sort((a, b) => b[1] - a[1] || byTitle.compare(a[0], b[0])).map(([g]) => ({ key: 'g:' + g, label: g }))
    ]
  }, [all])
  const items = useMemo(() => {
    if (filter === 'wish') {
      const wish = new Set(wishlist)
      return all.filter((i) => wish.has(i.appId!))
    }
    if (filter.startsWith('m:')) return all.filter((i) => i.modes?.includes(filter.slice(2)))
    if (filter.startsWith('g:')) return all.filter((i) => normalizeGenres(i.genres).includes(filter.slice(2)))
    return all
  }, [all, filter, wishlist])
  return { items, chips }
}

export function PadDiscoverGrid({
  items,
  index,
  cols,
  cardW,
  rowH,
  filter,
  chips,
  bar,
  wishlist
}: {
  items: DiscoverItem[]
  index: number
  cols: number
  cardW: number
  rowH: number
  filter: PadDiscoverFilter
  chips: Chip[]
  /** Position dans la barre des filtres (null : dans la grille). */
  bar: number | null
  wishlist: number[]
}) {
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bar != null) barRef.current?.children[bar]?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [bar])
  const rowOf = Math.floor(index / cols)
  const { firstRow, ref: gridRef, style: scroll } = useGridWindow<HTMLDivElement>(rowOf, rowH)
  const start = firstRow * cols
  const end = Math.min(items.length, (rowOf + Math.ceil(window.innerHeight / rowH) + 2) * cols)
  return (
    <section className="bp-lib fade-in">
      <div className="bp-lib-head">
        <h1>Découvrir</h1>
        <span className="muted">
          {/* Seulement les jeux trouvés sur Steam : le bureau compte aussi ceux « Pas sur Steam ». */}
          {items.length} jeu{items.length > 1 ? 'x' : ''} sur Steam
        </span>
      </div>
      <div className={'bp-lib-bar' + (bar != null ? ' active' : '')} ref={barRef}>
        {chips.map((c, i) => (
          <span key={c.key} className={'bp-lib-chip' + (c.key === filter ? ' on' : '') + (i === bar ? ' focus' : '')}>
            {c.label}
          </span>
        ))}
      </div>
      <div className="bp-lib-viewport">
        {items.length ? (
          <div className="bp-lib-grid" ref={gridRef} style={{ gridTemplateColumns: `repeat(${cols}, ${cardW}px)`, justifyContent: 'space-between', ...scroll }}>
            {items.slice(start, end).map((i, k) => (
              <div key={i.title} className={'bp-card' + (bar == null && start + k === index ? ' focus' : '')} style={{ width: cardW }}>
                <Cover
                  src={i.cover ?? (!i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined)}
                  fallback={i.header ?? `${STEAM_CDN}/${i.appId}/header.jpg`}
                  title={i.name ?? i.title}
                  sizes={LARGE_COVER_SIZES}
                />
                {wishlist.includes(i.appId!) && <span className="bp-fav">♥</span>}
                {bar == null && start + k === index && <span className="bp-card-name">{i.name ?? i.title}</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="bp-help">{filter === 'wish' ? 'Ta liste de souhaits est vide : Y ajoute le jeu sélectionné.' : filter === 'all' ? 'Aucun jeu ici pour le moment.' : 'Aucun jeu de ce type dans le catalogue.'}</p>
        )}
      </div>
    </section>
  )
}

/** Liens de téléchargement d'un jeu de Découvrir dans le catalogue. */
export function useDiscoverSources(): (i: DiscoverItem) => DownloadSource[] {
  const { sourcesByTitle } = useDownloads()
  return (i) => sourcesByTitle.get(downloadTitle(i.title)) ?? []
}

const dlState = (t: DownloadTask) => {
  if (t.status === 'downloading') return t.notice ?? `${downloadBytes(t.received)} / ${t.total ? downloadBytes(t.total) : '?'} · ${downloadBytes(t.speed)}/s`
  if (t.status === 'paused') return 'En pause'
  if (t.status === 'error') return t.error ?? 'Erreur'
  if (t.status === 'cancelled') return 'Arrêté'
  if (t.importStatus === 'extracting') return 'Extraction…'
  if (t.importStatus === 'checking') return 'Vérification antivirus…'
  if (t.importStatus === 'added') return 'Prêt à jouer'
  return t.importMessage ?? 'Terminé'
}

/** Liste des téléchargements : les commandes (Jouer, Arrêter, Effacer l'historique) sont dans la légende, sans pastilles en double. */
export function PadDownloads({ tasks, index, confirm, busy, style, onSelect }: { tasks: DownloadTask[]; index: number; confirm: boolean; busy: boolean; style: PadStyle; onSelect: (index: number) => void }) {
  return (
    <section className="bp-options fade-in" aria-busy={busy || undefined}>
      <h1>Téléchargements</h1>
      <div className="bp-options-list">
        {tasks.length ? (
          tasks.map((t, i) => {
            const pct = t.total ? Math.min(100, Math.round((t.received / t.total) * 100)) : t.status === 'completed' ? 100 : 0
            return (
              <button key={t.id} className={'bp-option bp-download' + (i === index ? ' focus' : '')} aria-pressed={i === index} onClick={() => onSelect(i)}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
                  <b>{t.title}</b>
                  <span className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <small className="muted">
                    {i === index && confirm ? <>Appuie encore sur <PadBtn k="x" label="X" style={style} /> pour arrêter ce téléchargement</> : dlState(t)}
                  </small>
                </span>
                <b>{pct} %</b>
              </button>
            )
          })
        ) : (
          <p className="bp-help">Aucun téléchargement. Dans Découvrir, ouvre un jeu puis <PadBtn k="a" label="A" style={style} /> pour le télécharger s'il est disponible.</p>
        )}
      </div>
    </section>
  )
}
