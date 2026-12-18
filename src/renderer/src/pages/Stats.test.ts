// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { calendar, shownMonths } from './Stats'

describe('Statistiques : calendrier', () => {
  it('commence le lundi et place chaque mois sur la semaine de son 1er jour', () => {
    // 2026 : 1er janvier un jeudi, 1er février un dimanche, 1er juin un lundi.
    const { cells, months } = calendar(2026)
    expect(new Date(cells[0].t).getDay()).toBe(1)
    expect(cells.slice(0, 3).every((c) => !c.inYear)).toBe(true)
    expect(months[0]).toBe(0)
    expect(months[1]).toBe(4)
    expect(months[5]).toBe(Math.floor(cells.findIndex((c) => new Date(c.t).getMonth() === 5 && c.inYear) / 7))
    expect(new Date(cells[cells.length - 1].t).getDate()).toBe(31)
  })

  it('a un seul jour par date, même aux changements d’heure', () => {
    const { cells } = calendar(2026)
    const keys = cells.map((c) => new Date(c.t).toDateString())
    expect(new Set(keys).size).toBe(keys.length)
    expect(cells.filter((c) => c.inYear)).toHaveLength(365)
    // Chaque cellule tombe sur le bon jour de la semaine (lundi en haut).
    cells.forEach((c, i) => expect((new Date(c.t).getDay() + 6) % 7).toBe(i % 7))
  })
})

describe('Statistiques : nombre de semaines', () => {
  it('compte 53 ou 54 colonnes et garde chaque mois dans la grille', () => {
    // 2012 : bissextile commençant un dimanche, d'où 54 colonnes.
    for (const [year, weeks] of [[2026, 53], [2028, 53], [2012, 54]]) {
      const c = calendar(year)
      expect(c.weeks).toBe(weeks)
      expect(c.months).toHaveLength(12)
      expect(c.months.every((col, i) => col < c.weeks && (i === 0 || col > c.months[i - 1]))).toBe(true)
    }
  })
})

describe('Statistiques : par mois', () => {
  it('commence au premier mois joué et va jusqu’au mois en cours, ou décembre', () => {
    const perMonth = [0, 0, 0, 0, 0, 0, 0, 0, 0, 3600, 7200, 0]
    expect(shownMonths(perMonth)).toEqual([9, 10, 11])
    expect(shownMonths(perMonth, 10)).toEqual([9, 10])
    // Un mois joué après le mois « en cours » (horloge reculée) reste visible.
    expect(shownMonths(perMonth, 9)).toEqual([9, 10])
    expect(shownMonths(Array(12).fill(0))).toEqual([])
  })
})
