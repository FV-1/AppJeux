import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), find: vi.fn() }))
vi.mock('./store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {} }))
vi.mock('./sources', () => ({ findMatch: mocks.find }))
import { Library } from './library'
let folder: string
beforeEach(() => {
  vi.clearAllMocks()
  folder = mkdtempSync(join(tmpdir(), 'appjeux-library-import-'))
  mocks.load.mockReturnValue({ games: [], candidates: [], collections: [], settings: {} })
  mocks.find.mockResolvedValue({ confidence: 0 })
})
afterEach(() => { if (folder.startsWith(join(tmpdir(), 'appjeux-library-import-'))) rmSync(folder, { recursive: true, force: true }) })
describe('Ajout automatique à la Bibliothèque', () => {
  it('choisit le jeu et ignore l’installateur, puis évite les doublons', async () => {
    mkdirSync(join(folder, 'Demo', 'bin'), { recursive: true })
    writeFileSync(join(folder, 'Demo', 'bin', 'Demo.exe'), 'game')
    writeFileSync(join(folder, 'setup.exe'), 'installer')
    const library = new Library()
    const result = await library.importDownloaded(folder, 'Demo')
    expect(result.gameId).toBeTruthy(); expect(library.games[0].exe).toContain('Demo.exe')
    expect(library.games[0].customName).toBe('Demo')
    await library.importDownloaded(folder, 'Demo')
    expect(library.games).toHaveLength(1)
    await vi.waitFor(() => expect(library.games[0].sizeBytes).toBeGreaterThan(0))
  })
  it('n’ajoute pas une archive qui ne contient qu’un installateur', async () => {
    writeFileSync(join(folder, 'setup.exe'), 'installer')
    writeFileSync(join(folder, 'unins000.exe'), 'uninstaller')
    const library = new Library(), result = await library.importDownloaded(folder, 'Demo')
    expect(result.gameId).toBeUndefined(); expect(library.games).toHaveLength(0)
    expect(result.message).toContain('installateur')
  })
  it('prend l’exécutable indiqué par le catalogue, même nommé Setup.exe', async () => {
    mkdirSync(join(folder, 'The Escapists'))
    writeFileSync(join(folder, 'The Escapists', 'Setup.exe'), 'game')
    writeFileSync(join(folder, 'The Escapists', 'TheEscapists.exe'), 'other')
    const library = new Library(), result = await library.importDownloaded(folder, 'The Escapists', [], 'Setup.exe')
    expect(result.gameId).toBeTruthy(); expect(library.games[0].exe).toBe(join('The Escapists', 'Setup.exe'))
  })
  it('remet les chemins à plat en conservant la fiche, les actions et l’historique', async () => {
    const library = new Library()
    mkdirSync(join(folder, 'bin'))
    writeFileSync(join(folder, 'bin', 'Demo.exe'), 'game')
    const previous = join(folder, 'contenu', 'Demo Game')
    const game = { id: 'old-id', folder, exe: 'contenu/Demo Game/bin/Demo.exe', cwd: 'contenu/Demo Game/bin', actions: [{ id: 'config', exe: 'contenu/Demo Game/config.exe', label: 'Config', args: '' }], playtimeSec: 100, sessions: [{ start: 1, end: 101 }], notes: 'Progression', fiche: { title: 'Demo Game' } }
    mocks.load.mockReturnValue({ games: [game], candidates: [], collections: [], settings: {} })
    const existing = new Library()
    await existing.relocateDownloaded(folder, previous)
    expect(existing.games[0]).toMatchObject({ id: 'old-id', folder, playtimeSec: 100, notes: 'Progression', fiche: { title: 'Demo Game' } })
    expect(existing.games[0].exe).toBe(join('bin', 'Demo.exe'))
    expect(existing.games[0].cwd).toBe(join(folder, 'bin'))
    expect(existing.games[0].actions[0].exe).toBe(join(folder, 'config.exe'))
    expect((await existing.importDownloaded(folder, 'Demo Game')).gameId).toBe('old-id')
    expect(existing.games).toHaveLength(1)
    expect(library.games).toHaveLength(0)
  })
})
