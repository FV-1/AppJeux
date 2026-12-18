import { useMemo, useState, type CSSProperties } from 'react'
import type { Session } from '@shared/types'
import { playtime } from '../lib/format'

const WEEKS = 12
/** En dessous, le graphique serait presque vide : il n'est pas affiché. */
const MIN_WEEKS = 3
const WEEK_MS = 7 * 24 * 3600 * 1000
const shortDate = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

function mondayOf(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/**
 * Semaines du graphique : de la semaine de la première partie (12 semaines au plus) à celle d'aujourd'hui.
 * Écarts arrondis : une semaine qui passe à l'heure d'été ne fait que 167 h.
 */
export function chartWeeks(sessions: Session[], now = Date.now()) {
  const thisWeek = mondayOf(now)
  const firstPlay = Math.min(...sessions.map((s) => s.start))
  const span = Number.isFinite(firstPlay) ? Math.round((thisWeek - mondayOf(firstPlay)) / WEEK_MS) + 1 : 0
  const n = Math.max(1, Math.min(WEEKS, span))
  const list = Array.from({ length: n }, (_, i) => {
    const d = new Date(thisWeek)
    d.setDate(d.getDate() - (n - 1 - i) * 7)
    return { start: d.getTime(), sec: 0, count: 0 }
  })
  for (const s of sessions) {
    const i = n - 1 - Math.round((thisWeek - mondayOf(s.start)) / WEEK_MS)
    if (i < 0 || i >= n) continue
    list[i].sec += Math.max(0, (s.end - s.start) / 1000)
    list[i].count++
  }
  return list
}

/**
 * Temps de jeu par semaine, depuis la première partie et sur 12 semaines au plus (une seule série : pas de légende).
 * Rien sous 3 semaines de données, ni sans partie sur la période.
 */
export function PlaytimeChart({ sessions }: { sessions: Session[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const weeks = useMemo(() => chartWeeks(sessions), [sessions])
  const n = weeks.length

  const max = Math.max(...weeks.map((w) => w.sec))
  const total = weeks.reduce((a, w) => a + w.sec, 0)
  // Échelle ronde en heures pour la ligne de repère.
  const maxH = max / 3600
  const scale = maxH <= 1 ? 1 : maxH <= 2 ? 2 : maxH <= 5 ? 5 : Math.ceil(maxH / 5) * 5
  const hw = hover != null ? weeks[hover] : null
  if (n < MIN_WEEKS || !total) return null

  return (
    <section className="card playtime-chart" aria-labelledby="pt-title" style={{ '--n': n } as CSSProperties}>
      <div className="row between wrap">
        <h3 id="pt-title" className="card-title">
          Temps de jeu par semaine
        </h3>
        <span className="muted" style={{ fontSize: 13 }}>
          {n === WEEKS ? `${playtime(total)} sur les 12 dernières semaines` : `${playtime(total)} en ${n} semaines, depuis ta première partie`}
        </span>
      </div>
      <div className="pt-plot" onMouseLeave={() => setHover(null)}>
        <div className="pt-grid" aria-hidden="true">
          <span>{scale} h</span>
          <span>{scale / 2} h</span>
          <span>0</span>
        </div>
        <div className="pt-bars" aria-hidden="true">
          {weeks.map((w, i) => (
            <div key={w.start} className={'pt-col' + (hover === i ? ' on' : '')} onMouseEnter={() => setHover(i)}>
              {w.sec > 0 && <div className="pt-bar" style={{ height: `${Math.max(3, (w.sec / 3600 / scale) * 100)}%` }} />}
            </div>
          ))}
        </div>
        {hw && hover != null && (
          <div className="pt-tip" style={{ left: `calc(34px + (100% - 34px) * ${(hover + 0.5) / n})` }} role="status">
            <b>Semaine du {shortDate(new Date(hw.start))}</b>
            <span>{hw.sec ? playtime(hw.sec) : 'Pas joué'}</span>
            {hw.count > 0 && (
              <span className="muted">
                {hw.count} session{hw.count > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="pt-axis" aria-hidden="true">
        {weeks.map((w, i) => (
          <span key={w.start}>{i === n - 1 ? 'Cette sem.' : i % (n > 8 ? 3 : n > 5 ? 2 : 1) === 0 && i < n - 2 ? shortDate(new Date(w.start)) : ''}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Temps de jeu par semaine</caption>
        <thead>
          <tr>
            <th scope="col">Semaine du</th>
            <th scope="col">Temps de jeu</th>
            <th scope="col">Sessions</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.start}>
              <td>{shortDate(new Date(w.start))}</td>
              <td>{w.sec ? playtime(w.sec) : '0'}</td>
              <td>{w.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
