import { describe, expect, it } from 'vitest'
import { chartWeeks } from './PlaytimeChart'

const DAY = 24 * 3600 * 1000
// Mercredi 16 décembre 2026, midi.
const now = new Date(2026, 11, 16, 12).getTime()
const session = (daysAgo: number, hours = 1) => {
  const start = now - daysAgo * DAY
  return { start, end: start + hours * 3600 * 1000 }
}

describe('Temps de jeu par semaine', () => {
  it('part de la semaine de la première partie', () => {
    const weeks = chartWeeks([session(15), session(1, 2)], now)
    expect(weeks).toHaveLength(3)
    expect(weeks.map((w) => w.sec / 3600)).toEqual([1, 0, 2])
    expect(new Date(weeks[0].start).getDay()).toBe(1)
  })

  it('montre 12 semaines au plus et range chaque partie dans sa semaine, même après un changement d’heure', () => {
    // Première partie en juillet : avant le passage à l'heure d'hiver du 25 octobre.
    const weeks = chartWeeks([session(160), session(60, 3), session(0, 1)], now)
    expect(weeks).toHaveLength(12)
    expect(weeks.every((w) => new Date(w.start).getDay() === 1 && new Date(w.start).getHours() === 0)).toBe(true)
    // Samedi 17 octobre : semaine du lundi 12, neuf semaines avant celle du 14 décembre.
    expect(weeks[2].sec / 3600).toBe(3)
    expect(weeks[11].sec / 3600).toBe(1)
  })
})
