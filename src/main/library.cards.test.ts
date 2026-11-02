import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }))
vi.mock('./store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {} }))
vi.mock('./sources', () => ({}))
import { Library } from './library'

const game = (id: string) => ({ id, folder: `C:\Jeux\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [] })

beforeEach(() => vi.clearAllMocks())

describe('Cartes dans la Bibliothèque', () => {
  it('une partie d’une heure donne un Booster du jeu, annoncé dans l’état', () => {
    mocks.load.mockReturnValue({ games: [game('a')], candidates: [], collections: [], settings: {} })
    const library = new Library()
    const start = library.cards().enabledAt + 1000
    library.sessionStarted('a', start)
    library.sessionEnded('a', start, start + 3_600_000)
    expect(library.cards().packs).toMatchObject([{ gameId: 'a', reason: 'playtime' }])
    expect(library.snapshot().cards).toMatchObject({ pending: 1, daily: true })
    expect(mocks.save.mock.calls.at(-1)?.[0].cards.packs).toHaveLength(1)
  })

  it('désactivées : rien n’est donné ni annoncé, la collection est gardée', () => {
    mocks.load.mockReturnValue({ games: [game('a')], candidates: [], collections: [], settings: { cardsEnabled: false }, cards: { enabledAt: 0, dust: 7, opened: 0, packs: [], owned: {}, series: {}, playPacks: {}, milestones: [] } })
    const library = new Library()
    library.sessionStarted('a', 1000)
    library.sessionEnded('a', 1000, 1000 + 3_600_000)
    expect(library.snapshot().cards).toBeUndefined()
    expect(mocks.save.mock.calls.at(-1)?.[0].cards).toMatchObject({ dust: 7, packs: [] })
  })

  it('désactivées puis réactivées : la partie jouée entre les deux ne rapporte rien', () => {
    mocks.load.mockReturnValue({ games: [game('a')], candidates: [], collections: [], settings: {}, cards: { enabledAt: 1, dust: 0, opened: 0, packs: [], owned: {}, series: {}, playPacks: {}, milestones: [] } })
    const library = new Library()
    const now = Date.now()
    vi.useFakeTimers({ now })
    library.updateSettings({ cardsEnabled: false })
    library.sessionStarted('a', now)
    library.sessionEnded('a', now, now + 3_600_000)
    vi.setSystemTime(now + 3_600_000)
    library.updateSettings({ cardsEnabled: true })
    vi.useRealTimers()
    expect(library.cards().pauses).toEqual([{ from: now, to: now + 3_600_000 }])
    expect(library.cards().packs).toEqual([])
  })
})
