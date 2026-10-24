import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }))
vi.mock('./store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {} }))
vi.mock('./sources', () => ({}))
import { Library } from './library'

const game = (id: string) => ({ id, folder: `C:\\Jeux\\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [] })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.load.mockReturnValue({ games: [game('a'), game('b')], candidates: [], collections: [], settings: {} })
})

describe('Compatibilité manette par jeu', () => {
  it('mémorise le mode du seul jeu modifié', () => {
    const library = new Library()
    library.updateGame('a', { controllerMode: 'xinput' })
    expect(library.game('a').controllerMode).toBe('xinput')
    expect(library.game('b').controllerMode).toBeUndefined()
    expect(mocks.save).toHaveBeenCalled()
  })
  it('revient au mode automatique et refuse un mode inconnu', () => {
    const library = new Library()
    library.updateGame('a', { controllerMode: 'native' })
    library.updateGame('a', { controllerMode: undefined })
    expect(library.game('a').controllerMode).toBeUndefined()
    expect(() => library.updateGame('a', { controllerMode: 'turbo' as never })).toThrow('Mode de manette inconnu')
  })
})
