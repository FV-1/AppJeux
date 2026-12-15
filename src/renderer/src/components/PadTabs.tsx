// Mode manette : onglets Découvrir (catalogue et liste de souhaits) et Téléchargements (progression, pause).
// La sélection et les commandes restent dans BigPicture ; ce fichier fournit les données et l'affichage.
import { LARGE_COVER_SIZES } from '@shared/thumbs'
import { useEffect, useMemo, useState } from 'react'
import type { DiscoverItem, DiscoverState, DownloadSource, DownloadTask } from '@shared/types'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { Cover } from './common'
import { PadBtn } from './PadExtras'
import type { PadStyle } from '../lib/gamepad'
import { useGridWindow } from '../lib/padGrid'
import { canClearDownloadHistory, canStopDownload, downloadPrimary } from '@shared/downloadControls'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

export type PadDiscoverFilter = 'wish' | 'all'
export const PAD_DISCOVER_FILTERS: [PadDiscoverFilter, string][] = [
  ['wish', 'Liste de souhaits'],
  ['all', 'Tout le catalogue']
]

/** Dernier état de Découvrir reçu : l'onglet s'affiche aussitôt en y revenant, puis se met à jour. */
let discoverCache: DiscoverState | null = null
const byTitle = new Intl.Collator('fr')

/** Jeux de Découvrir pour le mode manette (trouvés sur Steam et encore en vente), selon le filtre. */
export function usePadDiscover(filter: PadDiscoverFilter, wishlist: number[], active: boolean): DiscoverItem[] {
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
  return useMemo(() => {
    const wish = new Set(wishlist)
    const items = (d?.items ?? []).filter((i) => i.appId && !i.delisted && !i.notFound)
    if (filter === 'wish') return items.filter((i) => wish.has(i.appId!))
    return [...items].sort((a, b) => byTitle.compare(a.name ?? a.title, b.name ?? b.title))
  }, [d, filter, wishlist])
}

export function PadDiscoverGrid({
  items,
  index,
  cols,
  cardW,
  rowH,
  filter,
  wishlist
}: {
  items: DiscoverItem[]
  index: number
  cols: number
  cardW: number
  rowH: number
  filter: PadDiscoverFilter
  wishlist: number[]
}) {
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
      <div className="bp-lib-bar">
        {PAD_DISCOVER_FILTERS.map(([k, label]) => (
          <span key={k} className={'bp-lib-chip' + (k === filter ? ' on' : '')}>
            {label}
          </span>
        ))}
      </div>
      <div className="bp-lib-viewport">
        {items.length ? (
          <div className="bp-lib-grid" ref={gridRef} style={{ gridTemplateColumns: `repeat(${cols}, ${cardW}px)`, justifyContent: 'space-between', ...scroll }}>
            {items.slice(start, end).map((i, k) => (
              <div key={i.title} className={'bp-card' + (start + k === index ? ' focus' : '')} style={{ width: cardW }}>
                <Cover
                  src={i.cover ?? (!i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined)}
                  fallback={i.header ?? `${STEAM_CDN}/${i.appId}/header.jpg`}
                  title={i.name ?? i.title}
                  sizes={LARGE_COVER_SIZES}
                />
                {wishlist.includes(i.appId!) && <span className="bp-fav">♥</span>}
                {start + k === index && <span className="bp-card-name">{i.name ?? i.title}</span>}
              </div>
            ))}
          </div>
        ) : (
          <p className="bp-help">{filter === 'wish' ? 'Ta liste de souhaits est vide : Y ajoute le jeu sélectionné.' : 'Aucun jeu ici pour le moment.'}</p>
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

export function PadDownloads({ tasks, index, confirm, busy, style, onPrimary, onStop, onClear, onSelect }: { tasks: DownloadTask[]; index: number; confirm: boolean; busy: boolean; style: PadStyle; onPrimary: () => void; onStop: () => void; onClear: () => void; onSelect: (index: number) => void }) {
  const task = tasks[index]
  const primary = task && downloadPrimary(task)
  const clearable = tasks.some(canClearDownloadHistory)
  // Boutons seulement s'il y a quelque chose à faire (pas de bouton grisé au-dessus d'une liste vide).
  const controls = !!primary || task?.status === 'completed' || (!!task && canStopDownload(task)) || clearable
  return (
    <section className="bp-options fade-in">
      <h1>Téléchargements</h1>
      {controls && <div className="bp-download-controls">
        {primary && <button className="btn" disabled={busy} onClick={onPrimary}>{primary.label}</button>}
        {task?.status === 'completed' && <button className="btn" disabled={busy} onClick={onPrimary}>{task.gameId ? 'Jouer' : 'Afficher le fichier'}</button>}
        {task && canStopDownload(task) && <button className="btn" disabled={busy} onClick={onStop}>{confirm ? 'Confirmer l’arrêt' : 'Arrêter'}</button>}
        {clearable && <button className="btn" disabled={busy} onClick={onClear}>Effacer l’historique</button>}
      </div>}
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
          <p className="bp-help">Aucun téléchargement. Dans Découvrir, <PadBtn k="a" label="A" style={style} /> télécharge le jeu sélectionné s'il est disponible.</p>
        )}
      </div>
    </section>
  )
}
