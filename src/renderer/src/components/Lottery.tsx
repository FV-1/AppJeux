// Mode aléatoire : une bobine de jaquettes qui défile, ralentit et s'arrête sur le jeu tiré au sort.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../lib/app'
import { sfx } from '../lib/sfx'
import { useReducedMotion } from './Media'
import { Cover } from './common'
import { Icon } from './Icon'

export interface LotteryEntry {
  id: string
  title: string
  cover?: string
  fallback?: string
  /** Ligne sous le nom du jeu tiré (temps de jeu, prix…). */
  meta?: string
}

/** Un ensemble de jeux parmi lesquels tirer (« Selon tes filtres », « Jamais joués »…). */
export interface LotteryPool {
  key: string
  label: string
  entries: LotteryEntry[]
}

const ITEM_W = 150
const GAP = 14
const STEP = ITEM_W + GAP
/** Jaquettes dans la bobine ; le gagnant est placé vers la fin pour un long défilement. */
const REEL_LENGTH = 56
export const WIN_INDEX = 50
export const SPIN_MS = 5600
const CONFETTI_COLORS = ['var(--accent)', 'var(--ok)', 'var(--warn)', 'var(--heart)', '#ffffff']

/**
 * Jaquettes différentes dans une bobine. Peu nombreuses (répétées au fil du défilement), elles sont toutes
 * chargées avant le départ : dans Découvrir, les jaquettes viennent de Steam et n'auraient pas le temps de
 * s'afficher pendant le défilement.
 */
const REEL_VARIETY = 12
/** Attente maximale des jaquettes avant de lancer la bobine (réseau lent). */
const PRELOAD_TIMEOUT = 3000

/** Son des tics et du tirage, retenu le temps de la session. */
let soundOn = true

/** Images déjà demandées, partagées entre les tirages : une jaquette n'est téléchargée et décodée qu'une fois. */
const preloaded = new Map<string, Promise<boolean>>()

export function preload(url?: string): Promise<boolean> {
  if (!url) return Promise.resolve(false)
  let p = preloaded.get(url)
  if (!p) {
    const img = new Image()
    img.src = url
    p = img.decode().then(
      () => true,
      () => false
    )
    preloaded.set(url, p)
  }
  return p
}

/** Quelques jeux au hasard pour garnir la bobine (tous si le tirage en compte peu). */
export function pickSample(entries: LotteryEntry[]): LotteryEntry[] {
  const pool = [...entries]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, REEL_VARIETY)
}

/**
 * Attend que les jaquettes soient prêtes (au plus PRELOAD_TIMEOUT). Une jaquette introuvable est remplacée par
 * son visuel de secours, pour ne pas changer d'image en plein défilement.
 */
export async function ready(entries: LotteryEntry[]): Promise<LotteryEntry[]> {
  const late = new Promise<'late'>((r) => setTimeout(() => r('late'), PRELOAD_TIMEOUT))
  return Promise.all(
    entries.map(async (e) => {
      const ok = await Promise.race([preload(e.cover), late])
      if (ok !== false || !e.fallback) return e
      return { ...e, cover: e.fallback, fallback: undefined }
    })
  )
}

/** Suite aléatoire de jaquettes, sans deux fois la même de suite quand c'est possible, avec le gagnant à WIN_INDEX. */
export function buildReel(entries: LotteryEntry[], winner: LotteryEntry): LotteryEntry[] {
  const reel: LotteryEntry[] = []
  for (let i = 0; i < REEL_LENGTH; i++) {
    if (i === WIN_INDEX) {
      reel.push(winner)
      continue
    }
    let e = entries[Math.floor(Math.random() * entries.length)]
    // Évite deux jaquettes identiques côte à côte, y compris autour du gagnant.
    for (let tries = 0; entries.length > 1 && tries < 6 && (e.id === reel[i - 1]?.id || (i === WIN_INDEX + 1 && e.id === winner.id) || (i === WIN_INDEX - 1 && e.id === winner.id)); tries++)
      e = entries[Math.floor(Math.random() * entries.length)]
    reel.push(e)
  }
  return reel
}

/** Particules de confettis : direction, distance, rotation et couleur tirées au hasard. */
function makeConfetti(n = 42): CSSProperties[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = Math.random() * Math.PI * 2
    const dist = 140 + Math.random() * 260
    return {
      ['--x' as string]: `${Math.cos(angle) * dist}px`,
      ['--y' as string]: `${Math.sin(angle) * dist * 0.6 - 60}px`,
      ['--r' as string]: `${Math.round(Math.random() * 720 - 360)}deg`,
      ['--d' as string]: `${Math.round(Math.random() * 120)}ms`,
      background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      width: i % 3 ? 8 : 6,
      height: i % 3 ? 14 : 6,
      borderRadius: i % 3 ? 2 : 99
    }
  })
}

/** Commande du mode manette : chaque nouvel envoi (n différent) est exécuté une fois. */
export type LotteryCommand = { key: 'spin' | 'primary' | 'prevPool' | 'nextPool' | 'close'; n: number }

/**
 * Fenêtre de la loterie. `actions` affiche les boutons proposés pour le jeu tiré (Jouer, Voir la fiche…).
 * Mode manette (`command`) : le mode manette envoie les commandes ; la loterie n'écoute plus le clavier, et
 * `onPrimary` reçoit le gagnant quand A est pressé après le tirage.
 */
export function Lottery({
  pools,
  onClose,
  actions,
  command,
  onPrimary
}: {
  pools: LotteryPool[]
  onClose: () => void
  actions: (winner: LotteryEntry) => ReactNode
  command?: LotteryCommand | null
  onPrimary?: (winner: LotteryEntry) => void
}) {
  const pad = command !== undefined
  const { state } = useApp()
  const usable = pools.filter((p) => p.entries.length > 0)
  const [poolKey, setPoolKey] = useState(usable[0]?.key)
  const pool = usable.find((p) => p.key === poolKey) ?? usable[0]
  const [phase, setPhase] = useState<'idle' | 'loading' | 'spinning' | 'done'>('idle')
  const [reel, setReel] = useState<LotteryEntry[]>([])
  const [winner, setWinner] = useState<LotteryEntry | null>(null)
  const [offset, setOffset] = useState(0)
  const [animate, setAnimate] = useState(false)
  const [sound, setSound] = useState(soundOn)
  const [confetti, setConfetti] = useState<CSSProperties[]>([])
  const reduceMotion = useReducedMotion()
  const windowRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const lastWinner = useRef<string | null>(null)
  /** Jeux de la prochaine bobine, choisis et préchargés à l'avance. */
  const nextSample = useRef<LotteryEntry[] | null>(null)
  // Fenêtre toujours ouverte à la fin de la préparation (remis à vrai à chaque montage : React peut monter deux fois).
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const theme = state.settings.padSoundTheme

  // Position de la bobine qui centre la jaquette n° i dans la fenêtre.
  const centerOf = (i: number) => {
    const w = windowRef.current?.clientWidth ?? 800
    return w / 2 - ITEM_W / 2 - i * STEP
  }

  // Bobine de départ (au repos), la troisième jaquette au centre. Ses jeux servent aussi au premier tirage et sont
  // préchargés dès l'ouverture. Refaite seulement quand le tirage change de jeux (pas à chaque mise à jour de la
  // page qui l'a ouverte).
  const poolIds = pool?.entries.map((e) => e.id).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const firstSample = useMemo(() => (pool ? pickSample(pool.entries) : []), [poolIds])
  const idleReel = useMemo(() => (firstSample.length ? buildReel(firstSample, firstSample[0]) : []), [firstSample])
  useEffect(() => {
    nextSample.current = firstSample
    for (const e of firstSample) void preload(e.cover)
  }, [firstSample])
  useLayoutEffect(() => {
    if (phase !== 'idle') return
    setReel(idleReel)
    setAnimate(false)
    setOffset(centerOf(3))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idleReel, phase])

  const spin = async () => {
    if (!pool || phase === 'spinning' || phase === 'loading') return
    // Pas deux fois de suite le même jeu quand il y a le choix.
    const choices = pool.entries.length > 1 ? pool.entries.filter((e) => e.id !== lastWinner.current) : pool.entries
    const win = choices[Math.floor(Math.random() * choices.length)]
    lastWinner.current = win.id
    setWinner(win)
    setConfetti([])
    // Bobine garnie des jeux préchargés ; seul le gagnant peut rester à télécharger.
    const sample = (nextSample.current ?? pickSample(pool.entries)).filter((e) => e.id !== win.id)
    setPhase('loading')
    const [readyWin, ...readySample] = await ready([win, ...sample])
    if (!alive.current) return
    const next = buildReel(readySample.length ? readySample : [readyWin], readyWin)
    // La bobine suivante se prépare pendant celle-ci.
    nextSample.current = pickSample(pool.entries)
    for (const e of nextSample.current) void preload(e.cover)
    if (reduceMotion) {
      setReel(next)
      setAnimate(false)
      setOffset(centerOf(WIN_INDEX))
      setPhase('done')
      return
    }
    setReel(next)
    setAnimate(false)
    setOffset(centerOf(3))
    setPhase('spinning')
    // Deux images plus tard (bobine posée au départ), le défilement part vers le gagnant, avec un léger décalage
    // pour qu'il ne s'arrête pas toujours pile au centre.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setAnimate(true)
        setOffset(centerOf(WIN_INDEX) + (Math.random() - 0.5) * ITEM_W * 0.5)
      })
    )
  }

  // Tic à chaque jaquette qui passe sous le repère.
  useEffect(() => {
    if (phase !== 'spinning') return
    let frame = 0
    let last = -1
    const loop = () => {
      const el = stripRef.current
      if (el) {
        const x = new DOMMatrix(getComputedStyle(el).transform).m41
        const w = windowRef.current?.clientWidth ?? 800
        const i = Math.round((w / 2 - ITEM_W / 2 - x) / STEP)
        if (i !== last) {
          if (last !== -1 && soundOn) sfx('move', true, theme)
          last = i
        }
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [phase, theme])

  const land = () => {
    if (phase !== 'spinning') return
    // Recentre doucement le gagnant après l'arrêt.
    setOffset(centerOf(WIN_INDEX))
    setPhase('done')
    setConfetti(makeConfetti())
    if (soundOn) sfx('launch', true, theme)
  }

  // Commandes du mode manette.
  const lastCommand = useRef(0)
  useEffect(() => {
    if (!command || command.n === lastCommand.current) return
    lastCommand.current = command.n
    const busy = phase === 'spinning' || phase === 'loading'
    if (command.key === 'close') {
      if (!busy) onClose()
    } else if (command.key === 'spin') void spin()
    else if (command.key === 'primary') {
      if (phase === 'done' && winner) onPrimary?.(winner)
      else void spin()
    } else if (!busy && usable.length > 1) {
      const i = usable.findIndex((x) => x.key === pool?.key)
      const next = usable[(i + (command.key === 'nextPool' ? 1 : -1) + usable.length) % usable.length]
      setPoolKey(next.key)
      setPhase('idle')
      setWinner(null)
      setConfetti([])
    }
  })

  useEffect(() => {
    if (pad) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      // Espace / Entrée relancent, sauf sur un bouton (qui a son propre comportement).
      if ((e.key === ' ' || e.key === 'Enter') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        void spin()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return createPortal(
    <div className={'overlay' + (pad ? ' lottery-pad' : '')} onMouseDown={(e) => e.target === e.currentTarget && phase !== 'spinning' && onClose()}>
      <div className={'modal lottery fade-in ' + phase} role="dialog" aria-modal="true" aria-label="Loterie">
        <div className="row between">
          <div className="row" style={{ gap: 12 }}>
            <span className="lottery-badge" aria-hidden="true">
              <Icon name="dice" size={20} />
            </span>
            <div>
              <h2>La loterie</h2>
              <span className="muted" style={{ fontSize: 13 }}>
                {pool ? `${pool.entries.length} jeu${pool.entries.length > 1 ? 'x' : ''} dans le tirage` : 'Aucun jeu à tirer'}
              </span>
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="btn btn-sm"
              aria-pressed={sound}
              aria-label={sound ? 'Couper le son' : 'Activer le son'}
              title={sound ? 'Couper le son' : 'Activer le son'}
              onClick={() => {
                soundOn = !sound
                setSound(soundOn)
              }}
            >
              <svg className="ic" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {sound ? <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /> : <path d="M23 9l-6 6M17 9l6 6" />}
              </svg>
            </button>
            <button className="btn btn-sm" aria-label="Fermer" disabled={phase === 'spinning'} onClick={onClose}>
              <Icon name="x" size={16} />
            </button>
          </div>
        </div>

        {usable.length > 1 && (
          <div className="row wrap" role="radiogroup" aria-label="Jeux du tirage" style={{ gap: 8 }}>
            {usable.map((p) => (
              <button
                key={p.key}
                role="radio"
                aria-checked={p.key === pool?.key}
                className={'chip' + (p.key === pool?.key ? ' on' : '')}
                disabled={phase === 'spinning' || phase === 'loading'}
                onClick={() => {
                  setPoolKey(p.key)
                  setPhase('idle')
                  setWinner(null)
                  setConfetti([])
                }}
              >
                {p.label} <span className="dim">{p.entries.length}</span>
              </button>
            ))}
          </div>
        )}

        {pool ? (
          <>
            <div className="lottery-window" ref={windowRef}>
              <div className="lottery-track">
                <div
                  ref={stripRef}
                  className="lottery-strip"
                  style={{ transform: `translateX(${offset}px)`, transition: animate ? (phase === 'spinning' ? `transform ${SPIN_MS}ms cubic-bezier(.08,.72,.14,1)` : 'transform .45s ease') : 'none' }}
                  onTransitionEnd={(e) => e.target === e.currentTarget && land()}
                >
                  {reel.map((e, i) => (
                    <div key={i} className={'lottery-item' + (phase === 'done' && i === WIN_INDEX ? ' won' : '')} aria-hidden={!(phase === 'done' && i === WIN_INDEX)}>
                      <Cover src={e.cover} fallback={e.fallback} title={e.title} eager />
                    </div>
                  ))}
                </div>
              </div>
              <span className="lottery-pointer top" aria-hidden="true" />
              <span className="lottery-pointer bottom" aria-hidden="true" />
              <span className="lottery-frame" aria-hidden="true" />
              {confetti.length > 0 && (
                <div className="lottery-confetti" aria-hidden="true">
                  {confetti.map((s, i) => (
                    <i key={i} style={s} />
                  ))}
                </div>
              )}
            </div>

            <div className="lottery-result" aria-live="polite">
              {phase === 'done' && winner ? (
                <>
                  <span className="label-up">Ce sera…</span>
                  <strong className="lottery-name">{winner.title}</strong>
                  {winner.meta && <span className="muted">{winner.meta}</span>}
                  <div className="row wrap" style={{ gap: 8, justifyContent: 'center', marginTop: 6 }}>
                    {actions(winner)}
                    <button className="btn" onClick={() => void spin()}>
                      <Icon name="refresh" size={16} /> Relancer
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="muted">{phase === 'spinning' ? 'La bobine tourne…' : phase === 'loading' ? 'Préparation des jaquettes…' : 'Laisse le hasard choisir ton prochain jeu.'}</span>
                  <button className="btn btn-primary lottery-go" disabled={phase === 'spinning' || phase === 'loading'} onClick={() => void spin()}>
                    <Icon name="dice" size={18} /> {phase === 'spinning' ? 'Tirage en cours…' : phase === 'loading' ? 'Préparation…' : 'Tirer au sort'}
                  </button>
                  <span className="dim" style={{ fontSize: 13 }}>
                    {pad ? 'A pour tirer · LB RB pour changer de tirage · B pour fermer' : 'Espace pour lancer · Échap pour fermer'}
                  </span>
                </>
              )}
            </div>
          </>
        ) : (
          <div className="empty">
            <strong>Aucun jeu à tirer</strong>
            <span>Change de filtre ou de recherche.</span>
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
