// Mode manette : onglets Découvrir (catalogue, promos, liste de souhaits) et Téléchargements (progression, pause).
// La sélection et les commandes restent dans BigPicture ; ce fichier fournit les données et l'affichage.
import { useEffect, useMemo, useState } from 'react'
import type { DiscoverItem, DiscoverState, DownloadSource, DownloadTask } from '@shared/types'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { Cover } from './common'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

export type PadDiscoverFilter = 'promo' | 'wish' | 'free' | 'all'
export const PAD_DISCOVER_FILTERS: [PadDiscoverFilter, string][] = [
  ['promo', 'En promo'],
  ['wish', 'Liste de souhaits'],
  ['free', 'Gratuits'],
  ['all', 'Tout le catalogue']
]

/** Jeux de Découvrir pour le mode manette (trouvés sur Steam et encore en vente), selon le filtre. */
export function usePadDiscover(filter: PadDiscoverFilter, wishlist: number[], active: boolean): DiscoverItem[] {
  const [d, setD] = useState<DiscoverState | null>(null)
  useEffect(() => {
    if (!active) return
    void window.api.discoverState().then(setD, () => undefined)
    return window.api.onDiscover(setD)
  }, [active])
  return useMemo(() => {
    const wish = new Set(wishlist)
    const items = (d?.items ?? []).filter((i) => i.appId && !i.delisted && !i.notFound)
    if (filter === 'promo') return items.filter((i) => (i.price?.discount ?? 0) > 0).sort((a, b) => b.price!.discount - a.price!.discount)
    if (filter === 'wish') return items.filter((i) => wish.has(i.appId!))
    if (filter === 'free') return items.filter((i) => i.free)
    return [...items].sort((a, b) => (a.name ?? a.title).localeCompare(b.name ?? b.title, 'fr'))
  }, [d, filter, wishlist])
}

const priceText = (i: DiscoverItem) =>
  i.comingSoon ? 'À venir' : i.free ? 'Gratuit' : i.price ? (i.price.discount > 0 ? `-${i.price.discount} % · ${euros(i.price.final)}` : euros(i.price.final)) : 'Prix indisponible'

export function PadDiscoverGrid({
  items,
  index,
  cols,
  cardW,
  rowH,
  filter,
  wishlist,
  downloadable
}: {
  items: DiscoverItem[]
  index: number
  cols: number
  cardW: number
  rowH: number
  filter: PadDiscoverFilter
  wishlist: number[]
  downloadable: (i: DiscoverItem) => boolean
}) {
  const cur = items[index]
  const rowOf = Math.floor(index / cols)
  return (
    <section className="bp-lib fade-in">
      <div className="bp-lib-head">
        <h1>Découvrir</h1>
        <span className="muted">
          {items.length} jeu{items.length > 1 ? 'x' : ''}
        </span>
        {cur && (
          <span className="bp-lib-current">
            <b>{cur.name ?? cur.title}</b> · {priceText(cur)}
            {wishlist.includes(cur.appId!) ? ' · ♥ dans ta liste' : ''}
            {downloadable(cur) ? ' · téléchargeable' : ''}
          </span>
        )}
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
          <div className="bp-lib-grid" style={{ gridTemplateColumns: `repeat(${cols}, ${cardW}px)`, transform: `translateY(${-Math.max(0, rowOf - 1) * rowH}px)` }}>
            {items.map((i, k) => (
              <div key={i.title} className={'bp-card' + (k === index ? ' focus' : '')} style={{ width: cardW }}>
                <Cover
                  src={i.cover ?? (!i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined)}
                  fallback={i.header ?? `${STEAM_CDN}/${i.appId}/header.jpg`}
                  title={i.name ?? i.title}
                />
                {wishlist.includes(i.appId!) && <span className="bp-fav">♥</span>}
                {(i.price?.discount ?? 0) > 0 && <span className="bp-sale">-{i.price!.discount} %</span>}
                {k === index && <span className="bp-card-name">{i.name ?? i.title}</span>}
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

export function PadDownloads({ tasks, index, confirm }: { tasks: DownloadTask[]; index: number; confirm: boolean }) {
  return (
    <section className="bp-options fade-in">
      <h1>Téléchargements</h1>
      <div className="bp-options-list">
        {tasks.length ? (
          tasks.map((t, i) => {
            const pct = t.total ? Math.min(100, Math.round((t.received / t.total) * 100)) : t.status === 'completed' ? 100 : 0
            return (
              <div key={t.id} className={'bp-option bp-download' + (i === index ? ' focus' : '')}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
                  <b>{t.title}</b>
                  <span className="bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                  <small className="muted">
                    {i === index && confirm ? 'Appuie encore sur X pour arrêter ce téléchargement' : dlState(t)}
                  </small>
                </span>
                <b>{pct} %</b>
              </div>
            )
          })
        ) : (
          <p className="bp-help">Aucun téléchargement. Dans Découvrir, A télécharge le jeu sélectionné s'il est disponible.</p>
        )}
      </div>
    </section>
  )
}
