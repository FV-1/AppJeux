import { describe, expect, it } from 'vitest'
import type { AppState, Game } from '@shared/types'
import { reconcile } from './app'

const game = (id: string, playtimeSec = 0) => ({ id, playtimeSec, fiche: { title: id, screenshots: [] } }) as unknown as Game
const state = (games: Game[], accent = '#6b4eff') => ({ games, settings: { accent }, collections: [], candidates: [], running: null }) as unknown as AppState

describe('reconcile', () => {
  it('garde les objets des jeux inchangés et remplace seulement celui qui a changé', () => {
    const prev = state([game('a'), game('b')])
    const next = reconcile(prev, state([game('a'), game('b', 60)]))
    expect(next.games[0]).toBe(prev.games[0])
    expect(next.games[1]).not.toBe(prev.games[1])
    expect(next.games[1].playtimeSec).toBe(60)
    expect(next.settings).toBe(prev.settings)
  })

  it('garde la même liste si rien n’a changé, et suit les ajouts et suppressions', () => {
    const prev = state([game('a'), game('b')])
    expect(reconcile(prev, state([game('a'), game('b')])).games).toBe(prev.games)
    const fewer = reconcile(prev, state([game('b')]))
    expect(fewer.games).toHaveLength(1)
    expect(fewer.games[0]).toBe(prev.games[1])
  })

  it('remplace les réglages modifiés', () => {
    const prev = state([game('a')])
    expect(reconcile(prev, state([game('a')], '#ff0000')).settings).not.toBe(prev.settings)
  })
})
