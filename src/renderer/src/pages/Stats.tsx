// Statistiques en mode bureau : chiffres de l'année (ou des 12 derniers mois), calendrier depuis la première partie,
// moments de jeu (heures, jours de la semaine), répartition par plateforme ou par genre, mois, bilan et jeux les plus joués.
import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import { statusOf, type Game } from '@shared/types'
import { normalizeGenres } from '@shared/genres'
import { useApp } from '../lib/app'
import { capitalize, displayName, playtime, sourceName } from '../lib/format'
import { visual } from '../lib/visual'
import { Cover } from '../components/common'
import { DiskCity } from '../components/DiskCity'

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
/** Jours de la semaine, lundi d'abord (comme les lignes du calendrier). */
const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const HOUR_TICKS = [0, 6, 12, 18, 23]

/** Début du jour d'une date (construit par date : pas de glissement aux changements d'heure). */
const dayOf = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
const addDays = (t: number, n: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime()
}
/** Mois numéroté depuis l'an 0 (année × 12 + mois), pour les périodes à cheval sur deux années. */
const monthKey = (t: number) => new Date(t).getFullYear() * 12 + new Date(t).getMonth()

/** « 1er septembre », « 14 novembre ». */
function dayName(t: number): string {
  const d = new Date(t)
  return `${d.getDate() === 1 ? '1er' : d.getDate()} ${MONTH_NAMES[d.getMonth()]}`
}
/** « du 2 au 10 novembre », « du 28 octobre au 3 novembre ». */
function dayRange(a: number, b: number): string {
  const da = new Date(a)
  const db = new Date(b)
  return da.getMonth() === db.getMonth() ? `du ${da.getDate() === 1 ? '1er' : da.getDate()} au ${dayName(b)}` : `du ${dayName(a)} au ${dayName(b)}`
}
const plural = (n: number, word: string, many = word + 's') => `${n} ${n > 1 ? many : word}`

export type PeriodChoice = number | 'last12'

/** Période affichée : une année, ou les 12 derniers mois (mois en cours compris). Elle s'arrête ce soir à minuit. */
export function periodOf(choice: PeriodChoice, now = Date.now()): { from: number; to: number } {
  const n = new Date(now)
  const tomorrow = addDays(dayOf(now), 1)
  if (choice === 'last12') return { from: new Date(n.getFullYear(), n.getMonth() - 11, 1).getTime(), to: tomorrow }
  return { from: new Date(choice, 0, 1).getTime(), to: Math.min(new Date(choice + 1, 0, 1).getTime(), tomorrow) }
}

/** Mois montrés dans « Par mois » : du premier mois joué jusqu'au dernier mois de la période (clés `monthKey`). */
export function shownMonths(perMonth: Map<number, number>, from: number, to: number): number[] {
  const played = [...perMonth.keys()].filter((k) => (perMonth.get(k) ?? 0) > 0)
  if (!played.length) return []
  const first = Math.max(Math.min(...played), monthKey(from))
  const last = monthKey(to - 1)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

/**
 * Calendrier : colonnes de semaines (lundi en haut), de la semaine de `start` jusqu'à `end` (exclu). Les jours sont
 * construits par date, pas par pas de 24 h, pour ne pas glisser aux changements d'heure. Les jours avant `start` (début
 * de la première semaine) restent invisibles. `months` donne la colonne de la semaine qui contient le 1er de chaque mois.
 */
export function calendar(start: number, end: number) {
  const s = new Date(start)
  const offset = (s.getDay() + 6) % 7
  const cells: { t: number; inRange: boolean }[] = []
  const months: { col: number; label: string }[] = []
  for (let i = 0; ; i++) {
    const d = new Date(s.getFullYear(), s.getMonth(), s.getDate() - offset + i)
    if (d.getTime() >= end) break
    const inRange = d.getTime() >= start
    if (inRange && (d.getDate() === 1 || d.getTime() === start)) months.push({ col: Math.floor(i / 7), label: MONTHS[d.getMonth()] })
    cells.push({ t: d.getTime(), inRange })
  }
  return { cells, months, weeks: Math.ceil(cells.length / 7) }
}

interface PeriodStats {
  total: number
  sessions: number
  /** Secondes jouées par jour (clé : début du jour). */
  perDay: Map<number, number>
  perMonth: Map<number, number>
  /** Lundi d'abord. */
  perWeekday: number[]
  perHour: number[]
  perSource: Map<string, number>
  perGenre: Map<string, number>
  perGame: { game: Game; sec: number; sessions: number }[]
  /** Jeux joués et leur temps, pour chaque case et barre (montrés au survol). */
  games: {
    day: Map<number, Map<Game, number>>
    month: Map<number, Map<Game, number>>
    weekday: Map<Game, number>[]
    hour: Map<Game, number>[]
    source: Map<string, Map<Game, number>>
    genre: Map<string, Map<Game, number>>
  }
  longest?: { game: Game; sec: number; start: number }
  streak: { days: number; from?: number; to?: number }
  bestDay?: { t: number; sec: number }
  bestWeek?: { t: number; sec: number }
  /** Jour de la première partie de la période ; `firstEver` : aucune partie avant elle. */
  firstDay?: number
  firstEver: boolean
  finished: Game[]
  firstPlays: number
}

/**
 * Chiffres d'une période, d'après les Sessions enregistrées par AppJeux ou retrouvées dans les journaux des jeux Riot.
 * Une Session est rangée au jour (et au mois, au jour de la semaine) de son début ; sa durée est répartie sur les
 * heures de la journée qu'elle couvre.
 */
export function periodStats(games: Game[], from: number, to: number): PeriodStats {
  const perDay = new Map<number, number>()
  const perMonth = new Map<number, number>()
  const perWeekday = Array(7).fill(0) as number[]
  const perHour = Array(24).fill(0) as number[]
  const perSource = new Map<string, number>()
  const perGenre = new Map<string, number>()
  const perGame: PeriodStats['perGame'] = []
  const add = <K,>(map: Map<K, number>, key: K, sec: number) => map.set(key, (map.get(key) ?? 0) + sec)
  const byGame: PeriodStats['games'] = { day: new Map(), month: new Map(), weekday: perWeekday.map(() => new Map()), hour: perHour.map(() => new Map()), source: new Map(), genre: new Map() }
  const addGame = <K,>(map: Map<K, Map<Game, number>>, key: K, g: Game, sec: number) => {
    let byGame = map.get(key)
    if (!byGame) map.set(key, (byGame = new Map()))
    add(byGame, g, sec)
  }
  let total = 0
  let sessions = 0
  let longest: PeriodStats['longest']
  let firstDay: number | undefined
  let firstEver = true
  let firstPlays = 0
  for (const g of games) {
    let sec = 0
    let n = 0
    for (const s of g.sessions) {
      if (s.start < from) firstEver = false
      if (s.start < from || s.start >= to) continue
      const d = Math.max(0, Math.round((s.end - s.start) / 1000))
      sec += d
      n++
      const day = dayOf(s.start)
      add(perDay, day, d)
      add(perMonth, monthKey(s.start), d)
      addGame(byGame.day, day, g, d)
      addGame(byGame.month, monthKey(s.start), g, d)
      perWeekday[(new Date(s.start).getDay() + 6) % 7] += d
      add(byGame.weekday[(new Date(s.start).getDay() + 6) % 7], g, d)
      if (firstDay === undefined || day < firstDay) firstDay = day
      if (!longest || d > longest.sec) longest = { game: g, sec: d, start: s.start }
      // Heures de la journée couvertes (48 au plus : au-delà, la Session a sûrement été oubliée ouverte).
      for (let t = s.start, i = 0; t < s.end && i < 48; i++) {
        const next = new Date(t)
        next.setMinutes(60, 0, 0)
        const end = Math.min(s.end, next.getTime())
        perHour[new Date(t).getHours()] += (end - t) / 1000
        add(byGame.hour[new Date(t).getHours()], g, (end - t) / 1000)
        t = end
      }
    }
    if (!n) continue
    if (g.sessions[0] && g.sessions[0].start >= from) firstPlays++
    total += sec
    sessions += n
    perGame.push({ game: g, sec, sessions: n })
    add(perSource, sourceName(g), sec)
    addGame(byGame.source, sourceName(g), g, sec)
    for (const genre of normalizeGenres(g.fiche?.genres)) {
      add(perGenre, genre, sec)
      addGame(byGame.genre, genre, g, sec)
    }
  }
  perGame.sort((a, b) => b.sec - a.sec)
  // Plus longue série de jours consécutifs avec au moins une Session.
  const streak: PeriodStats['streak'] = { days: 0 }
  if (firstDay !== undefined) {
    let run = 0
    let runFrom = firstDay
    for (let t = firstDay; t < to; t = addDays(t, 1)) {
      if (perDay.has(t)) {
        if (!run) runFrom = t
        run++
        if (run > streak.days) Object.assign(streak, { days: run, from: runFrom, to: t })
      } else run = 0
    }
  }
  // Semaine la plus chargée (lundi → dimanche).
  const perWeek = new Map<number, number>()
  for (const [t, sec] of perDay) add(perWeek, addDays(t, -((new Date(t).getDay() + 6) % 7)), sec)
  const best = (map: Map<number, number>) => [...map.entries()].reduce<{ t: number; sec: number } | undefined>((b, [t, sec]) => (!b || sec > b.sec ? { t, sec } : b), undefined)
  const finished = games.filter((g) => g.finishedAt && g.finishedAt >= from && g.finishedAt < to && (statusOf(g) === 'finished' || statusOf(g) === 'completed'))
  return { total, sessions, perDay, perMonth, perWeekday, perHour, perSource, perGenre, perGame, games: byGame, longest, streak, bestDay: best(perDay), bestWeek: best(perWeek), firstDay, firstEver, finished, firstPlays }
}

const partOfDay = (h: number) => (h >= 18 || h < 2 ? 'Le soir surtout' : h >= 12 ? 'L’après-midi surtout' : h >= 6 ? 'Le matin surtout' : 'La nuit surtout')

export function Stats() {
  const { state, go } = useApp()
  const thisYear = new Date().getFullYear()
  const years = useMemo(() => {
    const set = new Set<number>([thisYear])
    for (const g of state.games) for (const s of g.sessions) set.add(new Date(s.start).getFullYear())
    return [...set].sort((a, b) => b - a)
  }, [state.games, thisYear])
  const [choice, setChoice] = useState<PeriodChoice>(thisYear)
  const [split, setSplit] = useState<'source' | 'genre'>('source')
  const [tip, setTip] = useState<Tip | null>(null)
  // Survol d'une case ou d'une barre : bulle avec les jeux joués et leur temps, qui suit la souris.
  const hover = (title: string, total: number, games?: Map<Game, number>) => ({
    'aria-label': `${title} : ${total ? playtime(Math.round(total)) : 'pas de partie'}`,
    onMouseEnter: (e: MouseEvent) => setTip({ x: e.clientX, y: e.clientY, title, total, games }),
    onMouseMove: (e: MouseEvent) => setTip((t) => t && { ...t, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setTip(null)
  })
  const { from, to } = useMemo(() => periodOf(choice), [choice])
  const st = useMemo(() => periodStats(state.games, from, to), [state.games, from, to])
  const months = shownMonths(st.perMonth, from, to)
  const lastMonth = monthKey(to - 1)
  // Le calendrier commence au mois de la première partie de la période : pas de mois vides avant.
  const startOf = (t: number) => new Date(new Date(t).getFullYear(), new Date(t).getMonth(), 1).getTime()
  const calStart = startOf(st.firstDay ?? to - 1)
  const { cells, months: monthCols, weeks } = useMemo(() => calendar(calStart, to), [calStart, to])
  const maxDay = Math.max(1, ...st.perDay.values())
  const level = (sec: number) => (sec <= 0 ? 0 : sec < maxDay * 0.25 ? 1 : sec < maxDay * 0.5 ? 2 : sec < maxDay * 0.75 ? 3 : 4)
  const days = st.perDay.size
  const spanDays = st.firstDay !== undefined ? Math.round((to - st.firstDay) / 86_400_000) : 0
  const periodName = choice === 'last12' ? 'sur 12 mois' : `en ${choice}`
  const top = st.perGame.slice(0, 10)
  const topMax = top[0]?.sec ?? 1
  const maxHour = Math.max(1, ...st.perHour)
  const peakHour = st.perHour.indexOf(Math.max(...st.perHour))
  const maxWeekday = Math.max(1, ...st.perWeekday)
  const bestWeekday = st.perWeekday.indexOf(Math.max(...st.perWeekday))
  const maxMonth = Math.max(1, ...months.map((k) => st.perMonth.get(k) ?? 0))
  const splitRows = [...(split === 'source' ? st.perSource : st.perGenre).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
  const splitMax = splitRows[0]?.[1] ?? 1
  const genre = [...st.perGenre.entries()].sort((a, b) => b[1] - a[1])[0]
  const recordMonth = months.reduce<number | undefined>((b, k) => (b === undefined || (st.perMonth.get(k) ?? 0) > (st.perMonth.get(b) ?? 0) ? k : b), undefined)
  const monthLabel = (k: number, long = false) => (long ? capitalize(MONTH_NAMES[k % 12]) : MONTHS[k % 12]) + (choice === 'last12' && Math.floor(k / 12) !== thisYear ? ` ${Math.floor(k / 12)}` : '')
  const firstLabel = st.firstEver ? 'Depuis ta première partie' : choice === 'last12' ? 'Depuis ta première partie des 12 derniers mois' : `Depuis ta première partie de ${choice}`

  const recap: [string, string, string][] = []
  if (top[0]) recap.push([choice === 'last12' ? 'Jeu des 12 derniers mois' : 'Jeu de l’année', displayName(top[0].game), `${playtime(top[0].sec)}, ${Math.round((top[0].sec / st.total) * 100)} % de ton temps`])
  if (st.longest) recap.push(['Plus longue partie', playtime(st.longest.sec), `${displayName(st.longest.game)}, le ${dayName(st.longest.start)}`])
  if (recordMonth !== undefined) recap.push(['Mois record', monthLabel(recordMonth, true), playtime(st.perMonth.get(recordMonth) ?? 0)])
  if (genre) recap.push(['Genre préféré', genre[0], playtime(genre[1])])
  recap.push(['Jeux joués', String(st.perGame.length), `dont ${plural(st.firstPlays, 'découvert')}${choice === 'last12' ? ' sur la période' : ' cette année'}`])
  recap.push(['Jeux terminés', String(st.finished.length), st.finished.length ? st.finished.slice(0, 4).map(displayName).join(', ') + (st.finished.length > 4 ? '…' : '') : 'aucun pour l’instant'])

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Statistiques</h1>
          <div className="sub">D'après les parties lancées depuis AppJeux, et celles des jeux Riot (VALORANT…) retrouvées dans leurs journaux</div>
        </div>
        <div className="st-period" role="group" aria-label="Période">
          {years.map((y) => (
            <button key={y} className={'chip' + (y === choice ? ' on' : '')} aria-pressed={y === choice} onClick={() => setChoice(y)}>
              {y}
            </button>
          ))}
          <button className={'chip' + (choice === 'last12' ? ' on' : '')} aria-pressed={choice === 'last12'} onClick={() => setChoice('last12')}>
            12 derniers mois
          </button>
        </div>
      </div>

      {st.total > 0 && (
        <section className="st-lead" aria-label="Chiffres de la période">
          <h2>
            {playtime(st.total)} de jeu {periodName}
          </h2>
          <p>
            Tu as joué <b>{plural(days, 'jour')}</b> sur {spanDays}
            {st.streak.days > 1 && st.streak.from !== undefined && st.streak.to !== undefined && (
              <>
                , dont <b>{st.streak.days} d’affilée</b> {dayRange(st.streak.from, st.streak.to)}
              </>
            )}
            . {st.sessions > 1 ? <>Tes <b>{st.sessions} sessions</b> durent <b>{playtime(Math.round(st.total / st.sessions))}</b> en moyenne.</> : 'Tout ça en une seule session.'}
          </p>
        </section>
      )}

      {!st.total || st.firstDay === undefined ? (
        <section className="card">
          <p className="muted">Aucune partie enregistrée {choice === 'last12' ? 'ces 12 derniers mois' : `en ${choice}`}.</p>
        </section>
      ) : (
        <>
          <section className="card st-cal" aria-label="Calendrier">
            <div className="st-cal-main">
              <div className="st-head">
                <h2 className="card-title">Jour par jour</h2>
                <span className="st-sub">
                  {firstLabel}, le {dayName(st.firstDay)} · {plural(st.sessions, 'session')}
                </span>
              </div>
              <div className="st-cal-scroll">
                <div className="st-cal-grid" style={{ '--weeks': weeks } as CSSProperties}>
                  {monthCols.map((m) => (
                    <span key={m.col + m.label} className="st-month" style={{ gridColumn: `${m.col + 2} / span 3` }}>
                      {m.label}
                    </span>
                  ))}
                  {DAY_LETTERS.map((d, i) => (
                    <span key={i} className="st-day" style={{ gridRow: i + 2 }}>
                      {d}
                    </span>
                  ))}
                  {cells.map(({ t, inRange }, i) => {
                    if (!inRange) return null
                    const sec = st.perDay.get(t) ?? 0
                    const label = new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
                    return <i key={t} className={'st-cell l' + level(sec)} style={{ gridColumn: Math.floor(i / 7) + 2, gridRow: (i % 7) + 2 }} {...hover(capitalize(label), sec, st.games.day.get(t))} />
                  })}
                </div>
              </div>
              <div className="st-cal-legend" aria-hidden="true">
                Moins <i className="st-cell" /> <i className="st-cell l1" /> <i className="st-cell l2" /> <i className="st-cell l3" /> <i className="st-cell l4" /> Plus
              </div>
            </div>
            <aside className="st-aside">
              {st.bestDay && (
                <div className="st-fact">
                  <span>Meilleure journée</span>
                  <b>{playtime(st.bestDay.sec)}</b>
                  <span>
                    {WEEKDAYS[(new Date(st.bestDay.t).getDay() + 6) % 7]} {dayName(st.bestDay.t)}
                  </span>
                </div>
              )}
              {st.bestWeek && (
                <div className="st-fact">
                  <span>Semaine record</span>
                  <b>{playtime(st.bestWeek.sec)}</b>
                  <span>{dayRange(st.bestWeek.t, addDays(st.bestWeek.t, 6))}</span>
                </div>
              )}
              <div className="st-fact">
                <span>Jours sans jouer</span>
                <b>{Math.max(0, spanDays - days)}</b>
                <span>sur {plural(spanDays, 'jour')}</span>
              </div>
            </aside>
          </section>

          <div className="st-grid3">
            <section className="card" aria-label="Heure de la journée">
              <div>
                <h2 className="card-title">{partOfDay(peakHour)}</h2>
                <span className="st-sub">Temps de jeu par heure de la journée · pic à {peakHour} h</span>
              </div>
              <div>
                <div className="st-plot">
                  {st.perHour.map((sec, h) => (
                    <i key={h} className="st-vbar" style={{ height: `${(sec / maxHour) * 100}%` }} {...hover(`De ${h} h à ${(h + 1) % 24} h`, sec, st.games.hour[h])} />
                  ))}
                </div>
                <div className="st-axis hours">
                  {HOUR_TICKS.map((h) => (
                    <span key={h}>{h} h</span>
                  ))}
                </div>
              </div>
            </section>

            <section className="card" aria-label="Jour de la semaine">
              <div>
                <h2 className="card-title">{bestWeekday >= 5 ? 'Le week-end d’abord' : `Surtout le ${WEEKDAYS[bestWeekday]}`}</h2>
                <span className="st-sub">Temps de jeu par jour de la semaine</span>
              </div>
              <div>
                <div className="st-plot days">
                  {st.perWeekday.map((sec, i) => (
                    <div key={i} className="st-col">
                      {i === bestWeekday && <b>{playtime(sec)}</b>}
                      <i className="st-vbar" style={{ height: `calc((100% - 20px) * ${sec / maxWeekday})` }} {...hover(capitalize(WEEKDAYS[i]), sec, st.games.weekday[i])} />
                    </div>
                  ))}
                </div>
                <div className="st-axis days">
                  {DAY_LETTERS.map((d, i) => (
                    <span key={i}>{d}</span>
                  ))}
                </div>
              </div>
            </section>

            <section className="card" aria-label="Où va ton temps">
              <div className="st-head">
                <h2 className="card-title">Où va ton temps</h2>
                <div className="st-period" role="group" aria-label="Répartition">
                  <button className={'chip st-chip' + (split === 'source' ? ' on' : '')} aria-pressed={split === 'source'} onClick={() => setSplit('source')}>
                    Plateformes
                  </button>
                  <button className={'chip st-chip' + (split === 'genre' ? ' on' : '')} aria-pressed={split === 'genre'} onClick={() => setSplit('genre')}>
                    Genres
                  </button>
                </div>
              </div>
              <div className="st-rows">
                {splitRows.length ? (
                  splitRows.map(([label, sec]) => (
                    <div key={label} className="st-hrow">
                      <span title={label}>{label}</span>
                      <span className="st-hval">
                        <i className="st-hbar" style={{ width: `calc((100% - 60px) * ${sec / splitMax})` }} {...hover(label, sec, (split === 'source' ? st.games.source : st.games.genre).get(label))} />
                        <b>{playtime(sec)}</b>
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="muted">Les genres viennent des Fiches : aucun jeu joué n’en a encore.</p>
                )}
              </div>
              {split === 'genre' && splitRows.length > 0 && <span className="st-sub">Un jeu compte dans chacun de ses genres.</span>}
            </section>
          </div>

          <div className="st-grid2">
            <section className="card" aria-label="Par mois">
              <div>
                <h2 className="card-title">Par mois</h2>
                <span className="st-sub">Depuis le mois de ta première partie</span>
              </div>
              <div>
                <div className="st-plot months">
                  {months.map((k) => {
                    const sec = st.perMonth.get(k) ?? 0
                    return (
                      <div key={k} className="st-col">
                        {sec > 0 && <b>{playtime(sec)}</b>}
                        <i className={'st-vbar' + (k === lastMonth ? ' soft' : '')} style={{ height: `calc((100% - 20px) * ${sec / maxMonth})` }} {...hover(monthLabel(k, true), sec, st.games.month.get(k))} />
                      </div>
                    )
                  })}
                </div>
                <div className="st-axis months">
                  {months.map((k) => (
                    <span key={k}>{monthLabel(k) + (k === lastMonth && k === monthKey(Date.now()) ? ' (en cours)' : '')}</span>
                  ))}
                </div>
              </div>
            </section>

            <section className="card" aria-label="Bilan">
              <h2 className="card-title">{choice === 'last12' ? 'Tes 12 derniers mois' : `Ton année ${choice}`}</h2>
              <div className="st-recap">
                {recap.map(([label, value, sub]) => (
                  <div key={label} className="st-fact">
                    <span>{label}</span>
                    <b>{value}</b>
                    <span>{sub}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="card" aria-label="Jeux les plus joués">
            <div className="st-head">
              <h2 className="card-title">Les plus joués {periodName}</h2>
              <span className="st-sub">Temps et part de ton temps de jeu au bout de chaque barre</span>
            </div>
            <div className="st-top">
              {top.map(({ game: g, sec, sessions }, i) => (
                <button key={g.id} className="st-game" onClick={() => go({ page: 'game', id: g.id })}>
                  <span className="st-rank">{i + 1}</span>
                  <Cover src={visual(g, 'cover')} title={displayName(g)} />
                  <span className="st-name">
                    <b>{displayName(g)}</b>
                    <span>{plural(sessions, 'session')}</span>
                  </span>
                  <span className="st-hval">
                    <i className="st-hbar" style={{ width: `calc((100% - 100px) * ${sec / topMax})` }} />
                    <b>{playtime(sec)}</b>
                    <small>{Math.round((sec / st.total) * 100)} %</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      <DiskCity />
      {tip && <StatsTip tip={tip} />}
    </div>
  )
}

interface Tip {
  x: number
  y: number
  title: string
  total: number
  games?: Map<Game, number>
}

const TIP_GAMES = 6

/** Bulle de survol : le total, puis les jeux du plus au moins joué. Elle reste dans la fenêtre. */
function StatsTip({ tip }: { tip: Tip }) {
  const rows = [...(tip.games ?? new Map<Game, number>()).entries()].sort((a, b) => b[1] - a[1])
  const left = Math.min(tip.x + 14, window.innerWidth - 300)
  const below = tip.y < window.innerHeight * 0.6
  return (
    <div className="st-tip" role="tooltip" style={{ left, top: below ? tip.y + 18 : tip.y - 12, transform: below ? undefined : 'translateY(-100%)' }}>
      <div className="st-tip-head">
        <span>{tip.title}</span>
        <b>{tip.total ? playtime(Math.round(tip.total)) : 'pas de partie'}</b>
      </div>
      {rows.length > 0 && (
        <ul>
          {rows.slice(0, TIP_GAMES).map(([g, sec]) => (
            <li key={g.id}>
              <span>{displayName(g)}</span>
              <b>{playtime(Math.round(sec))}</b>
            </li>
          ))}
        </ul>
      )}
      {rows.length > TIP_GAMES && <small>et {plural(rows.length - TIP_GAMES, 'autre jeu', 'autres jeux')}</small>}
    </div>
  )
}
