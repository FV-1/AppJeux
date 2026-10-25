import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }))
vi.mock('./store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {} }))
vi.mock('./sources', () => ({}))
import { Library } from './library'

const game = (id: string) => ({ id, folder: `C:\Jeux\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [] })
const data = (activeSession?: unknown) => ({ games: [game('a')], candidates: [], collections: [], settings: {}, activeSession })

beforeEach(() => vi.clearAllMocks())

describe('Partie en cours enregistrée', () => {
  it('récupère au démarrage une partie restée ouverte, jusqu’au dernier passage', () => {
    mocks.load.mockReturnValue(data({ gameId: 'a', startedAt: 1_000, lastSeenAt: 3_601_000 }))
    const library = new Library()
    expect(library.game('a').playtimeSec).toBe(3600)
    expect(library.game('a').sessions).toEqual([{ start: 1_000, end: 3_601_000 }])
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toBeUndefined()
  })

  it('ne compte rien si le jeu n’a jamais été vu', () => {
    mocks.load.mockReturnValue(data({ gameId: 'a', startedAt: 1_000, lastSeenAt: 1_000 }))
    expect(new Library().game('a').sessions).toEqual([])
  })

  it('réenregistre la partie au plus une fois par minute et l’efface à la fin', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.sessionStarted('a', 0)
    const saves = mocks.save.mock.calls.length
    library.sessionAlive(30_000)
    expect(mocks.save.mock.calls.length).toBe(saves)
    library.sessionAlive(65_000)
    expect(mocks.save.mock.calls.length).toBe(saves + 1)
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toEqual({ gameId: 'a', startedAt: 0, lastSeenAt: 65_000 })
    library.sessionEnded('a', 0, 70_000)
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toBeUndefined()
    expect(library.game('a').playtimeSec).toBe(70)
  })
})
