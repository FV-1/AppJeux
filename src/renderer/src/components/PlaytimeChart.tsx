import { useMemo, useState } from 'react'
import type { Session } from '@shared/types'
import { playtime } from '../lib/format'

const WEEKS = 12
const WEEK_MS = 7 * 24 * 3600 * 1000
const shortDate = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

function mondayOf(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** Temps de jeu par semaine sur les 12 dernières semaines (une seule série : pas de légende). */
export function PlaytimeChart({ sessions }: { sessions: Session[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const weeks = useMemo(() => {
    const first = mondayOf(Date.now()) - (WEEKS - 1) * WEEK_MS
    const list = Array.from({ length: WEEKS }, (_, i) => ({ start: first + i * WEEK_MS, sec: 0, count: 0 }))
    for (const s of sessions) {
      const i = Math.floor((mondayOf(s.start) - first) / WEEK_MS)
      if (i < 0 || i >= WEEKS) continue
      list[i].sec += Math.max(0, (s.end - s.start) / 1000)
      list[i].count++
    }
    return list
  }, [sessions])

  const max = Math.max(...weeks.map((w) => w.sec))
  const total = weeks.reduce((a, w) => a + w.sec, 0)
  // Échelle ronde en heures pour la ligne de repère.
  const maxH = max / 3600
  const scale = maxH <= 1 ? 1 : maxH <= 2 ? 2 : maxH <= 5 ? 5 : Math.ceil(maxH / 5) * 5
  const hw = hover != null ? weeks[hover] : null

  return (
    <section className="card playtime-chart" aria-labelledby="pt-title">
      <div className="row between wrap">
        <h3 id="pt-title" className="card-title">
          Temps de jeu par semaine
        </h3>
        <span className="muted" style={{ fontSize: 13 }}>
          {total ? `${playtime(total)} sur les 12 dernières semaines` : 'Aucune session sur les 12 dernières semaines'}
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
          <div className="pt-tip" style={{ left: `calc(${((hover + 0.5) / WEEKS) * 100}% + 18px)` }} role="status">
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
          <span key={w.start}>{i % 3 === 0 || i === WEEKS - 1 ? (i === WEEKS - 1 ? 'Cette sem.' : shortDate(new Date(w.start))) : ''}</span>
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
