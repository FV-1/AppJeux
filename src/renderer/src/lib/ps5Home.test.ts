import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { PS5_HOME, PS5_ROW_MAX, ps5RowGames, ps5Step, themePatch, type Ps5Focus } from './ps5Home'

const at = (patch: Partial<Ps5Focus>): Ps5Focus => ({ ...PS5_HOME, ...patch })
const game = (id: string, patch: Partial<Game> = {}): Game => ({ id, addedAt: 0, ...patch }) as Game

describe('Thème PS5 : Accueil', () => {
  it('range les derniers joués en tête, puis les derniers ajoutés, sans dépasser la rangée', () => {
    const games = [
      game('vieux', { addedAt: 1 }),
      game('joue-hier', { lastPlayedAt: 100 }),
      game('nouveau', { addedAt: 50 }),
      game('joue-ce-soir', { lastPlayedAt: 200 })
    ]
    expect(ps5RowGames(games).map((g) => g.id)).toEqual(['joue-ce-soir', 'joue-hier', 'nouveau', 'vieux'])
    const many = Array.from({ length: 30 }, (_, i) => game('j' + i, { addedAt: i }))
    expect(ps5RowGames(many)).toHaveLength(PS5_ROW_MAX)
  })

  it('parcourt la rangée sans en sortir, A joue un jeu ou ouvre la Bibliothèque sur la dernière tuile', () => {
    expect(ps5Step(PS5_HOME, 'left', 4, 3)).toEqual({ focus: PS5_HOME, moved: false })
    expect(ps5Step(PS5_HOME, 'rt', 4, 3)?.focus.tile).toBe(3)
    expect(ps5Step(at({ tile: 1 }), 'a', 4, 3)?.command).toBe('launch')
    expect(ps5Step(at({ tile: 3 }), 'a', 4, 3)?.command).toBe('library')
  })

  it('descend vers Jouer et « … », puis vers les cartes, et remonte avec ↑ ou B', () => {
    const buttons = ps5Step(PS5_HOME, 'down', 4, 3)!.focus
    expect(buttons.zone).toBe('buttons')
    const more = ps5Step(buttons, 'right', 4, 3)!.focus
    expect(ps5Step(more, 'a', 4, 3)?.command).toBe('more')
    expect(ps5Step(buttons, 'a', 4, 3)?.command).toBe('launch')
    const cards = ps5Step(buttons, 'down', 4, 3)!.focus
    expect(cards.zone).toBe('cards')
    expect(ps5Step(ps5Step(cards, 'right', 4, 3)!.focus, 'a', 4, 3)).toMatchObject({ command: 'card', focus: { card: 1 } })
    expect(ps5Step(cards, 'up', 4, 3)?.focus.zone).toBe('buttons')
    expect(ps5Step(cards, 'b', 4, 3)?.focus.zone).toBe('tiles')
  })

  it('ne descend pas depuis la tuile Bibliothèque ni vers des cartes absentes, et laisse X, Y et B au mode manette', () => {
    expect(ps5Step(at({ tile: 3 }), 'down', 4, 3)?.focus.zone).toBe('tiles')
    expect(ps5Step(at({ zone: 'buttons' }), 'down', 4, 0)?.focus.zone).toBe('buttons')
    expect(ps5Step(PS5_HOME, 'x', 4, 3)).toBeNull()
    expect(ps5Step(PS5_HOME, 'y', 4, 3)).toBeNull()
    expect(ps5Step(PS5_HOME, 'b', 4, 3)).toBeNull()
  })

  it('prend les sons et la taille d’interface de la console avec le thème PS5, rend les sons en revenant au thème AppJeux', () => {
    expect(themePatch('ps5', { padSoundTheme: 'cristal' })).toEqual({ padTheme: 'ps5', padSoundTheme: 'ps5', padUiScale: 0 })
    expect(themePatch('classique', { padSoundTheme: 'ps5' })).toEqual({ padTheme: 'classique', padSoundTheme: 'doux' })
    expect(themePatch('classique', { padSoundTheme: 'retro' })).toEqual({ padTheme: 'classique' })
  })
})
