// Mode manette, thème PS5 : fiche d'un jeu de Découvrir, comme une page de la boutique de la console. L'image du jeu en
// haut avec son logo, Télécharger et la liste de souhaits, puis en descendant : vidéos et captures, présentation,
// informations et config requise. BigPicture transmet toutes les touches (`command`) ; Retour ferme d'abord ce qui est
// ouvert par-dessus (visionneuse, choix du fichier), puis la fiche (`onClose`).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DiscoverDetails, DiscoverItem, DownloadSource } from '@shared/types'
import { formatReleaseDate } from '@shared/dates'
import { normalizeGenres, playModes } from '@shared/genres'
import { downloadTitle, useDownloads } from '../lib/downloads'
import { useApp } from '../lib/app'
import { count, errorMessage, size } from '../lib/format'
import type { PadAction } from '../lib/gamepad'
import type { LegendItem } from '../lib/padLegend'
import { Description } from './Description'
import { Icon } from './Icon'
import { centerInRow, mediaCount, padMedia, PadMediaViewer } from './PadMedia'
import { ConfigDetails, type Ps5CardCommand } from './Ps5CardScreen'

type Sound = (kind: 'move' | 'select' | 'back' | 'tab') => void
type Zone = 'buttons' | 'media' | 'read'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
/** Pas de défilement de la lecture (↑ ↓), en pixels ; LT / RT défilent d'une page. */
const STEP = 260

/** Détails Steam déjà lus pendant la session : revenir sur un jeu l'affiche aussitôt. */
const detailsCache = new Map<number, DiscoverDetails>()

export function Ps5StoreScreen({
  item,
  wished,
  command,
  onLegend,
  onWish,
  onDownloads,
  onClose,
  play
}: {
  item: DiscoverItem
  wished: boolean
  command: Ps5CardCommand | null
  onLegend: (items: LegendItem[]) => void
  onWish: () => void
  /** Ouvre l'onglet Téléchargements (téléchargement en cours de ce jeu). */
  onDownloads: () => void
  onClose: () => void
  play: Sound
}) {
  const { run, toast } = useApp()
  const appId = item.appId!
  const [d, setD] = useState<DiscoverDetails | null>(() => detailsCache.get(appId) ?? null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (detailsCache.has(appId)) return setD(detailsCache.get(appId)!)
    let alive = true
    window.api.discoverDetails(appId).then(
      (x) => {
        detailsCache.set(appId, x)
        if (alive) setD(x)
      },
      (e) => alive && setError(errorMessage(e))
    )
    return () => {
      alive = false
    }
  }, [appId])

  /* ---------- Télécharger, Installer avec Steam ou Voir sur Steam ---------- */
  const { sourcesByTitle, tasks, refresh } = useDownloads()
  const sources = sourcesByTitle.get(downloadTitle(item.title)) ?? []
  const task = tasks.find((t) => sources.some((s) => s.id === t.sourceId) && (t.status === 'downloading' || t.status === 'paused' || t.resumable))
  const [choosing, setChoosing] = useState<number | null>(null)
  const start = (source: DownloadSource) => {
    setChoosing(null)
    void run(window.api.downloadStart(source.id), source.direct ? `Téléchargement de ${d?.name ?? item.name ?? item.title} lancé` : 'Lien ouvert chez l’hébergeur').then(() => refresh())
  }
  const bytes = sources.length === 1 && sources[0].bytes ? sources[0].bytes : d?.downloadBytes
  const primary = task
    ? { label: 'Voir le téléchargement', run: onDownloads }
    : sources.length
      ? { label: 'Télécharger', run: () => (sources.length > 1 ? setChoosing(0) : start(sources[0])) }
      : item.free || d?.free
        ? { label: 'Installer avec Steam', run: () => void run(window.api.openSteam(appId, 'install'), 'Steam s’ouvre pour installer le jeu') }
        : { label: 'Voir sur Steam', run: () => void run(window.api.openSteam(appId, 'store')) }

  /* ---------- Contenu ---------- */
  const media = useMemo(() => padMedia(d?.trailers, d?.screenshots ?? []), [d])
  const name = d?.name ?? item.name ?? item.title
  const genres = normalizeGenres(d?.genres ?? item.genres)
  const modes = d ? playModes(d.categories) : (item.modes ?? [])
  const devs = d?.developers ?? []
  const pubs = d?.publishers ?? []
  const same = devs.length > 0 && devs.join('|') === pubs.join('|')
  const year = d?.releaseDate ? /\d{4}/.exec(d.releaseDate)?.[0] : undefined
  const info: [string, string][] = [
    ...(same ? ([['Développeur et éditeur', devs.join(', ')]] as [string, string][]) : []),
    ...(!same && devs.length ? ([['Développeur', devs.join(', ')]] as [string, string][]) : []),
    ...(!same && pubs.length ? ([['Éditeur', pubs.join(', ')]] as [string, string][]) : []),
    ...(d?.releaseDate ? ([['Sortie', d.comingSoon ? `Prévue : ${d.releaseDate}` : formatReleaseDate(d.releaseDate)]] as [string, string][]) : []),
    ...(genres.length ? ([['Genres', genres.join(', ')]] as [string, string][]) : []),
    ...(modes.length ? ([['Modes de jeu', modes.join(', ')]] as [string, string][]) : []),
    ...(bytes ? ([['Taille du téléchargement', size(bytes)]] as [string, string][]) : []),
    ...(d?.metacritic ? ([['Metacritic', `${d.metacritic.score} / 100`]] as [string, string][]) : []),
    ...(d?.reviews ? ([['Évaluations Steam', count(d.reviews)]] as [string, string][]) : []),
    ...(d?.requiredAge ? ([['Âge minimum', `${d.requiredAge} ans`]] as [string, string][]) : [])
  ]
  const [logoFailed, setLogoFailed] = useState(false)
  const art = d?.hero ?? d?.header ?? item.header ?? `${STEAM_CDN}/${appId}/library_hero.jpg`

  /* ---------- Navigation : boutons, rangée des médias, puis lecture ---------- */
  const [zone, setZone] = useState<Zone>('buttons')
  const [button, setButton] = useState(0)
  const [mediaIndex, setMediaIndex] = useState(0)
  const [viewer, setViewer] = useState<number | null>(null)
  const viewerKeys = useRef<(k: PadAction) => void>(() => undefined)
  const [viewerLegend, setViewerLegend] = useState<LegendItem[]>([])
  const scroller = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLElement>(null)
  const readRef = useRef<HTMLElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const top = (el: HTMLElement | null) => (el ? Math.max(0, el.offsetTop - 140) : 0)
  // Position visée par le dernier défilement : des appuis rapprochés s'enchaînent depuis elle, pas depuis l'endroit où
  // le glissement en cours est arrivé.
  const target = useRef(0)
  const scrollTo = (y: number) => {
    const el = scroller.current
    target.current = el ? Math.max(0, Math.min(y, el.scrollHeight - el.clientHeight)) : y
    el?.scrollTo?.({ top: target.current, behavior: 'smooth' })
  }
  const go = (z: Zone) => {
    setZone(z)
    if (z === 'buttons') scrollTo(0)
    else if (z === 'media') scrollTo(top(mediaRef.current))
    else scrollTo(top(readRef.current))
  }
  useLayoutEffect(() => centerInRow(rowRef.current, rowRef.current?.children[mediaIndex]), [mediaIndex])

  const handle = (k: PadAction) => {
    if (viewer != null) {
      if (k === 'b') {
        play('back')
        setViewer(null)
      } else viewerKeys.current(k)
      return
    }
    if (choosing != null) {
      if (k === 'up' || k === 'down') {
        play('move')
        setChoosing((c) => ((c ?? 0) + (k === 'down' ? 1 : -1) + sources.length) % sources.length)
      } else if (k === 'a' && sources[choosing]) {
        play('select')
        start(sources[choosing])
      } else if (k === 'b') {
        play('back')
        setChoosing(null)
      }
      return
    }
    if (k === 'b') {
      play('back')
      return onClose()
    }
    if (k === 'y') {
      play('select')
      return onWish()
    }
    if (zone === 'buttons') {
      if (k === 'left' || k === 'right') {
        play('move')
        setButton(k === 'right' ? 1 : 0)
      } else if (k === 'a') {
        play('select')
        if (button === 0) primary.run()
        else onWish()
      } else if (k === 'down') {
        play('move')
        go(media.length ? 'media' : 'read')
      }
    } else if (zone === 'media') {
      if ((k === 'left' || k === 'right') && media.length > 1) {
        play('move')
        setMediaIndex((x) => Math.max(0, Math.min(media.length - 1, x + (k === 'right' ? 1 : -1))))
      } else if (k === 'a') {
        play('select')
        setViewer(mediaIndex)
      } else if (k === 'up') {
        play('move')
        go('buttons')
      } else if (k === 'down') {
        play('move')
        go('read')
      }
    } else {
      const el = scroller.current
      if (!el) return
      const by = k === 'up' || k === 'down' ? STEP : k === 'lt' || k === 'rt' ? el.clientHeight * 0.85 : 0
      if (!by) return
      const next = target.current + (k === 'up' || k === 'lt' ? -by : by)
      // En remontant au-dessus de la présentation, la sélection revient sur la rangée des médias (ou les boutons).
      if (next < top(readRef.current) - 4) return go(media.length ? 'media' : 'buttons')
      scrollTo(next)
    }
  }
  const handler = useRef(handle)
  handler.current = handle
  const last = useRef(command?.n ?? 0)
  useEffect(() => {
    if (!command || command.n === last.current) return
    last.current = command.n
    handler.current(command.key)
  }, [command])

  const legendKey = JSON.stringify([viewer != null, viewerLegend, choosing != null, zone, button, primary.label, wished])
  useEffect(() => {
    const back: LegendItem = ['b', 'B', 'Retour']
    const wish: LegendItem = ['y', 'Y', wished ? 'Retirer de ma liste' : 'Ajouter à ma liste']
    if (viewer != null) onLegend([...viewerLegend, back])
    else if (choosing != null) onLegend([['a', 'A', 'Télécharger ce fichier'], back])
    else if (zone === 'buttons') onLegend([['a', 'A', button === 0 ? primary.label : wished ? 'Retirer de ma liste' : 'Ajouter à ma liste'], ...(button === 0 ? [wish] : []), back])
    else if (zone === 'media') onLegend([['a', 'A', media[mediaIndex]?.kind === 'video' ? 'Lire' : 'Agrandir'], wish, back])
    else onLegend([['lr', '↑ ↓', 'Défiler'], wish, back])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legendKey, mediaIndex])

  return (
    <section className={'ps5-cv kind-store' + (zone === 'buttons' ? '' : ' scrolled')} role="dialog" aria-label={`Fiche de ${name}`}>
      <div className={'ps5-st-scroll zone-' + zone} ref={scroller}>
        {/* L'image du jeu défile avec la page : en descendant, le texte passe sur un fond sombre. */}
        <div className="ps5-st-hero" aria-hidden="true">
          <img decoding="async" src={art} alt="" onError={(e) => item.header && e.currentTarget.src !== item.header && (e.currentTarget.src = item.header)} />
        </div>
        <div className="ps5-st-top">
          {d?.logo && !logoFailed ? (
            <img decoding="async" className="ps5-st-logo" src={d.logo} alt={name} onError={() => setLogoFailed(true)} />
          ) : (
            <h1 className="ps5-title">{name}</h1>
          )}
          <p className="ps5-st-meta">{[...genres.slice(0, 3), ...modes, year].filter(Boolean).join(' · ')}</p>
          <div className="ps5-buttons">
            <span className={'ps5-play' + (zone === 'buttons' && button === 0 ? ' focus' : '')}>
              {primary.label}
              {primary.label === 'Télécharger' && bytes ? <small>{size(bytes)}</small> : null}
            </span>
            <span className={'ps5-more' + (wished ? ' wished' : '') + (zone === 'buttons' && button === 1 ? ' focus' : '')} aria-label={wished ? 'Retirer de ma liste de souhaits' : 'Ajouter à ma liste de souhaits'}>
              <Icon name="heart" size={28} />
            </span>
          </div>
          {task && (
            <div className="ps5-st-task">
              <span className="ps5-cv-bar">
                <i style={{ width: `${task.total ? Math.min(100, (task.received / task.total) * 100) : 0}%` }} />
              </span>
              <span>{task.status === 'paused' ? 'En pause' : task.status === 'downloading' ? `Téléchargement · ${task.total ? Math.round((task.received / task.total) * 100) : 0} %` : 'Interrompu'}</span>
            </div>
          )}
          {!d && <p className="ps5-st-wait">{error ? `Fiche Steam indisponible : ${error}` : 'Chargement de la fiche…'}</p>}
        </div>

        {d && media.length > 0 && (
          <section className="ps5-st-section" ref={mediaRef}>
            <div className="ps5-cv-section-head">
              <h2>Vidéos et captures</h2>
              <span>{mediaCount(media.filter((m) => m.kind === 'video').length, media.filter((m) => m.kind === 'image').length)}</span>
            </div>
            <div className="ps5-st-media" ref={rowRef}>
              {media.map((m, k) => (
                <button
                  key={m.src}
                  type="button"
                  className={'ps5-st-thumb' + (zone === 'media' && k === mediaIndex ? ' focus' : '')}
                  onClick={() => {
                    setMediaIndex(k)
                    setViewer(k)
                  }}
                >
                  <img decoding="async" loading="lazy" src={m.kind === 'video' ? m.thumb : m.src} alt="" />
                  {m.kind === 'video' && (
                    <>
                      <span className="ps5-cv-play" aria-hidden="true">
                        <Icon name="play" size={26} />
                      </span>
                      <small>{m.name}</small>
                    </>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

        {d && (
          <section className="ps5-st-section ps5-cv-about ps5-st-about" ref={readRef}>
            <div className="ps5-st-text">
              <h2>À propos du jeu</h2>
              <Description full summary={d.summary} html={d.descriptionHtml} text={d.description ?? d.storyline} empty="Aucune présentation pour ce jeu." />
            </div>
            <aside className="ps5-cv-info">
              <dl>
                {info.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </aside>
          </section>
        )}

        {d?.requirements && (
          <section className="ps5-st-section ps5-st-config">
            <h2>Config requise</h2>
            <ConfigDetails req={d.requirements} installed={false} />
          </section>
        )}
      </div>

      {choosing != null && (
        <div className="ps5-st-choose" role="listbox" aria-label="Choisir le fichier à télécharger">
          <div className="ps5-cv-panel">
            <div className="ps5-cv-panel-head">
              <h2>Choisir le fichier</h2>
              <span>{name}</span>
            </div>
            {sources.map((s, k) => (
              <button key={s.id} type="button" role="option" aria-selected={k === choosing} className={'ps5-cv-row' + (k === choosing ? ' focus' : '')} onClick={() => start(s)}>
                <span>{s.name}</span>
                <small>{s.bytes ? size(s.bytes) : 'Taille inconnue'}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {viewer != null && (
        <div className="ps5-st-viewer">
          <PadMediaViewer items={media} start={viewer} keys={viewerKeys} legend={setViewerLegend} play={play} />
        </div>
      )}
    </section>
  )
}
