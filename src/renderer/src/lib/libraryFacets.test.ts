import { describe, expect, it } from 'vitest'
import type { Collection, Game } from '@shared/types'
import { collectionGames, matchesSearch } from './libraryFacets'
import { isEndless, toFinish } from './finish'

const game = (id: string, extra: Partial<Game> = {}) =>
  ({ id, folder: `C:\\Jeux\\${id}`, playtimeSec: 0, favorite: false, sessions: [], addedAt: 0, fiche: { title: id, genres: [], developers: [], publishers: [], screenshots: [] }, ...extra }) as unknown as Game

describe('recherche de la Bibliothèque', () => {
  const colls: Collection[] = [{ id: 'k', name: 'Coop du samedi' }]
  const g = game('Raft', { collectionIds: ['k'], notes: 'mod de pêche', fiche: { title: 'Raft', genres: ['Survie'], developers: ['Redbeet'], publishers: [], screenshots: [] } as unknown as Game['fiche'] })
  it('cherche aussi dans les genres, studios, collections et notes, chaque mot devant se trouver', () => {
    expect(matchesSearch(g, 'survie', colls)).toBe(true)
    expect(matchesSearch(g, 'redbeet', colls)).toBe(true)
    expect(matchesSearch(g, 'samedi', colls)).toBe(true)
    expect(matchesSearch(g, 'pêche raft', colls)).toBe(true)
    expect(matchesSearch(g, 'pêche zelda', colls)).toBe(false)
  })
})

describe('collections automatiques', () => {
  it('prend les jeux qui passent les règles, sans tenir compte des jeux cochés', () => {
    const games = [game('a', { favorite: true, sizeBytes: 5 * 1024 ** 3 }), game('b', { favorite: true, sizeBytes: 60 * 1024 ** 3 }), game('c', { collectionIds: ['auto'] })]
    const auto: Collection = { id: 'auto', name: 'Petits favoris', rules: { sel: { state: ['Favoris'], size: ['Moins de 10 Go'] } } }
    expect(collectionGames(auto, games, [auto]).map((g) => g.id)).toEqual(['a'])
    const manual: Collection = { id: 'auto', name: 'Manuelle' }
    expect(collectionGames(manual, games, [manual]).map((g) => g.id)).toEqual(['c'])
  })
})

describe('jeux à finir', () => {
  const fiche = (modes: string[]) => ({ title: 'x', genres: [], developers: [], publishers: [], screenshots: [], modes }) as unknown as Game['fiche']
  it('reconnaît les jeux multijoueur sans fin', () => {
    expect(isEndless(game('fallguys', { fiche: fiche(['Multijoueur', 'En ligne']) }))).toBe(true)
    expect(isEndless(game('ittakestwo', { fiche: fiche(['Multijoueur', 'Écran partagé']) }))).toBe(false)
    expect(isEndless(game('celeste', { fiche: fiche(['Solo']) }))).toBe(false)
  })

  it('écarte les jeux abandonnés, terminés et sans fin', () => {
    const games = [
      game('encours', { playtimeSec: 3600 }),
      game('abandon', { playtimeSec: 3600, status: 'dropped' }),
      game('fini', { playtimeSec: 3600, status: 'completed', finished: true }),
      game('sansfin', { playtimeSec: 3600, fiche: fiche(['Multijoueur', 'En ligne']) }),
      game('marque', { status: 'playing' })
    ]
    expect(toFinish(games, []).map((g) => g.id).sort()).toEqual(['encours', 'marque'])
  })
})
