// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cityLayout, cityLine, FULL_VIEW, lightOf, MAX_ZOOM, panView, PLOT, zoomView } from './city'
import { game } from '../test/render'

const GB = 1024 ** 3
const NOW = Date.UTC(2026, 11, 21)
const DAY = 86_400_000

describe('Zoom de la ville', () => {
  it('garde le point visé sous le curseur', () => {
    const v = zoomView(FULL_VIEW, 2, 300, 200, 1000, 500)
    expect(v).toEqual({ z: 2, x: -300, y: -200 })
    // Point de la ville sous le curseur : (300 + 300) / 2 = 300, inchangé.
    expect((300 - v.x) / v.z).toBe(300)
  })
  it('reste entre la ville entière et le zoom maximal, sans vide au bord', () => {
    expect(zoomView({ z: 1.1, x: -20, y: -10 }, 0.5, 0, 0, 1000, 500)).toEqual(FULL_VIEW)
    expect(zoomView(FULL_VIEW, 100, 0, 0, 1000, 500).z).toBe(MAX_ZOOM)
    expect(panView({ z: 2, x: -300, y: -200 }, 900, -900, 1000, 500)).toEqual({ z: 2, x: 0, y: -500 })
  })
})

describe('Ville du disque dur', () => {
  it('allume les fenêtres selon la dernière partie', () => {
    expect(lightOf({ playtimeSec: 0 }, NOW)).toBe(0)
    expect(lightOf({ playtimeSec: 600, lastPlayedAt: NOW - DAY }, NOW)).toBe(1)
    expect(lightOf({ playtimeSec: 600, lastPlayedAt: NOW - 7 * DAY }, NOW)).toBe(0.8)
    expect(lightOf({ playtimeSec: 600, lastPlayedAt: NOW - 30 * DAY }, NOW)).toBe(0.5)
    expect(lightOf({ playtimeSec: 600, lastPlayedAt: NOW - 200 * DAY }, NOW)).toBe(0.25)
    expect(lightOf({ playtimeSec: 600, lastPlayedAt: NOW - 800 * DAY }, NOW)).toBe(0.1)
  })

  it('range les immeubles du plus gros au plus petit, sur une grille centrée', () => {
    const games = [
      game('dredge', { sizeBytes: 0.7 * GB }),
      game('daysgone', { sizeBytes: 59.8 * GB }),
      game('lethal', { sizeBytes: 1.7 * GB }),
      game('sanstaille'),
      game('clair', { sizeBytes: 43.8 * GB })
    ]
    const { buildings, cols, rows } = cityLayout(games, NOW)
    expect(buildings.map((b) => b.game.id)).toEqual(['daysgone', 'clair', 'lethal', 'dredge'])
    expect([cols, rows]).toEqual([3, 2])
    expect(buildings[0].height).toBe(263)
    expect(buildings[0].floors).toBe(30)
    expect(buildings[3].height).toBe(12)
    expect(buildings[0].x).toBe(-PLOT)
    expect(buildings[1].x).toBe(0)
    expect(buildings[0].y).toBe(-PLOT / 2)
  })

  it('le plus haut immeuble ne dépasse jamais 280 px', () => {
    const { buildings } = cityLayout([game('cod', { sizeBytes: 250 * GB }), game('moyen', { sizeBytes: 50 * GB })], NOW)
    expect(buildings[0].height).toBe(280)
    expect(buildings[1].height).toBe(56)
  })

  it('décrit l’immeuble choisi', () => {
    const [ghost] = cityLayout([game('daysgone', { sizeBytes: 59.8 * GB })], NOW).buildings
    expect(cityLine(ghost, true)).toBe('Le plus grand immeuble de la ville. 59,8 Go, et pas une seule lumière allumée.')
    expect(cityLine(ghost, false)).toBe("Jamais habité. 59,8 Go de béton qui attendent quelqu'un.")
    const old = cityLayout([game('vieux', { sizeBytes: GB, playtimeSec: 3600, lastPlayedAt: NOW - 800 * DAY })], NOW).buildings[0]
    expect(cityLine(old, false)).toBe("Plus personne n'y est venu depuis plus d'un an.")
  })
})
