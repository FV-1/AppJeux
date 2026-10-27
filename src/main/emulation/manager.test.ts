import { EventEmitter } from 'node:events'
import { mkdtemp, rename, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmulationSettings } from '@shared/types'

const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), findMatch: vi.fn(async () => ({ match: undefined, alternatives: [], confidence: 0 })) }))
vi.mock('../store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {}, fromRaw: (x: unknown) => x, serialize: () => '' }))
vi.mock('../sources', () => ({ findMatch: mocks.findMatch, IGDB_PLATFORMS: { switch: [130] } }))
vi.mock('../windows', () => ({ listProcesses: async () => [], powershell: vi.fn() }))
const { Library } = await import('../library')
const { EmulationManager, EmuSession } = await import('./manager')
const { cnmt, pfs0, put, xci } = await import('./testFiles')

let dir = ''
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'appjeux-manager-'))))
afterAll(() => rm(dir, { recursive: true, force: true }))

const nsp = (type: 'Application' | 'Patch' | 'AddOnContent', id: string) => pfs0([{ name: 'a.cnmt.xml', data: cnmt(type, id) }, { name: 'b.nca', data: Buffer.alloc(16) }])

function setup(emulation: Partial<EmulationSettings> = {}, games: unknown[] = []) {
  mocks.load.mockReturnValue({
    games,
    candidates: [],
    collections: [],
    settings: { ignored: [], emulation: { emulators: {}, folders: [], recursive: true, scanOnStart: false, fullscreen: true, closeAfterGame: true, ...emulation } }
  })
  const library = new Library()
  const log = vi.fn()
  const manager = new EmulationManager({ library, log })
  return { library, manager, log }
}

beforeEach(() => vi.clearAllMocks())

describe('Scan des dossiers de jeux émulés', () => {
  it('ajoute NSP et XCI de plusieurs dossiers, ignore les autres formats, mises à jour et DLC', async () => {
    const a = join(dir, 'scan1', 'A')
    const b = join(dir, 'scan1', 'B dossier é')
    await put(join(a, 'Jeu Un [0100000000010000].nsp'), nsp('Application', '0100000000010000'))
    await put(join(a, 'Jeu Un MAJ.nsp'), nsp('Patch', '0100000000010800'))
    await put(join(a, 'Jeu Un DLC.nsp'), nsp('AddOnContent', '0100000000011001'))
    await put(join(a, 'notes.txt'), 'rien')
    await put(join(b, 'sous', 'Jeu Deux [0100000000020000].xci'), xci())
    const { library, manager } = setup({ folders: [{ path: a, system: 'switch' }, { path: b, system: 'switch' }] })
    const r = await manager.scan()
    expect(r).toMatchObject({ files: 4, added: 2, known: 0, relinked: 0 })
    expect(r.extras.map((e) => e.content).sort()).toEqual(['dlc', 'update'])
    expect(library.games.map((g) => g.customName).sort()).toEqual(['Jeu Deux', 'Jeu Un'])
    const g = library.games.find((x) => x.customName === 'Jeu Un')!
    expect(g.emulation).toMatchObject({ system: 'switch', emulatorId: 'eden', format: 'nsp', titleId: '0100000000010000' })
    expect(g.folder).toBe(a)
    // Second Scan : rien de nouveau, rien de dupliqué.
    expect(await manager.scan()).toMatchObject({ added: 0, known: 2 })
    expect(library.games).toHaveLength(2)
  })

  it('sans récursivité, les sous-dossiers ne sont pas parcourus', async () => {
    const root = join(dir, 'flat')
    await put(join(root, 'sous', 'Profond [0100000000030000].xci'), xci())
    const { manager } = setup({ folders: [{ path: root, system: 'switch' }], recursive: false })
    expect((await manager.scan()).files).toBe(0)
  })

  it('signale un doublon (même identifiant de titre) sans l’ajouter, et un dossier inaccessible', async () => {
    const root = join(dir, 'dup')
    await put(join(root, 'Jeu [0100000000040000].nsp'), nsp('Application', '0100000000040000'))
    await put(join(root, 'Jeu copie [0100000000040000].xci'), xci())
    const { library, manager } = setup({ folders: [{ path: root, system: 'switch' }, { path: join(dir, 'nexiste-pas'), system: 'switch' }] })
    const r = await manager.scan()
    expect(r.added).toBe(1)
    expect(library.games).toHaveLength(1)
    expect(r.problems.map((p) => p.message).join('\n')).toMatch(/Doublon/)
    expect(r.problems.map((p) => p.message).join('\n')).toMatch(/inaccessible/)
  })

  it('retrouve un jeu déplacé : même entrée, sessions et favori gardés', async () => {
    const root = join(dir, 'move')
    const before = await put(join(root, 'avant', 'Jeu [0100000000050000].nsp'), nsp('Application', '0100000000050000'))
    const { library, manager } = setup({ folders: [{ path: root, system: 'switch' }] })
    await manager.scan()
    const id = library.games[0].id
    library.updateGame(id, { favorite: true })
    await put(join(root, 'apres', '.keep'), '')
    await rename(before, join(root, 'apres', 'Jeu renommé [0100000000050000].nsp'))
    library.refreshMissing()
    expect(library.game(id).missing).toBe(true)
    const r = await manager.scan()
    expect(r).toMatchObject({ added: 0, relinked: 1 })
    expect(library.games).toHaveLength(1)
    expect(library.game(id)).toMatchObject({ favorite: true, missing: false, folder: join(root, 'apres') })
  })

  it('un fichier retiré de la bibliothèque n’est pas réimporté, et n’est jamais supprimé', async () => {
    const root = join(dir, 'removed')
    const file = await put(join(root, 'Jeu [0100000000060000].nsp'), nsp('Application', '0100000000060000'))
    const { library, manager } = setup({ folders: [{ path: root, system: 'switch' }] })
    await manager.scan()
    library.removeGame(library.games[0].id)
    expect(library.settings.ignored).toContain(file)
    expect((await manager.scan()).added).toBe(0)
    const { existsSync } = await import('node:fs')
    expect(existsSync(file)).toBe(true)
  })

  it('un fichier corrompu est signalé sans arrêter le Scan', async () => {
    const root = join(dir, 'corrupt')
    await put(join(root, 'casse.nsp'), Buffer.alloc(0x400, 7))
    await put(join(root, 'Bon [0100000000070000].xci'), xci())
    const { manager } = setup({ folders: [{ path: root, system: 'switch' }] })
    const r = await manager.scan()
    expect(r.added).toBe(1)
    expect(r.problems).toEqual([{ path: join(root, 'casse.nsp'), message: 'Ce fichier n’est pas un NSP valide' }])
  })
})

describe('Ajout manuel', () => {
  it('ajoute un NSP avec le nom corrigé, refuse une mise à jour, renvoie le jeu existant pour un doublon', async () => {
    const file = await put(join(dir, 'manual', 'mario [0100000000080000].nsp'), nsp('Application', '0100000000080000'))
    const upd = await put(join(dir, 'manual', 'maj.nsp'), nsp('Patch', '0100000000080800'))
    const { library, manager } = setup()
    const id = await manager.addManual(file, 'switch', 'Super Mario')
    expect(library.game(id).customName).toBe('Super Mario')
    await expect(manager.addManual(upd, 'switch', 'x')).rejects.toThrow('mise à jour')
    expect(await manager.addManual(file, 'switch', 'Autre nom')).toBe(id)
    expect(library.games).toHaveLength(1)
  })
})

/** Faux processus : `spawn` puis `exit` à la demande. */
function fakeChild(pid = 4242) {
  const child = Object.assign(new EventEmitter(), { pid, unref: vi.fn() })
  return child
}

describe('Lancement', () => {
  it('prépare la commande sans shell, arguments en tableau, et refuse un fichier ou un émulateur absent', async () => {
    const exe = await put(join(dir, 'eden', 'eden.exe'), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(0x3a), Buffer.from([0x80, 0, 0, 0]), Buffer.alloc(0x40), Buffer.from('PE\0\0'), Buffer.alloc(0x40)]))
    const file = await put(join(dir, 'launch', 'Mon Jeu é [0100000000090000].xci'), xci())
    const { library, manager } = setup({ emulators: { eden: exe } })
    const id = await manager.addManual(file, 'switch', 'Mon Jeu')
    const { command } = await manager.prepare(library.game(id))
    expect(command).toEqual({ executable: exe, args: ['-f', '-g', file], cwd: join(dir, 'eden') })

    const spawn = vi.fn(() => {
      const c = fakeChild()
      queueMicrotask(() => c.emit('spawn'))
      return c
    })
    const m2 = new EmulationManager({ library, log: vi.fn(), spawn: spawn as never })
    const session = new EmuSession(id, (await manager.prepare(library.game(id))).adapter)
    await m2.start(session, command)
    expect(spawn).toHaveBeenCalledWith(exe, ['-f', '-g', file], expect.objectContaining({ shell: false, detached: true, cwd: join(dir, 'eden') }))
    expect(session.state).toBe('starting')

    await rm(file)
    library.refreshMissing()
    await expect(manager.prepare(library.game(id))).rejects.toMatchObject({ code: 'missing-file' })

    const none = setup({ emulators: { eden: join(dir, 'absent', 'eden.exe') } })
    const g2 = none.library.addEmulated({ system: 'switch', emulatorId: 'eden', file: join(dir, 'x.xci'), format: 'xci' }, 'X', false)
    // Eden installé sur ce PC pourrait être détecté : seul le message compte ici s'il ne l'est pas.
    const r = await none.manager.prepare(g2).catch((e: Error & { code?: string }) => e)
    if (r instanceof Error) expect(r.message).toMatch(/Eden n'a pas été trouvé|introuvable/)
  })

  it('erreur de démarrage : Session en échec, message compréhensible, détail dans le Journal', async () => {
    const { library, log } = setup()
    const spawn = vi.fn(() => {
      const c = fakeChild()
      queueMicrotask(() => c.emit('error', Object.assign(new Error('spawn EACCES'), { code: 'EACCES' })))
      return c
    })
    const m = new EmulationManager({ library, log, spawn: spawn as never })
    const { eden } = await import('./adapters')
    const session = new EmuSession('x', eden)
    await expect(m.start(session, { executable: 'C:\\eden.exe', args: [], cwd: 'C:\\' })).rejects.toThrow("Impossible de démarrer le jeu avec Eden. Consultez les détails de l'erreur.")
    expect(session.state).toBe('failed')
    expect(log).toHaveBeenCalledWith('error', expect.any(String), expect.objectContaining({ code: 'EACCES' }))
  })

  it('sonde : jeu affiché, retour à la liste des jeux, émulateur fermé', async () => {
    const { library } = setup()
    const { eden } = await import('./adapters')
    const m = new EmulationManager({ library, log: vi.fn() })
    const session = new EmuSession('x', eden)
    session.child = fakeChild(77) as never
    const titles = vi.fn()
    const onVersion = vi.fn()
    const probe = m.probe(session, titles, onVersion)
    titles.mockResolvedValueOnce({ title: 'Eden | v0.2.1 | Clang 22.1.4 | Super Mario Bros. Wonder | 1.0.0 | AMD' })
    expect(await probe()).toBe(true)
    expect(onVersion).toHaveBeenCalledWith('1.0.0')
    titles.mockResolvedValueOnce({ title: 'Eden | v0.2.1 | Clang 22.1.4' })
    expect(await probe()).toBe(false)
    titles.mockResolvedValueOnce(null)
    await expect(probe()).rejects.toThrow()
    titles.mockResolvedValueOnce('gone')
    expect(await probe()).toBe(false)
    session.exited = true
    expect(await probe()).toBe(false)
    expect(titles).toHaveBeenCalledTimes(4)
  })

  it('les transitions de la Session sont contrôlées', async () => {
    const { eden } = await import('./adapters')
    const s = new EmuSession('x', eden)
    expect(s.to('running')).toBe(false)
    expect(s.to('starting')).toBe(true)
    expect(s.to('running')).toBe(true)
    expect(s.to('starting')).toBe(false)
    expect(s.to('stopping')).toBe(true)
    expect(s.to('completed')).toBe(true)
    expect(s.to('failed')).toBe(false)
  })
})
