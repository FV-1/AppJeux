import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), removeImages: vi.fn(async () => undefined) }))
vi.mock('./store', () => ({
  loadData: mocks.load,
  saveData: mocks.save,
  saveNow: async () => {},
  serialize: (d: unknown) => JSON.stringify(d),
  fromRaw: (raw: { games?: unknown[] }) => {
    if (!Array.isArray(raw?.games)) throw new Error('pas une bibliothèque')
    return { version: 1, collections: [], candidates: [], settings: {}, ...raw }
  }
}))
vi.mock('./sources', () => ({}))
vi.mock('./images', () => ({ removeGameImages: mocks.removeImages }))
vi.mock('./coverTheme', () => ({ forgetAnalysis: async () => undefined }))
import { Library } from './library'

const game = (id: string, extra = {}) => ({ id, folder: `C:\\Jeux\\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [], ...extra })
const data = (settings = {}) => ({ games: [game('a'), game('b', { platform: 'steam', platformId: '1' }), game('c')], candidates: [], collections: [], settings: { ignored: [], ...settings } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('Parties', () => {
  it('ne compte pas une partie plus courte que la durée minimale', () => {
    mocks.load.mockReturnValue(data({ minSessionSec: 60 }))
    const library = new Library()
    library.sessionStarted('a', 0)
    expect(library.sessionEnded('a', 0, 30_000)).toBe(false)
    expect(library.game('a').sessions).toEqual([])
    library.sessionStarted('a', 100_000)
    expect(library.sessionEnded('a', 100_000, 200_000)).toBe(true)
    expect(library.game('a').playtimeSec).toBe(100)
  })

  it('coupe la partie autour d’une veille sans compter la pause', () => {
    mocks.load.mockReturnValue(data({ minSessionSec: 60 }))
    const library = new Library()
    library.sessionStarted('a', 0)
    library.sessionPaused(600_000, 8 * 3600_000)
    // Le chronomètre affiché est décalé de la durée de la veille.
    expect(library.running?.startedAt).toBe(8 * 3600_000 - 600_000)
    // Dernière portion courte : comptée quand même, la partie entière dépasse la durée minimale.
    expect(library.sessionEnded('a', 0, 8 * 3600_000 + 20_000)).toBe(true)
    expect(library.game('a').sessions).toEqual([
      { start: 0, end: 600_000 },
      { start: 8 * 3600_000, end: 8 * 3600_000 + 20_000 }
    ])
    expect(library.game('a').playtimeSec).toBe(620)
  })
})

describe('Statut et note', () => {
  it('« Terminé » et « 100 % » marquent le jeu fini, avec la date', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.updateGame('a', { status: 'completed', rating: 4 })
    expect(library.game('a')).toMatchObject({ status: 'completed', finished: true, rating: 4 })
    expect(library.game('a').finishedAt).toBeGreaterThan(0)
    library.updateGame('a', { status: 'dropped', rating: 0 })
    expect(library.game('a')).toMatchObject({ status: 'dropped', finished: undefined, finishedAt: undefined, rating: undefined })
    library.updateGame('a', { finished: true })
    expect(library.game('a').status).toBe('finished')
    expect(() => library.updateGame('a', { rating: 9 })).toThrow()
  })

  it('modifie plusieurs jeux d’un coup', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.batchGames(['a', 'c'], { favorite: true, addCollection: 'k', status: 'todo' })
    expect(library.games.filter((g) => g.favorite).map((g) => g.id)).toEqual(['a', 'c'])
    expect(library.game('c').collectionIds).toEqual(['k'])
    library.batchGames(['c'], { removeCollection: 'k' })
    expect(library.game('c').collectionIds).toEqual([])
  })
})

describe('Retrait annulable', () => {
  it('remet les jeux retirés à leur place et retire le jeu Steam des ignorés', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.removeGames(['b', 'c'])
    expect(library.games.map((g) => g.id)).toEqual(['a'])
    expect(library.settings.ignored).toEqual(['C:\\Jeux\\b'])
    expect(library.restoreRemoved()).toBe(2)
    expect(library.games.map((g) => g.id)).toEqual(['a', 'b', 'c'])
    expect(library.settings.ignored).toEqual([])
    expect(mocks.removeImages).not.toHaveBeenCalled()
  })

  it('supprime les images une fois le délai passé', async () => {
    vi.useFakeTimers()
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.removeGame('a')
    await vi.advanceTimersByTimeAsync(Library.UNDO_MS + 10)
    expect(mocks.removeImages).toHaveBeenCalledWith('a')
    expect(library.restoreRemoved()).toBe(0)
  })
})

describe('Export et import', () => {
  it('garde les clés du PC absentes de l’export', () => {
    mocks.load.mockReturnValue(data({ steamApiKey: 'CLE', libraryFolders: [] }))
    const library = new Library()
    const exported = JSON.parse(library.exportData())
    expect(exported.games).toHaveLength(3)
    library.importData(JSON.stringify({ games: [game('z')], settings: { steamApiKey: '' } }))
    expect(library.games.map((g) => g.id)).toEqual(['z'])
    expect(library.settings.steamApiKey).toBe('CLE')
    expect(() => library.importData('{"foo":1}')).toThrow()
  })
})

describe('Collections automatiques', () => {
  it('enregistre les règles sans les familles vides', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    const id = library.createCollection('Courts', { sel: { state: ['Jamais joués'], genre: [] }, q: '  ' })
    expect(library.snapshot().collections.find((c) => c.id === id)?.rules).toEqual({ sel: { state: ['Jamais joués'] } })
  })
})
