import { mkdtempSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Game, Settings } from '@shared/types'
import { backupSaves, cleanRoots, detectSaveRoots, diskProbe, listSaveFiles, listVersions, restoreVersion, saveKey, SaveService, type RegistryOps, type SaveEnv } from './gameSaves'

let root: string
let env: SaveEnv

const file = async (path: string, content = 'x') => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

/** Registre en mémoire : clé → contenu exporté. */
function fakeRegistry(keys: Record<string, string> = {}): RegistryOps & { imported: string[] } {
  const imported: string[] = []
  return {
    imported,
    exists: async (k) => k in keys,
    export: async (k) => (k in keys ? Buffer.from(keys[k]) : null),
    import: async (f) => void imported.push(await readFile(f, 'utf8'))
  }
}

const game = (patch: Partial<Game> = {}): Game => ({
  id: '12345678-aaaa-bbbb-cccc-000000000000',
  folder: join(root, 'Jeux', 'Mon Jeu'),
  exe: 'MonJeu.exe',
  args: '',
  cwd: '',
  runAsAdmin: false,
  watchProcess: '',
  actions: [],
  favorite: false,
  addedAt: 0,
  playtimeSec: 0,
  sessions: [],
  ...patch
})

const detect = (g: Game, reg = fakeRegistry()) => detectSaveRoots(g, env, diskProbe(reg))
const paths = (roots: { path: string }[]) => roots.map((r) => r.path.slice(root.length + 1))

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'appjeux-saves-'))
  const home = join(root, 'home')
  env = {
    documents: join(home, 'Documents'),
    savedGames: join(home, 'Saved Games'),
    appData: join(home, 'AppData', 'Roaming'),
    localAppData: join(home, 'AppData', 'Local'),
    localLow: join(home, 'AppData', 'LocalLow'),
    publicDocuments: join(root, 'Public', 'Documents'),
    steamPath: join(root, 'Steam'),
    edenDirs: [join(home, 'AppData', 'Roaming', 'eden')]
  }
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('saveKey', () => {
  it('compare les noms sans signes, accents ni espaces', () => {
    expect(saveKey('Watch_Dogs® 2')).toBe(saveKey('Watch_Dogs 2'))
    expect(saveKey('Alien: Isolation')).toBe('alienisolation')
    expect(saveKey('Pokémon')).toBe('pokemon')
  })
})

describe('detectSaveRoots', () => {
  it('Unreal : SaveGames et Config du projet lu dans le chemin de l’exécutable', async () => {
    const g = game({ exe: 'Pacific Drive\\PenDriverPro\\Binaries\\Win64\\PenDriverPro-Win64-Shipping.exe' })
    await file(join(env.localAppData, 'PenDriverPro', 'Saved', 'SaveGames', 'slot1.sav'))
    await file(join(env.localAppData, 'PenDriverPro', 'Saved', 'Config', 'Windows', 'GameUserSettings.ini'))
    await file(join(env.localAppData, 'PenDriverPro', 'Saved', 'Logs', 'PenDriverPro.log'))
    expect(paths(await detect(g))).toEqual(['home\\AppData\\Local\\PenDriverPro\\Saved\\SaveGames', 'home\\AppData\\Local\\PenDriverPro\\Saved\\Config'])
  })

  it('Unreal : SaveGames un niveau plus bas (compte), et rien pour un jeu en ligne sans SaveGames', async () => {
    const days = game({ exe: 'BendGame\\Binaries\\Win64\\DaysGone.exe' })
    await file(join(env.localAppData, 'BendGame', 'Saved', '76561199526516683', 'SaveGames', 'a.sav'))
    expect(paths(await detect(days))).toEqual(['home\\AppData\\Local\\BendGame\\Saved\\76561199526516683\\SaveGames'])

    const online = game({ id: 'ffffffff-0000', folder: join(root, 'Riot', 'VALORANT', 'live'), exe: 'VALORANT.exe' })
    await mkdir(join(online.folder, 'ShooterGame', 'Binaries', 'Win64'), { recursive: true })
    await file(join(env.localAppData, 'ShooterGame', 'Saved', 'Config', 'Windows', 'GameUserSettings.ini'))
    expect(await detect(online)).toEqual([])
  })

  it('Unity : dossier LocalLow de l’éditeur et clé du registre (PlayerPrefs)', async () => {
    const g = game({ folder: join(root, 'Jeux', 'Hollow Knight'), exe: 'hollow_knight.exe' })
    await file(join(g.folder, 'hollow_knight_Data', 'app.info'), 'Team Cherry\nHollow Knight')
    await file(join(env.localLow, 'Team Cherry', 'Hollow Knight', 'user1.dat'))
    const roots = await detect(g, fakeRegistry({ 'HKCU\\Software\\Team Cherry\\Hollow Knight': 'REG' }))
    expect(roots.map((r) => [r.kind, r.how])).toEqual([
      ['folder', 'unity'],
      ['registry', 'unity']
    ])
    expect(roots[1].path).toBe('HKCU\\Software\\Team Cherry\\Hollow Knight')
  })

  it('émulateurs Steam et Steam Cloud, par numéro Steam', async () => {
    const g = game({ fiche: { steamAppId: 2200780 } as Game['fiche'] })
    await file(join(env.appData, 'GSE Saves', '2200780', 'remote', 'save.dat'))
    await file(join(env.publicDocuments, 'OnlineFix', '2200780', 'Stats', 'a.bin'))
    await file(join(env.appData, 'GSE Saves', '999', 'autre.dat'))
    await file(join(env.steamPath!, 'userdata', '1140960911', '2200780', 'remote', 's.sav'))
    expect(paths(await detect(g))).toEqual([
      'home\\AppData\\Roaming\\GSE Saves\\2200780',
      'Public\\Documents\\OnlineFix\\2200780',
      'Steam\\userdata\\1140960911\\2200780'
    ])
  })

  it('dossiers au nom du jeu, directement ou sous un éditeur, jamais le dossier d’installation', async () => {
    const alien = game({ folder: join(env.documents, 'Jeux', 'Alien Isolation'), exe: 'AI.exe', fiche: { title: 'Alien: Isolation' } as Game['fiche'] })
    await file(join(env.documents, 'My Games', 'Alien Isolation', 'Saves', 'a.sav'))
    await mkdir(alien.folder, { recursive: true })
    expect(paths(await detect(alien))).toEqual(['home\\Documents\\My Games\\Alien Isolation'])

    const jc2 = game({ id: '22222222', folder: join(root, 'Jeux', 'Just Cause 2'), exe: 'JustCause2.exe' })
    await file(join(env.documents, 'Square Enix', 'Just Cause 2', 'Saves', 'a.sav'))
    expect(paths(await detect(jc2))).toEqual(['home\\Documents\\Square Enix\\Just Cause 2'])
  })

  it('Minecraft : seulement le dossier des mondes', async () => {
    const g = game({ folder: join(root, 'XboxGames', 'Minecraft Launcher', 'Content'), exe: 'Minecraft.exe' })
    await file(join(env.appData, '.minecraft', 'saves', 'Monde', 'level.dat'))
    await file(join(env.appData, '.minecraft', 'versions', '1.21', 'client.jar'))
    expect(paths(await detect(g))).toEqual(['home\\AppData\\Roaming\\.minecraft\\saves'])
  })

  it('dossier « Saves » du dossier d’installation', async () => {
    const g = game({ folder: join(root, 'Jeux', 'Celeste'), exe: 'Celeste.exe' })
    await file(join(g.folder, 'Saves', '0.celeste'))
    expect(paths(await detect(g))).toEqual(['Jeux\\Celeste\\Saves'])
  })

  it('jeux Switch : sauvegardes d’Eden de chaque profil', async () => {
    const g = game({ folder: join(root, 'Roms'), exe: '', emulation: { system: 'switch', emulatorId: 'eden', file: join(root, 'Roms', 'mk8.nsp'), format: 'nsp', titleId: '0100152000022000' } })
    const saves = join(env.edenDirs[0], 'nand', 'user', 'save', '0000000000000000')
    await file(join(saves, '6BA5BE751B1F5A567D56572BC9BB56F2', '0100152000022000', 'save.dat'))
    await file(join(saves, '6BA5BE751B1F5A567D56572BC9BB56F2', '0100000000010000', 'save.dat'))
    expect(paths(await detect(g))).toEqual(['home\\AppData\\Roaming\\eden\\nand\\user\\save\\0000000000000000\\6BA5BE751B1F5A567D56572BC9BB56F2\\0100152000022000'])
  })

  it('dossiers ajoutés à la main, emplacements retirés, emplacements rangés dans un autre', async () => {
    const g = game({ folder: join(root, 'Jeux', 'Celeste'), exe: 'Celeste.exe', saveFolders: [join(root, 'Ailleurs')], saveIgnored: [join(root, 'Jeux', 'Celeste', 'Saves')] })
    await file(join(g.folder, 'Saves', '0.celeste'))
    expect(paths(await detect(g))).toEqual(['Ailleurs'])
    expect(cleanRoots([{ path: 'C:\\A\\B', kind: 'folder', how: 'name' }, { path: 'C:\\A', kind: 'folder', how: 'name' }], []).map((r) => r.path)).toEqual(['C:\\A'])
  })
})

describe('listSaveFiles', () => {
  it('laisse de côté journaux, caches, clips et contenus téléchargés', async () => {
    const dir = join(root, 'save')
    for (const f of ['user1.dat', 'Player.log', 'output_log.txt', 'Logs\\a.txt', 'videos\\clips\\c.clip', 'DlcItems\\x.dlc', 'shader_cache.bin', 'Sub\\slot.sav']) await file(join(dir, f))
    expect((await listSaveFiles(dir)).files.map((f) => f.rel).sort()).toEqual(['Sub\\slot.sav', 'user1.dat'])
  })
})

describe('backupSaves et restoreVersion', () => {
  const store = () => join(root, 'copies')

  it('nouvelle version seulement si quelque chose a changé, les plus récentes gardées', async () => {
    const g = game()
    const dir = join(root, 'save')
    await file(join(dir, 'slot.sav'), 'v1')
    const roots = [{ path: dir, kind: 'folder' as const, how: 'manual' as const }]
    const reg = fakeRegistry()
    const first = await backupSaves({ game: g, roots, store: store(), keep: 2, reason: 'manual', reg, now: Date.UTC(2026, 11, 21, 10) })
    expect(first.status).toBe('saved')
    expect(first.version).toMatchObject({ files: 1, bytes: 2, reason: 'manual' })
    expect((await backupSaves({ game: g, roots, store: store(), keep: 2, reason: 'auto', reg })).status).toBe('unchanged')

    for (const [i, t] of [11, 12].entries()) {
      await writeFile(join(dir, 'slot.sav'), `v${i + 2}`)
      await utimes(join(dir, 'slot.sav'), new Date(), new Date(Date.UTC(2026, 11, 21, t)))
      expect((await backupSaves({ game: g, roots, store: store(), keep: 2, reason: 'session', reg, now: Date.UTC(2026, 11, 21, t) })).status).toBe('saved')
    }
    const gameDir = join(store(), (await readdir(store()))[0])
    expect((await readdir(store()))[0]).toBe('Mon Jeu [12345678]')
    const versions = await listVersions(gameDir)
    expect(versions).toHaveLength(2)
    expect(await readFile(join(gameDir, versions[1].id, 'r0', 'slot.sav'), 'utf8')).toBe('v2')
  })

  it('rien à sauvegarder : dossiers vides ou absents', async () => {
    const r = await backupSaves({ game: game(), roots: [{ path: join(root, 'absent'), kind: 'folder', how: 'name' }], store: store(), keep: 5, reason: 'auto', reg: fakeRegistry() })
    expect(r.status).toBe('none')
  })

  it('remet les fichiers et la clé du registre d’une version', async () => {
    const g = game()
    const dir = join(root, 'save')
    await file(join(dir, 'Profils', 'slot.sav'), 'bonne partie')
    const key = 'HKCU\\Software\\Studio\\Jeu'
    const reg = fakeRegistry({ [key]: 'REG v1' })
    const roots = [
      { path: dir, kind: 'folder' as const, how: 'manual' as const },
      { path: key, kind: 'registry' as const, how: 'unity' as const }
    ]
    const saved = await backupSaves({ game: g, roots, store: store(), keep: 5, reason: 'manual', reg })
    await writeFile(join(dir, 'Profils', 'slot.sav'), 'partie abîmée')
    const gameDir = join(store(), (await readdir(store()))[0])
    expect(await restoreVersion(gameDir, saved.version!.id, reg)).toEqual({ files: 2 })
    expect(await readFile(join(dir, 'Profils', 'slot.sav'), 'utf8')).toBe('bonne partie')
    expect(reg.imported).toEqual(['REG v1'])
    await expect(restoreVersion(gameDir, '..\\..\\ailleurs', reg)).rejects.toThrow('Version inconnue')
  })
})

describe('SaveService', () => {
  const setup = (patch: Partial<Settings> = {}, running: { gameId: string } | null = null) => {
    const g = game({ saveFolders: [join(root, 'save')] })
    const library = { games: [g], settings: { savesKeep: 2, ...patch } as Settings, running, game: () => g }
    const service = new SaveService({ library, env: async () => env, defaultFolder: join(root, 'copies'), reg: fakeRegistry() })
    return { g, service }
  }

  it('restaure même la plus vieille version gardée, après avoir copié la partie actuelle', async () => {
    const { g, service } = setup()
    const slot = join(root, 'save', 'slot.sav')
    const versions: string[] = []
    for (const [i, content] of ['ancienne', 'récente'].entries()) {
      await file(slot, content)
      await utimes(slot, new Date(), new Date(Date.UTC(2026, 11, 20 + i)))
      versions.push((await service.backup(g.id, 'manual')).version!.id)
      await new Promise((r) => setTimeout(r, 1100))
    }
    await file(slot, 'actuelle')
    await service.restore(g.id, versions[0])
    expect(await readFile(slot, 'utf8')).toBe('ancienne')
    const info = await service.info(g.id)
    expect(info.versions.map((v) => v.reason)).toEqual(['before-restore', 'manual', 'manual'])
    expect(info.roots).toMatchObject([{ how: 'manual', files: 1 }])
    expect(await service.summary()).toMatchObject({ games: 1, versions: 3 })
  }, 10_000)

  it('ne touche pas aux sauvegardes d’un jeu en cours', async () => {
    const { g, service } = setup({}, { gameId: '12345678-aaaa-bbbb-cccc-000000000000' })
    await file(join(root, 'save', 'slot.sav'))
    expect(await service.backup(g.id, 'auto')).toEqual({ status: 'running' })
    await expect(service.restore(g.id, '2026-12-21 10-00-00')).rejects.toThrow('Ferme le jeu')
  })
})
