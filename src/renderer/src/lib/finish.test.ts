import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { statusToAsk, toFinish } from './finish'

const DAY = 86_400_000
const NOW = 400 * DAY
const g = (id: string, days: number, o: Partial<Game> = {}) => ({ id, playtimeSec: 7200, lastPlayedAt: NOW - days * DAY, sessions: [], ...o }) as unknown as Game
const ask = (...games: Game[]) => statusToAsk(games, undefined, NOW)?.id

describe('« Terminé ou en pause ? »', () => {
  it('le jeu en cours laissé depuis un mois, le dernier joué d’abord', () => {
    expect(ask(g('recent', 5), g('vieux', 200), g('mois', 40))).toBe('mois')
  })
  it('ni jeu déjà classé, ni sans fin, ni simple essai, ni introuvable', () => {
    const modes = { fiche: { modes: ['Multijoueur'], genres: [] } } as unknown as Partial<Game>
    expect(ask(g('a', 40, { status: 'finished' }), g('b', 40, { status: 'paused' }), g('c', 40, modes), g('d', 40, { playtimeSec: 600 }), g('e', 40, { missing: true }))).toBeUndefined()
  })
  it('« J’y joue encore » : pas reposée avant un mois', () => {
    expect(ask(g('a', 90, { statusAskedAt: NOW - 10 * DAY }))).toBeUndefined()
    expect(ask(g('a', 90, { statusAskedAt: NOW - 31 * DAY }))).toBe('a')
  })
  it('un jeu en pause sort de « À finir »', () => {
    expect(toFinish([g('a', 40, { status: 'paused' }), g('b', 40)], []).map((x) => x.id)).toEqual(['b'])
  })
})
