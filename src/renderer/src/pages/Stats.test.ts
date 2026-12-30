// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { calendar, periodOf, periodStats, shownMonths } from './Stats'

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min).getTime()
const game = (id: string, sessions: [number, number][], extra: Partial<Game> = {}) =>
  ({ id, folder: 'C:\\Jeux\\' + id, sessions: sessions.map(([start, end]) => ({ start, end })), playtimeSec: 0, ...extra }) as unknown as Game

describe('Statistiques : calendrier', () => {
  it('commence le lundi de la semaine du premier mois joué, sans jours visibles avant lui', () => {
    // 1er septembre 2026 : un mardi.
    const { cells, months, weeks } = calendar(at(2026, 8, 1), at(2026, 11, 20))
    expect(new Date(cells[0].t).getDay()).toBe(1)
    expect(cells[0].inRange).toBe(false)
    expect(cells[1].inRange).toBe(true)
    expect(months.map((m) => m.label)).toEqual(['sept.', 'oct.', 'nov.', 'déc.'])
    expect(months[0].col).toBe(0)
    expect(weeks).toBe(16)
    expect(new Date(cells[cells.length - 1].t).getDate()).toBe(19)
  })

  it('a un seul jour par date, même aux changements d’heure', () => {
    const { cells } = calendar(at(2026, 0, 1), at(2027, 0, 1))
    const keys = cells.map((c) => new Date(c.t).toDateString())
    expect(new Set(keys).size).toBe(keys.length)
    expect(cells.filter((c) => c.inRange)).toHaveLength(365)
    cells.forEach((c, i) => expect((new Date(c.t).getDay() + 6) % 7).toBe(i % 7))
  })
})

describe('Statistiques : période', () => {
  it('s’arrête à la fin de la journée pour l’année en cours ; 12 derniers mois = depuis le 1er du mois, il y a 11 mois', () => {
    const now = at(2026, 11, 19, 15)
    expect(periodOf(2026, now)).toEqual({ from: at(2026, 0, 1), to: at(2026, 11, 20) })
    expect(periodOf(2025, now)).toEqual({ from: at(2025, 0, 1), to: at(2026, 0, 1) })
    expect(periodOf('last12', now)).toEqual({ from: at(2026, 0, 1), to: at(2026, 11, 20) })
  })

  it('montre les mois du premier mois joué au dernier mois de la période', () => {
    const perMonth = new Map([[2026 * 12 + 8, 3600], [2026 * 12 + 10, 7200]])
    expect(shownMonths(perMonth, at(2026, 0, 1), at(2026, 11, 20))).toEqual([2026 * 12 + 8, 2026 * 12 + 9, 2026 * 12 + 10, 2026 * 12 + 11])
    expect(shownMonths(new Map(), at(2026, 0, 1), at(2027, 0, 1))).toEqual([])
  })
})

describe('Statistiques : chiffres', () => {
  it('répartit les heures, compte la série, la meilleure journée et la semaine record', () => {
    const games = [
      // Du lundi 2 au mercredi 4 novembre, puis le samedi 7 (une partie à cheval sur 21 h et 22 h).
      game('a', [[at(2026, 10, 2, 20), at(2026, 10, 2, 21)], [at(2026, 10, 3, 20), at(2026, 10, 3, 21)], [at(2026, 10, 4, 20), at(2026, 10, 4, 21)], [at(2026, 10, 7, 21, 30), at(2026, 10, 7, 22, 30)]], { platform: 'steam' } as Partial<Game>),
      game('b', [[at(2026, 10, 7, 13), at(2026, 10, 7, 18)]], { fiche: { genres: ['Course', 'Violence'] } } as Partial<Game>)
    ]
    const st = periodStats(games, at(2026, 0, 1), at(2026, 11, 20))
    expect(st.total).toBe(9 * 3600)
    expect(st.streak).toEqual({ days: 3, from: at(2026, 10, 2), to: at(2026, 10, 4) })
    expect(st.bestDay).toEqual({ t: at(2026, 10, 7), sec: 6 * 3600 })
    expect(st.bestWeek).toEqual({ t: at(2026, 10, 2), sec: 9 * 3600 })
    expect(st.perHour[20]).toBe(3 * 3600)
    expect(st.perHour[21]).toBe(1800)
    expect(st.perHour[22]).toBe(1800)
    expect(st.perWeekday[5]).toBe(6 * 3600)
    expect(st.perGame[0].game.id).toBe('b')
    expect([...st.perGenre.keys()]).toEqual(['Course'])
    expect(st.firstDay).toBe(at(2026, 10, 2))
    expect(st.firstEver).toBe(true)
  })
})

describe('Statistiques : jeux au survol', () => {
  it('range le temps de chaque jeu par jour, mois, jour de la semaine et heure', () => {
    const a = game('a', [[at(2026, 2, 2, 20), at(2026, 2, 2, 21, 30)]])
    const b = game('b', [
      [at(2026, 2, 2, 21), at(2026, 2, 2, 21, 20)],
      [at(2026, 2, 9, 10), at(2026, 2, 9, 11)]
    ])
    const st = periodStats([a, b], at(2026, 0, 1), at(2027, 0, 1))
    const day = st.games.day.get(at(2026, 2, 2))!
    expect(day.get(a)).toBe(5400)
    expect(day.get(b)).toBe(1200)
    expect(st.games.month.get(2026 * 12 + 2)!.get(b)).toBe(4800)
    expect(st.games.weekday[0].get(b)).toBe(4800)
    expect(st.games.hour[21].get(a)).toBe(1800)
    expect(st.games.hour[21].get(b)).toBe(1200)
    expect(st.games.hour[10].has(a)).toBe(false)
  })
})
