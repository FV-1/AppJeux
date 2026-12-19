// Mode manette, thème PS5 : visionneuse plein écran des vidéos (bandes-annonces, gameplay) et des captures d'un jeu.
// Sert à l'écran Captures d'un jeu de la Bibliothèque et à la fiche d'un jeu de Découvrir. Les touches arrivent par
// `keys` (le parent garde Retour) ; la légende est annoncée par `legend`.
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import type { Trailer } from '@shared/types'
import type { PadAction } from '../lib/gamepad'
import type { LegendItem } from '../lib/padLegend'
import { useAppVisible } from '../lib/visibility'
import { Icon } from './Icon'
import { clock, useHls } from './Media'

export type PadMedia = { kind: 'video'; src: string; thumb: string; name: string } | { kind: 'image'; src: string }

/** Les vidéos d'abord (bande-annonce, gameplay), comme sur la boutique de la console, puis les captures. */
export function padMedia(trailers: Trailer[] | undefined, shots: string[]): PadMedia[] {
  return [
    ...(trailers ?? []).flatMap((t) => (t.hls ? [{ kind: 'video' as const, src: t.hls, thumb: t.thumb, name: t.name }] : [])),
    ...shots.map((src) => ({ kind: 'image' as const, src }))
  ]
}

/** « 2 vidéos · 8 images » */
export function mediaCount(videos: number, images: number): string {
  return [videos ? `${videos} vidéo${videos > 1 ? 's' : ''}` : '', images ? `${images} image${images > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')
}

/** Temps pendant lequel la bande de vignettes reste affichée après un changement de média. */
export const STRIP_MS = 2500
/** Saut dans la vidéo avec LT / RT, en secondes. */
const SEEK = 10

type Sound = (kind: 'move' | 'select' | 'back' | 'tab') => void

/** Fait défiler une rangée (et elle seule : jamais la page autour) pour montrer `child`, au centre si possible. */
export function centerInRow(row: HTMLElement | null, child: Element | undefined, smooth = true): void {
  if (!row || !(child instanceof HTMLElement)) return
  const left = child.offsetLeft - (row.clientWidth - child.offsetWidth) / 2
  row.scrollTo?.({ left: Math.max(0, left), behavior: smooth ? 'smooth' : 'auto' })
}

export function PadMediaViewer({
  items,
  start = 0,
  keys,
  legend,
  play
}: {
  items: PadMedia[]
  start?: number
  keys: MutableRefObject<(k: PadAction) => void>
  legend: (items: LegendItem[]) => void
  play: Sound
}) {
  const [index, setIndex] = useState(start)
  const i = Math.min(index, Math.max(0, items.length - 1))
  const item = items[i]
  const [paused, setPaused] = useState(false)
  const [seek, setSeek] = useState<{ by: number; n: number } | null>(null)
  const [strip, setStrip] = useState(true)
  useEffect(() => {
    setPaused(false)
    setStrip(true)
    const t = setTimeout(() => setStrip(false), STRIP_MS)
    return () => clearTimeout(t)
  }, [i])
  const video = item?.kind === 'video'
  keys.current = (k) => {
    if ((k === 'left' || k === 'right') && items.length > 1) {
      play('move')
      setIndex((x) => (Math.min(x, items.length - 1) + (k === 'right' ? 1 : -1) + items.length) % items.length)
    } else if (k === 'a' && video) {
      play('select')
      setPaused((p) => !p)
    } else if ((k === 'lt' || k === 'rt') && video) {
      play('move')
      setSeek((s) => ({ by: k === 'rt' ? SEEK : -SEEK, n: (s?.n ?? 0) + 1 }))
    }
  }
  useEffect(
    () =>
      legend([
        ...(video ? ([['a', 'A', paused ? 'Lecture' : 'Pause'], ['lr', 'LT RT', `± ${SEEK} s`]] as LegendItem[]) : []),
        ...(items.length > 1 ? ([['lr', '← →', video ? 'Média' : 'Image']] as LegendItem[]) : [])
      ]),
    [video, paused, items.length, legend]
  )
  const stripRef = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    centerInRow(stripRef.current, stripRef.current?.children[i], !first.current)
    first.current = false
  }, [i])
  if (!item) return null
  // Commandes et vignettes visibles un moment après chaque changement, et tant que la vidéo est en pause.
  const chrome = strip || (video && paused)
  return (
    <div className={'ps5-cv-shots' + (chrome ? '' : ' calm')}>
      {item.kind === 'video' ? (
        <PadVideo key={item.src} item={item} paused={paused} seek={seek} onEnd={() => setPaused(true)} />
      ) : (
        <img decoding="async" key={item.src} className="ps5-cv-shot" src={item.src} alt={`Image ${i + 1} sur ${items.length}`} />
      )}
      <span className="ps5-cv-count">
        {video && <small>{item.name}</small>}
        {i + 1} / {items.length}
      </span>
      <div className={'ps5-cv-strip' + (chrome ? '' : ' hide')} ref={stripRef}>
        {items.map((x, k) => (
          <button key={x.src} type="button" className={(k === i ? 'on' : '') + (x.kind === 'video' ? ' video' : '')} aria-label={x.kind === 'video' ? `Vidéo : ${x.name}` : `Image ${k + 1}`} onClick={() => setIndex(k)}>
            <img decoding="async" loading="lazy" src={x.kind === 'video' ? x.thumb : x.src} alt="" />
            {x.kind === 'video' && (
              <span className="ps5-cv-play" aria-hidden="true">
                <Icon name="play" size={20} />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Vidéo Steam (HLS) avec le son, sa barre de lecture en bas. Mise en pause quand la fenêtre est cachée. */
function PadVideo({ item, paused, seek, onEnd }: { item: Extract<PadMedia, { kind: 'video' }>; paused: boolean; seek: { by: number; n: number } | null; onEnd: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  useHls(ref, item.src)
  const visible = useAppVisible()
  const [time, setTime] = useState({ cur: 0, dur: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (paused || !visible) el.pause()
    else {
      if (el.ended) el.currentTime = 0
      void Promise.resolve()
        .then(() => el.play())
        .catch(() => undefined)
    }
  }, [paused, visible])
  const lastSeek = useRef(seek?.n ?? 0)
  useEffect(() => {
    const el = ref.current
    if (!seek || seek.n === lastSeek.current || !el) return
    lastSeek.current = seek.n
    if (Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration - 0.5, el.currentTime + seek.by))
  }, [seek])
  const pct = time.dur ? Math.min(100, (time.cur / time.dur) * 100) : 0
  return (
    <>
      <video
        ref={ref}
        className="ps5-cv-shot ps5-cv-video"
        poster={item.thumb}
        playsInline
        autoPlay={!paused}
        onLoadedMetadata={(e) => setTime({ cur: e.currentTarget.currentTime, dur: e.currentTarget.duration })}
        onTimeUpdate={(e) => setTime({ cur: e.currentTarget.currentTime, dur: e.currentTarget.duration })}
        onEnded={onEnd}
      />
      <div className="ps5-cv-player">
        <Icon name={paused ? 'play' : 'pause'} size={24} />
        <span>{clock(time.cur)}</span>
        <span className="ps5-cv-progress">
          <i style={{ width: `${pct}%` }} />
        </span>
        <span>{time.dur ? clock(time.dur) : '–:––'}</span>
      </div>
    </>
  )
}
