// Écrans complémentaires du mode manette : clavier virtuel, test de manette, statistiques,
// menu rapide, économiseur d'écran, batterie et bilan de fin de session.
import { LARGE_COVER_SIZES } from '@shared/thumbs'
import { useEffect, useRef, useState } from 'react'
import type { Game } from '@shared/types'
import { displayName, playtime } from '../lib/format'
import { glyph, type PadStyle } from '../lib/gamepad'
import { onDualSenseStatus } from '../lib/dualsense'
import { Cover } from './common'
import { useSettled, useVisual, visual } from '../lib/visual'

/* ---------------- Icône d'un bouton de manette ---------------- */

/** Symboles PlayStation dessinés (les caractères ✕ ○ □ △ n'ont pas la même taille selon la police). */
export function PsShape({ label }: { label: string }) {
  const shape =
    label === 'A' ? (
      <path d='M6 6l12 12M18 6L6 18' />
    ) : label === 'B' ? (
      <circle cx='12' cy='12' r='7' />
    ) : label === 'X' ? (
      <rect x='5.5' y='5.5' width='13' height='13' rx='1.5' />
    ) : (
      <path d='M12 4.8l7.6 13.2H4.4z' />
    )
  return (
    <svg className='ps-shape' viewBox='0 0 24 24' aria-hidden='true' fill='none' stroke='currentColor' strokeWidth='2.6' strokeLinecap='round' strokeLinejoin='round'>
      {shape}
    </svg>
  )
}

const FACE_LABELS = ['A', 'B', 'X', 'Y']
const PS_NAMES: Record<string, string> = { A: 'Croix', B: 'Rond', X: 'Carré', Y: 'Triangle' }

export function PadBtn({ k, label, style }: { k: string; label: string; style: PadStyle }) {
  if (style === 'ps' && FACE_LABELS.includes(label))
    return (
      <i className={'pad-btn ' + k} aria-label={PS_NAMES[label]}>
        <PsShape label={label} />
      </i>
    )
  return <i className={'pad-btn ' + k}>{glyph(label, style)}</i>
}

/* ---------------- Batterie ---------------- */

export interface Battery {
  pct?: number
  charging?: boolean
  wired?: boolean
}

/** Batterie de la manette : DualSense (HID, en USB) ou manette Xbox (XInput). */
export function usePadBattery(connected: boolean): Battery | null {
  const [ds, setDs] = useState<Battery | null>(null)
  const [xb, setXb] = useState<Battery | null>(null)
  useEffect(() => onDualSenseStatus((s) => setDs(s.link === 'usb' && s.battery != null ? { pct: s.battery, charging: s.charging } : null)), [])
  useEffect(() => {
    if (!connected) return setXb(null)
    let alive = true
    const poll = () =>
      void window.api.padBattery().then((b) => {
        if (!alive) return
        if (!b) setXb(null)
        else setXb(b.type === 1 ? { wired: true } : { pct: [5, 30, 65, 100][b.level] ?? 100 })
      }, () => undefined)
    poll()
    const t = setInterval(poll, 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [connected])
  return ds ?? xb
}

export function BatteryBadge({ b }: { b: Battery }) {
  if (b.wired) return <span className="bp-battery">⚡ Filaire</span>
  const pct = b.pct ?? 0
  return (
    <span className={'bp-battery' + (pct <= 15 && !b.charging ? ' low' : '')} title={`Manette : ${pct} %`}>
      <span className="bp-battery-icon">
        <span style={{ width: `${Math.max(6, pct)}%` }} />
      </span>
      {b.charging ? '⚡ ' : ''}
      {pct} %
    </span>
  )
}

/* ---------------- Clavier virtuel ---------------- */

export const KB_ROWS: string[][] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['a', 'z', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['q', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm'],
  ['w', 'x', 'c', 'v', 'b', 'n', 'é', 'è', "'", '-'],
  ['Espace', 'Effacer', 'Valider']
]

/** Déplacement dans le clavier (les colonnes de la dernière rangée sont plus larges). */
export function kbMove(r: number, c: number, dir: 'up' | 'down' | 'left' | 'right'): [number, number] {
  const last = KB_ROWS.length - 1
  const toWide = (col: number) => Math.min(2, Math.floor((col * 3) / 10))
  const fromWide = (col: number) => [1, 4, 8][col]
  if (dir === 'left' || dir === 'right') {
    const n = KB_ROWS[r].length
    return [r, (c + (dir === 'right' ? 1 : -1) + n) % n]
  }
  const nr = (r + (dir === 'down' ? 1 : -1) + KB_ROWS.length) % KB_ROWS.length
  if (nr === last) return [nr, toWide(c)]
  if (r === last) return [nr, fromWide(c)]
  return [nr, c]
}

export function VirtualKeyboard({ title, value, r, c, style }: { title: string; value: string; r: number; c: number; style: PadStyle }) {
  return (
    <div className="bp-kb-wrap">
      <div className="bp-kb fade-in">
        <span className="label-up">{title}</span>
        <div className="bp-kb-field">
          {value}
          <span className="bp-kb-caret" />
        </div>
        <div className="bp-kb-keys">
          {KB_ROWS.map((row, ri) => (
            <div key={ri} className={'bp-kb-row' + (ri === KB_ROWS.length - 1 ? ' wide' : '')}>
              {row.map((k, ci) => (
                <span key={k} className={'bp-kb-key' + (ri === r && ci === c ? ' focus' : '') + (k === 'Valider' ? ' ok' : '')}>
                  {k}
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="bp-kb-help">
          <span><PadBtn k="a" label="A" style={style} /> Écrire</span>
          <span><PadBtn k="x" label="X" style={style} /> Effacer</span>
          <span><PadBtn k="y" label="Y" style={style} /> Espace</span>
          <span><PadBtn k="start" label="☰" style={style} /> Valider</span>
          <span><PadBtn k="b" label="B" style={style} /> Annuler</span>
        </div>
      </div>
    </div>
  )
}

/* ---------------- Test de la manette ---------------- */

const FACE: [number, string, string][] = [
  [3, 'y', 'Y'],
  [2, 'x', 'X'],
  [1, 'b', 'B'],
  [0, 'a', 'A']
]

export function PadTest({ style, deadzone, onExit }: { style: PadStyle; deadzone: number; onExit: () => void }) {
  const [pad, setPad] = useState<{ id: string; buttons: number[]; axes: number[] } | null>(null)
  const [hold, setHold] = useState(0)
  const exit = useRef(onExit)
  exit.current = onExit
  useEffect(() => {
    let frame = 0
    let since = 0
    const loop = () => {
      const p = (navigator.getGamepads?.() ?? []).find(Boolean)
      if (p) {
        const buttons = p.buttons.map((b) => (b.pressed ? Math.max(1, b.value) : b.value))
        setPad({ id: p.id, buttons, axes: [...p.axes] })
        // Maintenir B une seconde pour quitter.
        if (buttons[1] > 0.5 && document.hasFocus()) {
          since ||= performance.now()
          const t = (performance.now() - since) / 1000
          setHold(t)
          if (t >= 1) return exit.current()
        } else {
          since = 0
          setHold(0)
        }
      } else setPad(null)
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault()
        exit.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])

  const on = (i: number) => (pad?.buttons[i] ?? 0) > 0.5
  const Btn = ({ i, k, label, round }: { i: number; k: string; label: string; round?: boolean }) => (
    <span className={'bp-test-btn ' + k + (on(i) ? ' on' : '') + (round ? ' round' : '')}>
      {style === 'ps' && FACE_LABELS.includes(label) ? <PsShape label={label} /> : glyph(label, style)}
    </span>
  )
  const Stick = ({ x, y, press }: { x: number; y: number; press: boolean }) => (
    <div className={'bp-test-stick' + (press ? ' on' : '')}>
      <span className="dz" style={{ width: `${deadzone * 100}%`, height: `${deadzone * 100}%` }} />
      <span className="dot" style={{ left: `${50 + x * 42}%`, top: `${50 + y * 42}%` }} />
      <small>
        {x.toFixed(2)} · {y.toFixed(2)}
      </small>
    </div>
  )
  const Trigger = ({ i, label }: { i: number; label: string }) => (
    <div className="bp-test-trigger">
      <span>{glyph(label, style)}</span>
      <div>
        <i style={{ width: `${(pad?.buttons[i] ?? 0) * 100}%` }} />
      </div>
    </div>
  )

  return (
    <section className="bp-test fade-in">
      <h1>Test de la manette</h1>
      <p className="muted">{pad ? pad.id : 'Aucune manette détectée : branche-la ou appuie sur un bouton.'}</p>
      {pad && (
        <div className="bp-test-pad">
          <div className="bp-test-top">
            <Trigger i={6} label="LT" />
            <Btn i={4} k="lr" label="LB" />
            <span className="grow" />
            <Btn i={5} k="lr" label="RB" />
            <Trigger i={7} label="RT" />
          </div>
          <div className="bp-test-body">
            <div className="bp-test-col">
              <Stick x={pad.axes[0] ?? 0} y={pad.axes[1] ?? 0} press={on(10)} />
              <div className="bp-test-dpad">
                <Btn i={12} k="lr" label="↑" />
                <Btn i={14} k="lr" label="←" />
                <Btn i={15} k="lr" label="→" />
                <Btn i={13} k="lr" label="↓" />
              </div>
            </div>
            <div className="bp-test-mid">
              <Btn i={8} k="lr" label="View" />
              <Btn i={16} k="lr" label={style === 'ps' ? 'PS' : 'Xbox'} />
              <Btn i={9} k="start" label="☰" />
              {pad.buttons.length > 17 && <Btn i={17} k="lr" label="Pavé tactile" />}
            </div>
            <div className="bp-test-col">
              <div className="bp-test-face">
                {FACE.map(([i, k, l]) => (
                  <Btn key={i} i={i} k={k} label={l} round />
                ))}
              </div>
              <Stick x={pad.axes[2] ?? 0} y={pad.axes[3] ?? 0} press={on(11)} />
            </div>
          </div>
        </div>
      )}
      <p className="bp-help">
        Le cercle gris de chaque stick est la zone morte ({Math.round(deadzone * 100)} %) : réglable dans les Options. Maintiens{' '}
        <PadBtn k="b" label="B" style={style} /> une seconde (ou Échap) pour quitter.
        {hold > 0 && <span className="bp-test-hold" style={{ width: `${hold * 100}%` }} />}
      </p>
    </section>
  )
}

/* ---------------- Statistiques ---------------- */

const DAY = 86_400_000
const dayStart = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Jeux les plus joués (sélectionnables dans l'onglet Statistiques). */
export const topGames = (games: Game[]) => games.filter((g) => g.playtimeSec > 0).sort((a, b) => b.playtimeSec - a.playtimeSec).slice(0, 8)

export function StatsView({ games, index, onDetails }: { games: Game[]; index: number; onDetails: (game: Game, index: number) => void }) {
  const topRef = useRef<HTMLDivElement>(null)
  // Défilement de la rangée seulement : scrollIntoView faisait aussi descendre toute la page, titre coupé sous la barre du haut.
  useEffect(() => {
    const row = topRef.current
    const el = row?.children[index] as HTMLElement | undefined
    if (!row || !el) return
    const r = row.getBoundingClientRect()
    const e = el.getBoundingClientRect()
    if (e.left < r.left) row.scrollLeft -= r.left - e.left
    else if (e.right > r.right) row.scrollLeft += e.right - r.right
  }, [index])
  const today = dayStart(Date.now())
  const sessions = games.flatMap((g) => g.sessions.map((s) => ({ ...s, game: g })))
  const total = games.reduce((n, g) => n + g.playtimeSec, 0)
  const days = Array.from({ length: 14 }, (_, i) => today - (13 - i) * DAY)
  const perDay = days.map((d) => sessions.filter((s) => s.start >= d && s.start < d + DAY).reduce((n, s) => n + (s.end - s.start) / 1000, 0))
  const week = perDay.slice(7).reduce((a, b) => a + b, 0)
  const lastWeek = perDay.slice(0, 7).reduce((a, b) => a + b, 0)
  const played = new Set(sessions.map((s) => dayStart(s.start)))
  let streak = 0
  for (let d = played.has(today) ? today : today - DAY; played.has(d); d -= DAY) streak++
  const longest = sessions.reduce((a, s) => (s.end - s.start > (a?.end ?? 0) - (a?.start ?? 0) ? s : a), sessions[0])
  const max = Math.max(1, ...perDay)
  const top = topGames(games)
  const settled = useSettled(index, 700)
  const focusCover = useVisual(top[index], 'cover', settled === index)
  const topMax = top[0]?.playtimeSec ?? 1
  const wd = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })

  return (
    <section className="bp-stats fade-in">
      <h1>Statistiques</h1>
      <div className="bp-stat-cards">
        <div>
          <span className="label-up">Temps de jeu total</span>
          <b>{playtime(total)}</b>
        </div>
        <div>
          <span className="label-up">7 derniers jours</span>
          <b>{playtime(Math.round(week))}</b>
          <small className={week >= lastWeek ? 'up' : 'down'}>{lastWeek ? `${week >= lastWeek ? '▲' : '▼'} ${playtime(Math.round(Math.abs(week - lastWeek)))} vs semaine d'avant` : ''}</small>
        </div>
        <div>
          <span className="label-up">Série en cours</span>
          <b>
            {streak} jour{streak > 1 ? 's' : ''}
          </b>
        </div>
        <div>
          <span className="label-up">Sessions</span>
          <b>{sessions.length}</b>
          {longest && <small>Record : {playtime(Math.round((longest.end - longest.start) / 1000))} sur {displayName(longest.game)}</small>}
        </div>
      </div>
      <div className="bp-stat-chart">
        {perDay.map((sec, i) => (
          <div key={days[i]} className={days[i] === today ? 'today' : ''}>
            <span className="bar" style={{ ['--p' as string]: sec / max }} title={playtime(Math.round(sec))} />
            <small>{wd.format(days[i]).replace('.', '')}</small>
          </div>
        ))}
      </div>
      <h2>Les plus joués</h2>
      {top.length ? (
        <div className="bp-stat-top" ref={topRef}>
          {top.map((g, i) => (
            <button key={g.id} className={'bp-stat-game' + (i === index ? ' focus' : '')} aria-label={`Statistiques de ${displayName(g)}`} onClick={() => onDetails(g, i)}>
              <Cover src={i === index ? focusCover : visual(g, 'cover')} title={displayName(g)} missing={g.missing} sizes={LARGE_COVER_SIZES} />
              <b>{displayName(g)}</b>
              <span className="bar">
                <i style={{ width: `${(g.playtimeSec / topMax) * 100}%` }} />
              </span>
              <small>{playtime(g.playtimeSec)}</small>
            </button>
          ))}
        </div>
      ) : (
        <p className="bp-help">Lance un jeu depuis AppJeux pour voir tes statistiques.</p>
      )}
    </section>
  )
}

/* ---------------- Menu rapide (bouton PS / Xbox, ☰ maintenu) ---------------- */

export interface MenuItem {
  key: string
  label: string
  value?: string
  danger?: boolean
  adjust?: (step: number) => void
  run: () => void
}

export function QuickMenu({
  items,
  index,
  title,
  running,
  clock,
  battery
}: {
  items: MenuItem[]
  index: number
  title?: string
  running?: { game: Game; hms: string }
  clock: string
  battery: Battery | null
}) {
  return (
    <div className="bp-menu-wrap">
      <div className="bp-menu fade-in" role="menu">
        <div className="bp-menu-head">
          <b>{clock}</b>
          {battery && <BatteryBadge b={battery} />}
        </div>
        {running && (
          <div className="bp-menu-game">
            <Cover src={visual(running.game, 'cover')} title={displayName(running.game)} />
            <div>
              <span className="label-up">En cours</span>
              <b>{displayName(running.game)}</b>
              <span className="mono">{running.hms}</span>
            </div>
          </div>
        )}
        {title && <span className="label-up">{title}</span>}
        {items.map((m, i) => (
          <div key={m.key} className={'bp-menu-item' + (i === index ? ' focus' : '') + (m.danger ? ' danger' : '')}>
            <span className="grow">{m.label}</span>
            {m.value != null && (
              <span className="bp-stepper small">
                {m.adjust && '‹'} <b>{m.value}</b> {m.adjust && '›'}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- Économiseur d'écran ---------------- */

/** Image plein écran d'un jeu : une capture (au format de l'écran) de préférence, sinon sa bannière ou sa jaquette. */
function saverImage(g: Game, n: number): string | undefined {
  const shots = g.fiche?.screenshots ?? []
  return shots.length ? shots[n % shots.length] : (g.fiche?.hero ?? g.fiche?.cover)
}

export function Screensaver({ games }: { games: Game[] }) {
  const list = games.filter((g) => g.fiche?.screenshots?.length || g.fiche?.hero || g.fiche?.cover)
  const [i, setI] = useState(() => Math.floor(Math.random() * Math.max(1, list.length)))
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), 9000)
    const c = setInterval(() => setNow(Date.now()), 10_000)
    return () => {
      clearInterval(t)
      clearInterval(c)
    }
  }, [])
  const g = list.length ? list[i % list.length] : undefined
  return (
    <div className="bp-saver">
      {g && (
        // L'image entière reste visible ; un fond flou de la même image comble les bords si son format diffère de l'écran.
        <div key={g.id + i} className="bp-saver-slide">
          <img decoding="async" className="bp-saver-fill" src={saverImage(g, i)} alt="" />
          <img decoding="async" className="bp-saver-img" src={saverImage(g, i)} alt="" />
        </div>
      )}
      <div className="bp-saver-shade" />
      <span className="bp-saver-clock">{new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
      {g && (
        <div key={g.id} className="bp-saver-name fade-in">
          {g.fiche?.logo ? <img decoding="async" src={g.fiche.logo} alt={displayName(g)} /> : <b>{displayName(g)}</b>}
          <small>{g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Jamais joué'}</small>
        </div>
      )}
    </div>
  )
}
