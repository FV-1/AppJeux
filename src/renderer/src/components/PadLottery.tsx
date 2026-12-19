// Mode manette : la loterie en plein écran, façon console. Une roue de jaquettes verticales défile de gauche à droite et
// s'arrête sous la flèche ; le jeu tiré s'affiche ensuite sur sa propre image, avec Jouer, Voir la fiche et Relancer.
// BigPicture transmet toutes les touches (`command`) ; la loterie annonce sa légende (`onLegend`).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { normalizeGenres } from '@shared/genres'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { ago, displayName, playtime, sourceName } from '../lib/format'
import type { PadAction } from '../lib/gamepad'
import { lotteryPools } from '../lib/lottery'
import type { LegendItem } from '../lib/padLegend'
import { sfx } from '../lib/sfx'
import { heroOf, visual } from '../lib/visual'
import { buildReel, pickSample, preload, ready, SPIN_MS, WIN_INDEX, type LotteryEntry } from './Lottery'
import { useReducedMotion } from './Media'
import { Cover } from './common'
import { Icon } from './Icon'

export type PadLotteryCommand = { key: PadAction; n: number }
type Sound = (kind: 'move' | 'select' | 'back' | 'tab') => void

/** Jaquette au repos sous la flèche (la roue de départ montre trois jeux de chaque côté). */
const IDLE_CENTER = 3
/**
 * Géométrie de la roue, d'après la jaquette du centre (240 px de large dans la maquette) : décalage horizontal, taille
 * et opacité d'une jaquette à 0, 1, 2… places du centre. Entre deux places, les valeurs se suivent en ligne droite.
 */
const OFFSET = [0, 237, 429, 584, 709, 820, 900]
const SCALE = [1, 0.79, 0.625, 0.48, 0.38, 0.3, 0.25]
const OPACITY = [1, 0.85, 0.6, 0.35, 0, 0, 0]
/** Retour au centre exact après l'arrêt (la roue s'arrête un peu à côté, comme une vraie). */
const SETTLE_MS = 420

const lerp = (table: number[], d: number) => {
  const a = Math.min(Math.abs(d), table.length - 1.001)
  const i = Math.floor(a)
  return table[i] + (table[i + 1] - table[i]) * (a - i)
}
/** Démarrage franc puis long ralentissement. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4)
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

/** Jeux tirés pendant la session, du plus récent au plus ancien. */
const history: string[] = []
/** Son des tics et du tirage, retenu le temps de la session. */
let soundOn = true

const ACTIONS = ['Jouer', 'Voir la fiche', 'Relancer'] as const

export function PadLottery({
  games,
  command,
  onLegend,
  onPlay,
  onOpen,
  onClose,
  play
}: {
  /** Jeux de la Bibliothèque (les introuvables sont écartés des tirages). */
  games: Game[]
  command: PadLotteryCommand | null
  onLegend: (items: LegendItem[]) => void
  onPlay: (g: Game) => void
  onOpen: (g: Game) => void
  onClose: () => void
  play: Sound
}) {
  const { state } = useApp()
  const theme = state.settings.padSoundTheme
  const reduceMotion = useReducedMotion()
  const pools = useMemo(() => lotteryPools(games, games, 'Toute la bibliothèque').filter((p) => p.entries.length > 0), [games])
  const [poolKey, setPoolKey] = useState(pools[0]?.key)
  const pool = pools.find((p) => p.key === poolKey) ?? pools[0]
  const [phase, setPhase] = useState<'idle' | 'loading' | 'spinning' | 'done'>('idle')
  const [reel, setReel] = useState<LotteryEntry[]>([])
  const [winner, setWinner] = useState<LotteryEntry | null>(null)
  const [btn, setBtn] = useState(0)
  const [sound, setSound] = useState(soundOn)
  const wheel = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLDivElement | null)[]>([])
  /** Place de la roue sous la flèche (fractionnaire pendant le défilement). */
  const pos = useRef(IDLE_CENTER)
  const lastWinner = useRef<string | null>(null)
  const nextSample = useRef<LotteryEntry[] | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  /** Pose chaque jaquette d'après sa distance à la flèche. */
  const place = () => {
    const els = items.current
    const unit = (els.find(Boolean)?.offsetWidth || 240) / 240
    for (let i = 0; i < els.length; i++) {
      const el = els[i]
      if (!el) continue
      const d = i - pos.current
      const far = Math.abs(d) > OFFSET.length - 1.5
      el.style.visibility = far ? 'hidden' : ''
      if (far) continue
      el.style.transform = `translate(-50%, -50%) translateX(${Math.sign(d) * lerp(OFFSET, d) * unit}px) scale(${lerp(SCALE, d)})`
      el.style.opacity = String(lerp(OPACITY, d))
      el.style.zIndex = String(10 - Math.round(Math.abs(d)))
      el.classList.toggle('center', Math.abs(d) < 0.5)
    }
  }

  // Roue de départ, refaite seulement quand le tirage change de jeux.
  const poolIds = pool?.entries.map((e) => e.id).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const firstSample = useMemo(() => (pool ? pickSample(pool.entries) : []), [poolIds])
  useLayoutEffect(() => {
    nextSample.current = firstSample
    for (const e of firstSample) void preload(e.cover)
    setReel(firstSample.length ? buildReel(firstSample, firstSample[0]) : [])
    pos.current = IDLE_CENTER
    setPhase('idle')
    setWinner(null)
  }, [firstSample])
  useLayoutEffect(() => {
    items.current.length = reel.length
    place()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel, phase])
  useEffect(() => {
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  })

  const finish = (win: LotteryEntry) => {
    pos.current = WIN_INDEX
    place()
    const i = history.indexOf(win.id)
    if (i >= 0) history.splice(i, 1)
    history.unshift(win.id)
    history.length = Math.min(history.length, 4)
    setBtn(0)
    setPhase('done')
  }

  const spin = async () => {
    if (!pool || phase === 'spinning' || phase === 'loading') return
    // Pas deux fois de suite le même jeu quand il y a le choix.
    const choices = pool.entries.length > 1 ? pool.entries.filter((e) => e.id !== lastWinner.current) : pool.entries
    const win = choices[Math.floor(Math.random() * choices.length)]
    lastWinner.current = win.id
    const sample = (nextSample.current ?? pickSample(pool.entries)).filter((e) => e.id !== win.id)
    setPhase('loading')
    const [readyWin, ...readySample] = await ready([win, ...sample])
    if (!alive.current) return
    nextSample.current = pickSample(pool.entries)
    for (const e of nextSample.current) void preload(e.cover)
    setWinner(readyWin)
    setReel(buildReel(readySample.length ? readySample : [readyWin], readyWin))
    pos.current = IDLE_CENTER
    if (reduceMotion) finish(readyWin)
    else setPhase('spinning')
  }

  // Défilement image par image : la taille de chaque jaquette suit sa distance à la flèche, avec un tic à chaque passage.
  useEffect(() => {
    if (phase !== 'spinning' || !winner) return
    const stop = WIN_INDEX + (Math.random() - 0.5) * 0.5
    const t0 = performance.now()
    let frame = 0
    let last = Math.round(pos.current)
    const loop = (now: number) => {
      const t = now - t0
      if (t < SPIN_MS) pos.current = IDLE_CENTER + (stop - IDLE_CENTER) * easeOut(t / SPIN_MS)
      else pos.current = stop + (WIN_INDEX - stop) * easeInOut(Math.min(1, (t - SPIN_MS) / SETTLE_MS))
      place()
      const i = Math.round(pos.current)
      if (i !== last) {
        last = i
        if (soundOn && t < SPIN_MS) sfx('move', true, theme)
      }
      if (t < SPIN_MS + SETTLE_MS) frame = requestAnimationFrame(loop)
      else {
        if (soundOn) sfx('launch', true, theme)
        finish(winner)
      }
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, winner])

  const game = winner ? games.find((g) => g.id === winner.id) : undefined
  const changePool = (step: number) => {
    if (pools.length < 2) return
    const i = pools.findIndex((p) => p.key === pool?.key)
    setPoolKey(pools[(i + step + pools.length) % pools.length].key)
  }
  const toggleSound = () => {
    soundOn = !soundOn
    setSound(soundOn)
  }
  const act = (i: number) => {
    if (!game) return
    if (i === 0) onPlay(game)
    else if (i === 1) onOpen(game)
    else {
      setPhase('idle')
      void spin()
    }
  }

  // Touches de la manette.
  const lastCommand = useRef(0)
  useEffect(() => {
    if (!command || command.n === lastCommand.current) return
    lastCommand.current = command.n
    const k = command.key
    if (phase === 'loading' || phase === 'spinning') return
    if (phase === 'done') {
      if (k === 'left' || k === 'right') {
        const next = Math.max(0, Math.min(ACTIONS.length - 1, btn + (k === 'right' ? 1 : -1)))
        if (next !== btn) play('move')
        setBtn(next)
      } else if (k === 'a') {
        play('select')
        act(btn)
      } else if (k === 'x') {
        play('select')
        act(2)
      } else if (k === 'y') {
        play('select')
        act(1)
      } else if (k === 'b') {
        // Retour sur la roue, le jeu tiré toujours sous la flèche.
        play('back')
        setPhase('idle')
      }
      return
    }
    if (k === 'a') {
      play('select')
      void spin()
    } else if (k === 'lb' || k === 'rb' || k === 'left' || k === 'right') {
      if (pools.length > 1) play('tab')
      changePool(k === 'lb' || k === 'left' ? -1 : 1)
    } else if (k === 'x') {
      play('select')
      toggleSound()
    } else if (k === 'b') {
      play('back')
      onClose()
    }
  })

  const legend: LegendItem[] =
    phase === 'done'
      ? ([
          ['a', 'A', ACTIONS[btn]],
          // Raccourcis X et Y, sauf celui que A fait déjà.
          ...(btn !== 2 ? [['x', 'X', 'Relancer']] : []),
          ...(btn !== 1 ? [['y', 'Y', 'Voir la fiche']] : []),
          ['b', 'B', 'Retour']
        ] as LegendItem[])
      : phase === 'idle'
        ? [
            ['a', 'A', 'Tirer au sort'],
            ...(pools.length > 1 ? ([['lr', 'LB RB', 'Tirage']] as LegendItem[]) : []),
            ['x', 'X', sound ? 'Couper le son' : 'Activer le son'],
            ['b', 'B', 'Fermer']
          ]
        : []
  const legendKey = legend.map((l) => l[2]).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onLegend(legend), [legendKey])

  const recent = history
    .filter((id) => id !== winner?.id)
    .slice(0, 3)
    .map((id) => games.find((g) => g.id === id))
    .filter((g): g is Game => !!g)
  const facts: [string, string][] = game
    ? [
        game.playtimeSec ? [playtime(game.playtimeSec), 'de jeu au total'] : ['Jamais lancé', 'à découvrir'],
        ...(game.lastPlayedAt ? ([[ago(game.lastPlayedAt), 'dernière partie']] as [string, string][]) : []),
        [sourceName(game), game.folder && /^[a-z]:/i.test(game.folder) ? `installé sur ${game.folder.slice(0, 2).toUpperCase()}` : game.emulation ? 'émulé' : 'installé']
      ]
    : []

  return (
    <section className={'pad-lottery ' + phase} role="dialog" aria-label="Jeu au hasard">
      {phase === 'done' && game && winner ? (
        <div className="pl-result" key={winner.id}>
          {heroOf(game) && <img className="pl-hero" src={heroOf(game)} alt="" decoding="async" />}
          <div className="pl-head">
            <Icon name="dice" size={22} /> Jeu au hasard · {pool?.label} · {pool?.entries.length} jeu{(pool?.entries.length ?? 0) > 1 ? 'x' : ''}
          </div>
          <div className="pl-win">
            <Cover src={winner.cover} fallback={winner.fallback} title={winner.title} eager className="pl-win-cover" />
            <div className="pl-win-text">
              <span className="pl-kicker">Ce sera…</span>
              <h1>{displayName(game)}</h1>
              {normalizeGenres(game.fiche?.genres).length > 0 && <span className="pl-genres">{normalizeGenres(game.fiche?.genres).slice(0, 3).join(' · ')}</span>}
              <div className="pl-facts">
                {facts.map(([value, label]) => (
                  <div key={label}>
                    <b>{value}</b>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              <div className="pl-actions">
                {ACTIONS.map((label, i) => (
                  <button key={label} className={(i === 0 ? 'pl-play' : '') + (i === btn ? ' focus' : '')} onClick={() => act(i)}>
                    {i === 0 && <Icon name="play" size={16} />}
                    {i === 2 && <Icon name="refresh" size={18} />}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {recent.length > 0 && (
            <div className="pl-history">
              <span>Tirés juste avant</span>
              <div>
                {recent.map((g) => (
                  <Cover key={g.id} src={visual(g, 'cover')} title={displayName(g)} />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          <header className="pl-top">
            <Icon name="dice" size={34} />
            <div>
              <h1>Jeu au hasard</h1>
              <span>{pool ? `${pool.entries.length} jeu${pool.entries.length > 1 ? 'x' : ''} dans le tirage` : 'Aucun jeu à tirer'}</span>
            </div>
          </header>
          {pools.length > 1 && (
            <nav className="pl-pools" aria-label="Jeux du tirage">
              <span className="pl-bumper">LB</span>
              {pools.map((p) => (
                <button key={p.key} className={p.key === pool?.key ? 'on' : ''} aria-pressed={p.key === pool?.key} onClick={() => phase === 'idle' && setPoolKey(p.key)}>
                  {p.label} <small>{p.entries.length}</small>
                </button>
              ))}
              <span className="pl-bumper">RB</span>
            </nav>
          )}
          {pool ? (
            <>
              <div className="pl-wheel" ref={wheel}>
                <span className="pl-pointer" aria-hidden="true" />
                {reel.map((e, i) => (
                  <div key={i} ref={(el) => void (items.current[i] = el)} className="pl-item" aria-hidden="true">
                    <Cover src={e.cover} fallback={e.fallback} title={e.title} eager />
                  </div>
                ))}
              </div>
              <div className="pl-go">
                <button className="pl-spin" disabled={phase !== 'idle'} onClick={() => void spin()}>
                  {phase === 'idle' ? 'Tirer au sort' : phase === 'loading' ? 'Préparation des jaquettes…' : 'La roue tourne…'}
                </button>
              </div>
            </>
          ) : (
            <div className="pl-empty">Aucun jeu à tirer dans ta bibliothèque.</div>
          )}
        </>
      )}
    </section>
  )
}
