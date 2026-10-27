// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { game } from '../test/render'
import { gameSessionStats } from './PadGameStats'

describe('Statistiques d’un jeu', () => {
  it('calcule les moyennes sur les sessions enregistrées et répartit une session de part et d’autre de minuit', () => {
    const start = new Date(2026, 9, 27, 23, 30).getTime()
    const end = new Date(2026, 9, 28, 0, 30).getTime()
    const stats = gameSessionStats(game('doom', { playtimeSec: 100 * 3600, sessions: [{ start, end }, { start: 3, end: 1 }] }), new Date(2026, 9, 28, 12).getTime())
    expect(stats.sessions).toHaveLength(1)
    expect(stats.average).toBe(3600)
    expect(stats.longest).toBe(3600)
    expect(stats.activity.slice(-2)).toEqual([1800, 1800])
  })
  it('ne fabrique pas de sessions à partir du compteur Steam', () => {
    expect(gameSessionStats(game('steam-only', { playtimeSec: 7200 })).average).toBe(0)
  })
})
