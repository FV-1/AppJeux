// Statistiques en mode bureau : calendrier de l'année, temps par mois, jeux les plus joués et bilan annuel.
import { useMemo, useState, type CSSProperties } from 'react'
import { statusOf, type Game } from '@shared/types'
import { normalizeGenres } from '@shared/genres'
import { useApp } from '../lib/app'
import { displayName, playtime } from '../lib/format'
import { visual } from '../lib/visual'
import { Cover } from '../components/common'
import { Icon } from '../components/Icon'

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
/** Initiales des lignes du calendrier, lundi en haut. */
const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Mois montrés dans « Par mois » : du premier mois joué jusqu'à décembre (le mois en cours pour l'année en cours). */
export function shownMonths(perMonth: number[], current?: number): number[] {
  const first = perMonth.findIndex((sec) => sec > 0)
  if (first < 0) return []
  const last = Math.max(current ?? 11, perMonth.findLastIndex((sec) => sec > 0))
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/**
 * Calendrier : colonnes de semaines (lundi en haut), du premier lundi avant le 1er janvier au 31 décembre.
 * Les jours sont construits par date, pas par pas de 24 h, pour ne pas glisser aux changements d'heure.
 * `months[m]` est la colonne de la semaine qui contient le 1er du mois m ; `weeks`, le nombre de colonnes (53 ou 54).
 */
export function calendar(year: number) {
  const offset = (new Date(year, 0, 1).getDay() + 6) % 7
  const cells: { t: number; inYear: boolean }[] = []
  const months: number[] = []
  for (let i = 0; ; i++) {
    const d = new Date(year, 0, 1 - offset + i)
    if (d.getFullYear() > year) break
    const inYear = d.getFullYear() === year
    if (inYear && d.getDate() === 1) months[d.getMonth()] = Math.floor(i / 7)
    cells.push({ t: d.getTime(), inYear })
  }
  return { cells, months, weeks: Math.ceil(cells.length / 7) }
}

interface YearStats {
  total: number
  sessions: number
  perDay: Map<string, number>
  perMonth: number[]
  perGame: { game: Game; sec: number; sessions: number }[]
  longest?: { game: Game; sec: number; start: number }
  streak: number
  weekday?: number
  genre?: string
  finished: Game[]
  firstPlays: number
}

/**
 * Chiffres d'une année, d'après les Sessions enregistrées par AppJeux ou retrouvées dans les journaux des jeux Riot
 * (une Session est rangée au jour de son début).
 */
function yearStats(games: Game[], year: number): YearStats {
  const from = new Date(year, 0, 1).getTime()
  const to = new Date(year + 1, 0, 1).getTime()
  const perDay = new Map<string, number>()
  const perMonth = Array(12).fill(0) as number[]
  const perWeekday = Array(7).fill(0) as number[]
  const perGenre = new Map<string, number>()
  const perGame: YearStats['perGame'] = []
  let total = 0
  let sessions = 0
  let longest: YearStats['longest']
  let firstPlays = 0
  for (const g of games) {
    let sec = 0
    let n = 0
    for (const s of g.sessions) {
      if (s.start < from || s.start >= to) continue
      const d = Math.round((s.end - s.start) / 1000)
      sec += d
      n++
      const date = new Date(s.start)
      perDay.set(dayKey(s.start), (perDay.get(dayKey(s.start)) ?? 0) + d)
      perMonth[date.getMonth()] += d
      perWeekday[date.getDay()] += d
      if (!longest || d > longest.sec) longest = { game: g, sec: d, start: s.start }
    }
    if (!n) continue
    if (g.sessions[0] && g.sessions[0].start >= from) firstPlays++
    total += sec
    sessions += n
    perGame.push({ game: g, sec, sessions: n })
    for (const genre of normalizeGenres(g.fiche?.genres)) perGenre.set(genre, (perGenre.get(genre) ?? 0) + sec)
  }
  perGame.sort((a, b) => b.sec - a.sec)
  // Plus longue série de jours consécutifs avec au moins une Session.
  let streak = 0
  let run = 0
  for (const d = new Date(from); d.getTime() < to; d.setDate(d.getDate() + 1)) {
    if (perDay.has(dayKey(d.getTime()))) streak = Math.max(streak, ++run)
    else run = 0
  }
  const weekday = total ? perWeekday.indexOf(Math.max(...perWeekday)) : undefined
  const genre = [...perGenre.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const finished = games.filter((g) => g.finishedAt && g.finishedAt >= from && g.finishedAt < to && (statusOf(g) === 'finished' || statusOf(g) === 'completed'))
  return { total, sessions, perDay, perMonth, perGame, longest, streak, weekday, genre, finished, firstPlays }
}

export function Stats() {
  const { state, go } = useApp()
  const thisYear = new Date().getFullYear()
  const years = useMemo(() => {
    const set = new Set<number>([thisYear])
    for (const g of state.games) for (const s of g.sessions) set.add(new Date(s.start).getFullYear())
    return [...set].sort((a, b) => b - a)
  }, [state.games, thisYear])
  const [year, setYear] = useState(thisYear)
  const st = useMemo(() => yearStats(state.games, year), [state.games, year])
  const maxDay = Math.max(1, ...st.perDay.values())
  const maxMonth = Math.max(1, ...st.perMonth)
  const months12 = shownMonths(st.perMonth, year === thisYear ? new Date().getMonth() : undefined)
  const top = st.perGame.slice(0, 10)
  const topMax = top[0]?.sec ?? 1
  const days = st.perDay.size

  const { cells, months, weeks } = useMemo(() => calendar(year), [year])
  const level = (sec: number) => (sec <= 0 ? 0 : sec < maxDay * 0.25 ? 1 : sec < maxDay * 0.5 ? 2 : sec < maxDay * 0.75 ? 3 : 4)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Statistiques</h1>
          <div className="sub">D'après les parties lancées depuis AppJeux, et celles des jeux Riot (VALORANT…) retrouvées dans leurs journaux</div>
        </div>
        <div className="row wrap" role="group" aria-label="Année">
          {years.map((y) => (
            <button key={y} className={'chip' + (y === year ? ' on' : '')} aria-pressed={y === year} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      </div>

      <section className="tiles tiles-4" aria-label="Chiffres de l'année">
        <div className="kpi">
          <span>Temps de jeu en {year}</span>
          <b>{st.total ? playtime(st.total) : '0 h'}</b>
        </div>
        <div className="kpi">
          <span>Jours joués</span>
          <b>{days}</b>
        </div>
        <div className="kpi">
          <span>Plus longue série</span>
          <b>
            {st.streak} jour{st.streak > 1 ? 's' : ''}
          </b>
        </div>
        <div className="kpi">
          <span>Session moyenne</span>
          <b>{st.sessions ? playtime(Math.round(st.total / st.sessions)) : '—'}</b>
        </div>
      </section>

      <section className="card stats-cal" aria-label={`Calendrier ${year}`}>
        <div className="row between">
          <h2 className="card-title">
            {year}, jour par jour
          </h2>
          <span className="muted" style={{ fontSize: 13 }}>
            {st.sessions} session{st.sessions > 1 ? 's' : ''}
          </span>
        </div>
        <div className="cal-wrap" style={{ '--weeks': weeks } as CSSProperties}>
          <div className="cal-days" aria-hidden="true">
            {DAY_LETTERS.map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="cal-months" aria-hidden="true">
            {MONTHS.map((m, i) => (
              <span key={m} style={{ gridColumnStart: months[i] + 1 }}>
                {m}
              </span>
            ))}
          </div>
          <div className="cal-grid">
            {cells.map(({ t, inYear }) => {
              const sec = st.perDay.get(dayKey(t)) ?? 0
              const label = new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
              return <i key={t} className={'cal-cell l' + level(sec) + (inYear ? '' : ' out')} title={inYear ? `${label} : ${sec ? playtime(sec) : 'pas de partie'}` : undefined} />
            })}
          </div>
          <div className="cal-legend" aria-hidden="true">
            Moins <i className="cal-cell l0" /> <i className="cal-cell l1" /> <i className="cal-cell l2" /> <i className="cal-cell l3" /> <i className="cal-cell l4" /> Plus
          </div>
        </div>
      </section>

      <div className="stats-split">
        <section className="card" aria-label="Temps par mois">
          <h2 className="card-title">
            Par mois
          </h2>
          {months12.length ? (
            <div className="month-bars" style={{ '--n': months12.length } as CSSProperties}>
              {months12.map((i) => {
                const sec = st.perMonth[i]
                return (
                  <div key={i} className="month-bar" title={`${MONTHS[i]} : ${sec ? playtime(sec) : 'pas de partie'}`}>
                    <div className="month-plot">
                      {sec > 0 && <b>{playtime(sec)}</b>}
                      <i style={{ height: `calc((100% - 20px) * ${sec / maxMonth})` }} />
                    </div>
                    <span>{MONTHS[i]}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="muted">Aucune partie enregistrée en {year}.</p>
          )}
        </section>

        <section className="card" aria-label="Ton année">
          <h2 className="card-title">
            Ton année {year}
          </h2>
          {st.total ? (
            <ul className="recap">
              {top[0] && (
                <li>
                  <Icon name="star" size={16} /> Jeu de l'année : <b>{displayName(top[0].game)}</b> ({playtime(top[0].sec)})
                </li>
              )}
              {st.longest && (
                <li>
                  <Icon name="play" size={14} /> Plus longue partie : <b>{playtime(st.longest.sec)}</b> sur {displayName(st.longest.game)}, le{' '}
                  {new Date(st.longest.start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
                </li>
              )}
              {st.weekday !== undefined && (
                <li>
                  <Icon name="chart" size={16} /> Ton jour de jeu : <b>le {WEEKDAYS[st.weekday]}</b>
                </li>
              )}
              {st.genre && (
                <li>
                  <Icon name="grid" size={16} /> Genre préféré : <b>{st.genre}</b>
                </li>
              )}
              <li>
                <Icon name="compass" size={16} /> <b>{st.perGame.length}</b> jeu{st.perGame.length > 1 ? 'x' : ''} joué{st.perGame.length > 1 ? 's' : ''}, dont <b>{st.firstPlays}</b> découvert{st.firstPlays > 1 ? 's' : ''} cette année
              </li>
              <li>
                <Icon name="check" size={16} /> <b>{st.finished.length}</b> jeu{st.finished.length > 1 ? 'x' : ''} terminé{st.finished.length > 1 ? 's' : ''}
                {st.finished.length > 0 && ` : ${st.finished.slice(0, 4).map(displayName).join(', ')}${st.finished.length > 4 ? '…' : ''}`}
              </li>
            </ul>
          ) : (
            <p className="muted">Aucune partie enregistrée en {year}.</p>
          )}
        </section>
      </div>

      {top.length > 0 && (
        <section className="card" aria-label="Jeux les plus joués">
          <h2 className="card-title">
            Les plus joués en {year}
          </h2>
          <div className="top-games" style={{ '--rows': Math.ceil(top.length / 2) } as CSSProperties}>
            {top.map(({ game: g, sec, sessions }, i) => (
              <button key={g.id} className="top-game" onClick={() => go({ page: 'game', id: g.id })}>
                <span className="top-rank">{i + 1}</span>
                <Cover src={visual(g, 'cover')} title={displayName(g)} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <b>{displayName(g)}</b>
                  <span className="bar">
                    <i style={{ width: `${(sec / topMax) * 100}%` }} />
                  </span>
                </span>
                <span className="num">
                  <b>{playtime(sec)}</b>
                  <small className="muted">
                    {sessions} session{sessions > 1 ? 's' : ''}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
