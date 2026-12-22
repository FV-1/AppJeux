import { describe, expect, it } from 'vitest'
import { mosaic } from './mosaic'

describe('Mosaïque', () => {
  const weights = [95, 72, 60, 54, 46, 20, 8, 3, 1, 0]
  const tiles = mosaic(weights, (n) => n, 1200, 600)

  it('remplit le cadre sans en sortir, une case par jeu', () => {
    expect(tiles).toHaveLength(weights.length)
    expect(tiles.reduce((n, t) => n + t.w * t.h, 0)).toBeCloseTo(1200 * 600, 3)
    for (const t of tiles) {
      expect(t.x + t.w).toBeLessThanOrEqual(1200.001)
      expect(t.y + t.h).toBeLessThanOrEqual(600.001)
    }
  })
  it('aucune case n’en recouvre une autre', () => {
    const e = 0.001
    for (const a of tiles) for (const b of tiles) if (a !== b) expect(a.x + a.w <= b.x + e || b.x + b.w <= a.x + e || a.y + a.h <= b.y + e || b.y + b.h <= a.y + e).toBe(true)
  })
  it('surface proportionnelle au poids, avec un plancher pour les petits', () => {
    const area = (n: number) => tiles.filter((t) => t.item === n).map((t) => t.w * t.h)[0]
    expect(area(95) / area(46)).toBeCloseTo(95 / 46, 5)
    expect(area(0)).toBeGreaterThan(1000)
  })
  it('vide sans jeu', () => expect(mosaic([], () => 1, 100, 100)).toEqual([]))
})
