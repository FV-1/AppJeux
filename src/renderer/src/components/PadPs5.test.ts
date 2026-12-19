// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import type { Game } from '@shared/types'
import { ps5Cards } from './PadPs5'

const open = vi.fn()
const game = (patch: Partial<Game> = {}): Game => ({ id: 'jeu', addedAt: 0, playtimeSec: 0, ...patch }) as Game

describe('Thème PS5 : carte « Ta progression »', () => {
  it('montre la Série de cartes du jeu comme des trophées : pourcentage, barre et cartes obtenues', () => {
    const [p] = ps5Cards(game({ playtimeSec: 7200 }), open, { owned: 2, total: 97 })
    expect(p.value).toBe('2 %')
    expect(p.progress).toBeCloseTo(2 / 97)
    expect(p.sub).toBe('2 / 97 cartes · 2 h de jeu')
  })

  it('sans Série de cartes, montre le temps de jeu, et quand le jeu a été lancé sur une ligne à part', () => {
    const [p] = ps5Cards(game({ playtimeSec: 7200, lastPlayedAt: Date.now() - 3 * 3600_000 }), open, null)
    expect(p.value).toBe('2 h de jeu')
    expect(p.progress).toBeUndefined()
    expect(p.sub).toMatch(/^il y a 3 heures$/)
    expect(ps5Cards(game(), open)[0]).toMatchObject({ value: 'Jamais joué', sub: undefined })
  })

  it('une Série vide ne donne pas de pourcentage', () => {
    expect(ps5Cards(game(), open, { owned: 0, total: 0 })[0].progress).toBeUndefined()
  })
})

describe('Thème PS5 : chaque carte ouvre son propre écran', () => {
  it('progression, présentation, captures, config requise et collections', () => {
    open.mockClear()
    const g = game({ fiche: { screenshots: ['a.jpg'], requirements: { minimum: [], recommended: [] }, genres: [], developers: [] } as unknown as Game['fiche'] })
    const cards = ps5Cards(g, open)
    expect(cards.map((c) => c.key)).toEqual(['temps', 'fiche', 'captures', 'config', 'collections'])
    cards.forEach((c) => c.run())
    expect(open.mock.calls.map(([k]) => k)).toEqual(['progression', 'about', 'captures', 'config', 'collections'])
  })
})
