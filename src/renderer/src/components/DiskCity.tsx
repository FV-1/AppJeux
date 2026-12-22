// La ville du disque dur (Statistiques) : chaque jeu installé est un immeuble en 3D (CSS).
// « Démolir » lance la vraie désinstallation ; l'immeuble ne s'écroule qu'une fois le jeu parti de la bibliothèque.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { cityLayout, cityLine, FOOT, FULL_VIEW, MAX_ZOOM, panView, PLOT, zoomView } from '../lib/city'
import { ago, displayName, playtime, size } from '../lib/format'
import { visual } from '../lib/visual'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { confirmAction } from './Dialog'
import { Icon } from './Icon'
import { useReducedMotion } from './Media'

const TILT = 58
const COLLAPSE_MS = 1300

const windowColor = (light: number) => (light ? `rgb(255 190 105 / ${(0.35 + light * 0.65).toFixed(2)})` : '#262d3b')

export function DiskCity() {
  const { state, go, run, toast } = useApp()
  const reduce = useReducedMotion()
  const installed = useMemo(() => state.games.filter((g) => !g.missing && (g.sizeBytes ?? 0) > 0), [state.games])
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // Jeux qui viennent de quitter la bibliothèque : leur immeuble s'écroule avant de disparaître.
  const [ghosts, setGhosts] = useState<Game[]>([])
  const [shake, setShake] = useState(false)
  const previous = useRef(installed)
  useEffect(() => {
    const gone = previous.current.filter((p) => !installed.some((g) => g.id === p.id))
    previous.current = installed
    if (!gone.length) return
    setGhosts((list) => [...list, ...gone])
    if (!reduce) setShake(true)
    timers.current.push(
      window.setTimeout(() => {
        setGhosts((list) => list.filter((x) => !gone.includes(x)))
        setShake(false)
      }, COLLAPSE_MS)
    )
  }, [installed, reduce])
  const ghostIds = new Set(ghosts.map((g) => g.id))

  const { buildings, cols, rows } = useMemo(() => cityLayout([...installed, ...ghosts.filter((g) => !installed.some((i) => i.id === g.id))]), [installed, ghosts])

  // La ville sort de terre la première fois qu'elle apparaît à l'écran.
  const stage = useRef<HTMLDivElement>(null)
  const [built, setBuilt] = useState(false)
  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const done = () => timers.current.push(window.setTimeout(() => setIntro(false), 2600))
    if (reduce || typeof IntersectionObserver === 'undefined') {
      setBuilt(true)
      setIntro(false)
      return
    }
    const el = stage.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        requestAnimationFrame(() => setBuilt(true))
        done()
      },
      { threshold: 0.3 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [reduce])

  const [sel, setSel] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [rot, setRot] = useState(-40)
  const [orbit, setOrbit] = useState({ x: 0, y: 0 })
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Zoom : molette (vers le curseur), boutons ou double-clic ; glisser déplace la vue une fois zoomée.
  const [view, setView] = useState(FULL_VIEW)
  const viewRef = useRef(view)
  viewRef.current = view
  const [grabbing, setGrabbing] = useState(false)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    const r = stage.current?.getBoundingClientRect()
    if (!r) return
    setView((v) => zoomView(v, factor, clientX === undefined ? r.width / 2 : clientX - r.left, clientY === undefined ? r.height / 2 : clientY - r.top, r.width, r.height))
  }
  const hasCity = buildings.length > 0
  useEffect(() => {
    const el = stage.current
    if (!el) return
    let scrolledAt = 0
    const onScroll = () => void (scrolledAt = Date.now())
    const onWheel = (e: WheelEvent) => {
      const zoomed = viewRef.current.z > 1
      // Ville entière : la page défile quand on dézoome, ou quand on passait déjà sur la ville en défilant.
      if (!zoomed && (e.deltaY >= 0 || (!e.ctrlKey && Date.now() - scrolledAt < 350))) return
      e.preventDefault()
      zoomAt(Math.exp(-e.deltaY * 0.0018), e.clientX, e.clientY)
    }
    // Fenêtre redimensionnée : la vue reste dans le cadre.
    const onResize = () => setView((v) => panView(v, 0, 0, el.clientWidth, el.clientHeight))
    const main = document.querySelector('.main')
    main?.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', onResize)
    return () => {
      main?.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', onResize)
    }
  }, [hasCity])

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d && e.buttons & 1) {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (!d.moved && Math.hypot(dx, dy) < 5) return
      if (!d.moved) {
        d.moved = true
        setGrabbing(true)
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      d.x = e.clientX
      d.y = e.clientY
      const el = e.currentTarget
      setView((v) => panView(v, dx, dy, el.clientWidth, el.clientHeight))
      return
    }
    // Zoomée, la ville ne pivote plus avec la souris : l'immeuble visé resterait insaisissable.
    if (reduce || view.z > 1) return
    const r = e.currentTarget.getBoundingClientRect()
    const next = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 }
    if (!raf.current) raf.current = requestAnimationFrame(() => ((raf.current = 0), setOrbit(next)))
  }

  if (!buildings.length) return null
  const standing = buildings.filter((b) => !ghostIds.has(b.game.id))
  const tallest = standing[0]
  const current = standing.find((b) => b.game.id === sel) ?? tallest
  const tilt = TILT + orbit.y * 5
  const turn = rot + orbit.x * 10
  const scale = Math.min(1, 620 / (Math.max(cols, rows) * PLOT))
  const facing = `rotateZ(${(-turn).toFixed(2)}deg) rotateX(${(-tilt).toFixed(2)}deg)`
  const step = Math.min(0.09, 1.6 / buildings.length)
  const total = standing.reduce((n, b) => n + (b.game.sizeBytes ?? 0), 0)

  const demolish = async (g: Game) => {
    if (!(await confirmAction({ ...uninstallPrompt(g), title: 'Démolir', confirm: 'Désinstaller', tone: 'danger' }))) return
    const r = await run(uninstallGame(g))
    if (r) toast(r.text, r.error)
  }

  return (
    <section className="card city" aria-label="La ville de ton disque dur">
      <div className="st-head city-head">
        <div>
          <h2 className="card-title">La ville de ton disque dur</h2>
          <span className="st-sub">Un immeuble par jeu installé, 1 étage pour 2 Go. Les fenêtres s'allument quand tu y joues. Molette pour zoomer, glisser pour te déplacer.</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {view.z > 1 && (
            <button className="btn btn-sm" onClick={() => setView(FULL_VIEW)}>
              Ville entière
            </button>
          )}
          <button className="btn btn-sm btn-icon" aria-label="Dézoomer" title="Dézoomer" disabled={view.z <= 1} onClick={() => zoomAt(1 / 1.6)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
          <button className="btn btn-sm btn-icon" aria-label="Zoomer" title="Zoomer (ou molette sur la ville)" disabled={view.z >= MAX_ZOOM} onClick={() => zoomAt(1.6)}>
            <Icon name="plus" size={16} />
          </button>
          <button className="btn btn-sm btn-icon" aria-label="Tourner la ville vers la gauche" onClick={() => setRot((r) => r - 90)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
            </svg>
          </button>
          <button className="btn btn-sm btn-icon" aria-label="Tourner la ville vers la droite" onClick={() => setRot((r) => r + 90)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" />
            </svg>
          </button>
        </div>
      </div>
      <div className="city-body">
        <div
          ref={stage}
          className={'city-stage' + (shake ? ' shake' : '') + (view.z > 1 ? ' zoomed' : '') + (grabbing ? ' grabbing' : '')}
          onPointerMove={move}
          onPointerLeave={() => view.z === 1 && setOrbit({ x: 0, y: 0 })}
          onPointerDown={(e) => {
            drag.current = e.button === 0 && view.z > 1 ? { x: e.clientX, y: e.clientY, moved: false } : null
          }}
          onPointerUp={() => setGrabbing(false)}
          onPointerCancel={() => {
            drag.current = null
            setGrabbing(false)
          }}
          onClickCapture={(e) => {
            // Fin d'un déplacement : ce n'est pas un clic sur un immeuble.
            if (drag.current?.moved) e.stopPropagation()
            drag.current = null
          }}
          onDoubleClick={(e) => zoomAt(2, e.clientX, e.clientY)}
        >
          <div className="city-view" style={{ transform: `translate(${view.x.toFixed(1)}px, ${view.y.toFixed(1)}px) scale(${view.z.toFixed(3)})` }}>
          <div className="city-cam" style={{ transform: `rotateX(${tilt.toFixed(2)}deg) rotateZ(${turn.toFixed(2)}deg) scale3d(${scale}, ${scale}, ${scale})` }}>
            <i className="city-ground" style={{ width: cols * PLOT + 40, height: rows * PLOT + 40 }} />
            {buildings.map((b, i) => {
              const id = b.game.id
              const ghost = ghostIds.has(id)
              const h = built && !ghost ? b.height : 0
              const on = id === current?.game.id
              const cover = visual(b.game, 'cover')
              const cls = 'city-bld' + (on ? ' on' : '') + (!on && id !== hover ? ' dim' : '') + (ghost ? ' gone' : '') + (b.light ? ' lit' : '')
              const style = { left: b.x - FOOT / 2, top: b.y - FOOT / 2, '--h': `${h}px`, '--win': windowColor(b.light), '--delay': `${intro ? (i * step).toFixed(2) : 0}s` } as CSSProperties
              return (
                <button
                  key={id}
                  type="button"
                  className={cls}
                  style={style}
                  aria-label={`${displayName(b.game)}, ${size(b.game.sizeBytes)}`}
                  aria-pressed={on}
                  disabled={ghost}
                  onClick={() => setSel(id)}
                  onPointerEnter={() => setHover(id)}
                  onPointerLeave={() => setHover((x) => (x === id ? null : x))}
                >
                  <i className="city-block" />
                  <i className="city-wall s" />
                  <i className="city-wall n" />
                  <i className="city-wall e" />
                  <i className="city-wall w" />
                  <i className="city-roof">{cover && <img src={cover} alt="" draggable={false} />}</i>
                  {b === tallest && <i className="city-beacon" />}
                  {ghost && (
                    <i className="city-dust" style={{ transform: `translateZ(8px) ${facing}` }}>
                      <i />
                    </i>
                  )}
                  {(on || id === hover) && !ghost && (
                    <span className="city-label" style={{ transform: `translateZ(${h + 18}px) ${facing} scale(${(1 / scale / view.z).toFixed(3)}) translate(-50%, -100%)` }}>
                      {displayName(b.game)}
                      <small>{size(b.game.sizeBytes)}</small>
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          </div>
          <div className="city-hud">
            <div>
              <span>Construit</span>
              <b>{size(total)}</b>
            </div>
            <div>
              <span>Immeubles habités</span>
              <b>
                {standing.filter((b) => b.light).length} sur {standing.length}
              </b>
            </div>
          </div>
        </div>

        {current && (
          <aside className="city-panel" aria-label={`Immeuble ${displayName(current.game)}`}>
            <div className="city-panel-head">
              {visual(current.game, 'cover') && <img src={visual(current.game, 'cover')} alt="" />}
              <div>
                <b>{displayName(current.game)}</b>
                <span>{size(current.game.sizeBytes)}</span>
              </div>
            </div>
            <dl className="city-facts">
              <div>
                <dt>Étages</dt>
                <dd>
                  {current.floors} étage{current.floors > 1 ? 's' : ''}
                </dd>
              </div>
              <div>
                <dt>Temps de jeu</dt>
                <dd>{playtime(current.game.playtimeSec)}</dd>
              </div>
              <div>
                <dt>Dernière visite</dt>
                <dd>{ago(current.game.lastPlayedAt)}</dd>
              </div>
            </dl>
            <p>{cityLine(current, current === tallest)}</p>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn btn-sm" onClick={() => go({ page: 'game', id: current.game.id })}>
                Voir la fiche
              </button>
              <button className="btn btn-sm btn-danger" onClick={() => void demolish(current.game)}>
                <Icon name="trash" size={15} /> Démolir
              </button>
            </div>
          </aside>
        )}
      </div>
    </section>
  )
}
