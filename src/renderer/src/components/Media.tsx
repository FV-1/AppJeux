import { createPortal } from 'react-dom'
// Médias des pages de jeu : bandes-annonces (flux HLS de Steam, YouTube pour IGDB), galerie
// plein écran des captures et vidéo muette en fond de bannière.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Trailer } from '@shared/types'
import { useApp } from '../lib/app'
import { useAppVisible } from '../lib/visibility'
import { Icon } from './Icon'
import { CARD_H, CARD_W, isCardFrame, trailerWindow } from '../lib/trailerCards'

/** hls.js est volumineux : chargé seulement à la première vidéo lue. */
let hlsModule: Promise<typeof import('hls.js').default> | null = null
const loadHls = () => (hlsModule ??= import('hls.js').then((m) => m.default))

/** Branche un flux HLS sur un élément vidéo (Chromium ne lit pas HLS nativement). */
export function useHls(video: React.RefObject<HTMLVideoElement | null>, src: string | undefined, opts: { lowQuality?: boolean } = {}) {
  useEffect(() => {
    const el = video.current
    if (!el || !src) return
    let alive = true
    let destroy = () => {}
    void loadHls().then((Hls) => {
      if (!alive) return
      if (!Hls.isSupported()) {
        el.src = src
        return
      }
      // Pas de worker : la politique de sécurité de la page n'autorise pas les workers « blob: ».
      const hls = new Hls({ enableWorker: false, capLevelToPlayerSize: true, startLevel: opts.lowQuality ? 0 : -1 })
      hls.loadSource(src)
      hls.attachMedia(el)
      destroy = () => hls.destroy()
    })
    return () => {
      alive = false
      destroy()
    }
  }, [video, src, opts.lowQuality])
}

export const clock = (s: number) => {
  if (!Number.isFinite(s)) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

/** Lecteur de bande-annonce au style de l'appli (les contrôles natifs de Chromium sont masqués). */
export function TrailerPlayer({ trailer, autoPlay = false }: { trailer: Trailer; autoPlay?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLVideoElement>(null)
  useHls(ref, trailer.hls)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(autoPlay)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  const [idle, setIdle] = useState(false)
  const idleTimer = useRef<number | null>(null)

  const v = () => ref.current
  const toggle = () => {
    const el = v()
    if (!el) return
    setStarted(true)
    if (el.paused) void el.play()
    else el.pause()
  }
  const seek = (t: number) => {
    const el = v()
    if (el && Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration, t))
  }
  const setVol = (x: number) => {
    const el = v()
    if (!el) return
    el.volume = x
    el.muted = x === 0
    setVolume(x)
    setMuted(x === 0)
  }
  const toggleMute = () => {
    const el = v()
    if (!el) return
    el.muted = !el.muted
    if (!el.muted && el.volume === 0) el.volume = 0.5
    setMuted(el.muted)
    setVolume(el.volume)
  }
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.current?.requestFullscreen()
  }

  // Les contrôles s'effacent après 2,5 s sans bouger la souris pendant la lecture.
  const wake = () => {
    setIdle(false)
    if (idleTimer.current) window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setIdle(true), 2500)
  }

  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', onFull)
    return () => {
      document.removeEventListener('fullscreenchange', onFull)
      if (idleTimer.current) window.clearTimeout(idleTimer.current)
    }
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    const el = v()
    if (!el) return
    if (e.key === ' ' || e.key === 'k') toggle()
    else if (e.key === 'ArrowRight') seek(el.currentTime + 5)
    else if (e.key === 'ArrowLeft') seek(el.currentTime - 5)
    else if (e.key === 'm') toggleMute()
    else if (e.key === 'f') toggleFull()
    else return
    e.preventDefault()
    e.stopPropagation()
    wake()
  }

  const pct = duration ? (time / duration) * 100 : 0
  const hideControls = playing && idle
  return (
    <div
      ref={box}
      className={'player' + (hideControls ? ' idle' : '') + (full ? ' full' : '')}
      tabIndex={0}
      onKeyDown={onKey}
      onMouseMove={wake}
      onMouseLeave={() => playing && setIdle(true)}
    >
      <video
        ref={ref}
        className="player-video"
        autoPlay={autoPlay}
        poster={trailer.thumb}
        onClick={toggle}
        onDoubleClick={toggleFull}
        onPlay={() => {
          setPlaying(true)
          setStarted(true)
          wake()
        }}
        onPause={() => {
          setPlaying(false)
          setIdle(false)
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onProgress={(e) => {
          const b = e.currentTarget.buffered
          if (b.length) setBuffered(b.end(b.length - 1))
        }}
        onEnded={() => setStarted(false)}
      />
      {!started && (
        <button className="player-big" aria-label="Lire la bande-annonce" onClick={toggle}>
          <Icon name="play" size={30} />
        </button>
      )}
      <div className="player-title">{trailer.name}</div>
      <div className="player-bar" onClick={(e) => e.stopPropagation()}>
        <div
          className="player-progress"
          role="slider"
          aria-label="Position dans la vidéo"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onPointerDown={(e) => {
            const bar = e.currentTarget
            const at = (x: number) => {
              const r = bar.getBoundingClientRect()
              seek(((x - r.left) / r.width) * duration)
            }
            at(e.clientX)
            bar.setPointerCapture(e.pointerId)
            const move = (ev: PointerEvent) => at(ev.clientX)
            bar.addEventListener('pointermove', move)
            bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', move), { once: true })
          }}
        >
          <span className="player-buffered" style={{ width: `${duration ? (buffered / duration) * 100 : 0}%` }} />
          <span className="player-played" style={{ width: `${pct}%` }} />
          <span className="player-knob" style={{ left: `${pct}%` }} />
        </div>
        <div className="player-controls">
          <button className="player-btn" aria-label={playing ? 'Pause' : 'Lecture'} onClick={toggle}>
            {playing ? (
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                <path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor" />
              </svg>
            ) : (
              <Icon name="play" size={17} />
            )}
          </button>
          <div className="player-volume">
            <button className="player-btn" aria-label={muted ? 'Activer le son' : 'Couper le son'} onClick={toggleMute}>
              <svg className="ic" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H3v6h3l5 4z" fill="currentColor" />
                {muted || volume === 0 ? (
                  <path d="M16 9l5 6M21 9l-5 6" />
                ) : (
                  <>
                    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                    {volume > 0.5 && <path d="M18.5 5.5a9 9 0 0 1 0 13" />}
                  </>
                )}
              </svg>
            </button>
            <input
              type="range"
              className="player-vol-range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => setVol(Number(e.target.value))}
              style={{ ['--v' as string]: `${(muted ? 0 : volume) * 100}%` }}
            />
          </div>
          <span className="player-time">
            {clock(time)} <span className="dim">/ {clock(duration)}</span>
          </span>
          <span className="grow" />
          <button className="player-btn" aria-label={full ? 'Quitter le plein écran' : 'Plein écran'} onClick={toggleFull}>
            <svg className="ic" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d={full ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}

/** Onglet Médias : lecteur de bandes-annonces, puis grille des captures avec galerie plein écran. */
export function MediaSection({ trailers, shots, loading }: { trailers: Trailer[]; shots: string[]; loading?: boolean }) {
  const { run } = useApp()
  const playable = trailers.filter((t) => t.hls)
  const youtube = trailers.filter((t) => t.youtube)
  const [current, setCurrent] = useState(0)
  const [youtubeId, setYoutubeId] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  const visible = useAppVisible()

  if (!trailers.length && !shots.length)
    return (
      <div className="empty">
        <strong>{loading ? 'Chargement des médias…' : 'Aucun média'}</strong>
      </div>
    )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
      {playable.length > 0 && (
        <section className="trailers">
          {!youtubeId && <TrailerPlayer key={playable[current].hls} trailer={playable[current]} autoPlay={current > 0} />}
          {playable.length > 1 && (
            <div className="trailer-list">
              {playable.map((t, i) => (
                <button key={t.hls} className={'trailer-thumb' + (i === current && !youtubeId ? ' on' : '')} onClick={() => { setYoutubeId(null); setCurrent(i) }}>
                  <img decoding="async" src={t.thumb} alt="" loading="lazy" />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      {youtube.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 className="card-title">Bandes-annonces</h3>
          {youtubeId && (
            <>
              <div className="player" style={{ minHeight: 200 }}>
                {visible &&
                <iframe className="player-video" title="Bande-annonce YouTube"
                  src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0&hl=fr`}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin" allowFullScreen style={{ border: 0 }} />}
              </div>
              <div className="row wrap">
                <button className="btn btn-sm" onClick={() => setYoutubeId(null)}>Fermer la vidéo</button>
                <button className="btn btn-sm" onClick={() => run(window.api.openExternal(`https://www.youtube.com/watch?v=${youtubeId}`))}>Ouvrir sur YouTube</button>
              </div>
            </>
          )}
          <div className="medias">
            {youtube.map((t) => (
              <button
                key={t.youtube}
                className="yt-thumb"
                title="Lire la bande-annonce"
                onClick={() => /^[A-Za-z0-9_-]{11}$/.test(t.youtube!) && setYoutubeId(t.youtube!)}
              >
                <img decoding="async" src={t.thumb} alt="" loading="lazy" />
                <span className="yt-play">
                  <Icon name="play" size={22} />
                </span>
                <span className="yt-name">{t.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {shots.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {trailers.length > 0 && <h3 className="card-title">Captures d'écran</h3>}
          <div className="medias">
            {shots.map((s, i) => (
              <img decoding="async" key={s} src={s} alt="" loading="lazy" onClick={() => setZoom(i)} />
            ))}
          </div>
        </section>
      )}
      {zoom != null && <Lightbox shots={shots} index={zoom} onIndex={setZoom} onClose={() => setZoom(null)} />}
    </div>
  )
}

/** Galerie plein écran : flèches, clavier (← → Échap) et miniatures. */
export function Lightbox({ shots, index, onIndex, onClose }: { shots: string[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const go = useCallback((d: number) => onIndex((index + d + shots.length) % shots.length), [index, shots.length, onIndex])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') onClose()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, onClose])

  return createPortal(
    <div className="gallery" role="dialog" aria-modal="true" aria-label="Captures d'écran" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gallery-top">
        <span className="gallery-count">
          {index + 1} / {shots.length}
        </span>
        <button className="gallery-close" aria-label="Fermer la galerie" title="Fermer (Échap)" onClick={onClose}>
          <Icon name="x" size={22} />
        </button>
      </div>
      <button className="gallery-nav prev" aria-label="Capture précédente" onClick={() => go(-1)}>
        <Icon name="back" size={26} />
      </button>
      <img decoding="async" key={shots[index]} className="gallery-img fade-in" src={shots[index]} alt="" />
      <button className="gallery-nav next" aria-label="Capture suivante" onClick={() => go(1)}>
        <Icon name="forward" size={26} />
      </button>
      <div className="gallery-strip">
        {shots.map((s, i) => (
          <button key={s} className={i === index ? 'on' : ''} onClick={() => onIndex(i)} aria-label={`Capture ${i + 1}`}>
            <img decoding="async" loading="lazy" src={s} alt="" />
          </button>
        ))}
      </div>
    </div>,
    document.body
  )
}

/** Préférence Windows « réduire les animations » (WCAG 2.3.3), suivie en direct. */
export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduce, setReduce] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setReduce(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduce
}

/** Pause demandée depuis une bannière : gardée pour les autres pages de la session. */
let heroPaused = false

/**
 * Masque la vidéo pendant les cartons (logos d'éditeur ou de studio, classification d'âge, écrans noirs) : la
 * bannière fixe reste visible à leur place. Une image analysée toutes les 250 ms, en 32×18 ; la vidéo revient
 * après deux images de jeu de suite. `onCard` reçoit le moment de chaque carton. Vrai : la vidéo peut s'afficher.
 */
function useSkipCards(ref: React.RefObject<HTMLVideoElement | null>, enabled: boolean, src?: string, onCard?: (time: number) => void): boolean {
  const [show, setShow] = useState(false)
  const cardCb = useRef(onCard)
  cardCb.current = onCard
  useEffect(() => {
    setShow(false)
    const el = ref.current
    if (!enabled || !el) return
    const canvas = document.createElement('canvas')
    canvas.width = CARD_W
    canvas.height = CARD_H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    let content = 0
    let blind = !ctx
    const id = window.setInterval(() => {
      if (el.paused || el.seeking || el.readyState < 2) return
      let card = false
      if (!blind) {
        try {
          ctx!.drawImage(el, 0, 0, CARD_W, CARD_H)
          card = isCardFrame(ctx!.getImageData(0, 0, CARD_W, CARD_H).data)
        } catch {
          // Image illisible (vidéo d'une autre origine) : plus d'analyse, la vidéo s'affiche normalement.
          blind = true
        }
      }
      if (card) {
        content = 0
        setShow(false)
        cardCb.current?.(el.currentTime)
      } else if (++content >= 2) setShow(true)
    }, 250)
    return () => window.clearInterval(id)
  }, [ref, enabled, src])
  return show
}

/**
 * Bande-annonce muette en boucle derrière la bannière, qui apparaît en fondu quand elle est prête. Seul le milieu
 * est joué, et les cartons de logos y sont masqués : la bannière montre le jeu, jamais l'éditeur.
 * `controls` : bouton pause / lecture sur la bannière (WCAG 2.2.2) ; le mode manette s'en passe (réglage dans Options).
 */
export function HeroVideo({ trailer, controls = true }: { trailer?: Trailer; controls?: boolean }) {
  const { state } = useApp()
  const ref = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [paused, setPaused] = useState(heroPaused)
  const reduceMotion = useReducedMotion()
  const enabled = state.settings.heroVideo && !!trailer?.hls && !state.running && !reduceMotion
  useHls(ref, enabled ? trailer?.hls : undefined, { lowQuality: true })
  useEffect(() => setReady(false), [trailer?.hls])
  const span = useRef(trailerWindow(NaN))
  // Carton dans le premier tiers du passage (logo du studio après celui de l'éditeur…) : les boucles suivantes
  // partent juste après lui, pour ne pas faire apparaître la vidéo une seconde avant de l'effacer.
  const clean = useSkipCards(ref, enabled, trailer?.hls, (t) => {
    const { start, end } = span.current
    if (t >= start && t < start + (end - start) / 3) span.current = { start: Math.min(end - 5, t + 0.5), end }
  })
  // Fenêtre masquée ou réduite : la vidéo est mise en pause au lieu d'être décodée pour rien.
  const visible = useAppVisible()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (visible && !paused) void el.play().catch(() => undefined)
    else el.pause()
  }, [visible, paused])
  if (!enabled) return null
  const toggle = () => {
    heroPaused = !paused
    setPaused(heroPaused)
  }
  return (
    <>
    <video
      ref={ref}
      className={'hero-video' + (ready && clean ? ' ready' : ready ? ' skip' : '')}
      muted
      autoPlay={!paused}
      loop
      playsInline
      // Les bandes-annonces s'ouvrent et se ferment sur des logos et des plans noirs : on n'en joue que le milieu.
      onLoadedMetadata={(e) => {
        span.current = trailerWindow(e.currentTarget.duration)
        if (span.current.start) e.currentTarget.currentTime = span.current.start
      }}
      onTimeUpdate={(e) => {
        if (e.currentTarget.currentTime >= span.current.end) e.currentTarget.currentTime = span.current.start
      }}
      onPlaying={() => setReady(true)}
      aria-hidden="true"
    />
    {controls && ready && (
      <button className="btn btn-ghost hero-video-toggle" aria-label={paused ? 'Reprendre la vidéo de fond' : 'Mettre en pause la vidéo de fond'} title={paused ? 'Reprendre la vidéo' : 'Mettre en pause la vidéo'} onClick={toggle}>
        <Icon name={paused ? 'play' : 'pause'} size={16} />
      </button>
    )}
    </>
  )
}
