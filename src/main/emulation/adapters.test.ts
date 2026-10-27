import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { detectInstallation, eden, validateExecutable } from './adapters'
import { put } from './testFiles'

let dir = ''
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'appjeux-emu-'))))
afterAll(() => rm(dir, { recursive: true, force: true }))

/** Programme Windows minimal : en-tête MZ qui pointe vers une signature PE. */
function fakeExe(): Buffer {
  const b = Buffer.alloc(0x100)
  b.write('MZ', 0, 'latin1')
  b.writeUInt32LE(0x80, 0x3c)
  b.write('PE\0\0', 0x80, 'latin1')
  return b
}

describe('Eden : ligne de commande', () => {
  it('passe -f et -g puis le chemin entier comme un seul argument (espaces, accents)', () => {
    const game = 'D:\\Mes Jeux\\Switch\\Pokémon Écarlate [0100A3D008C5C000].xci'
    const cmd = eden.buildLaunchCommand('C:\\Emulation\\Eden\\eden.exe', game, { fullscreen: true })
    expect(cmd).toEqual({ executable: 'C:\\Emulation\\Eden\\eden.exe', args: ['-f', '-g', game], cwd: 'C:\\Emulation\\Eden' })
  })

  it('sans plein écran, pas de -f', () => {
    expect(eden.buildLaunchCommand('C:\\Eden\\eden.exe', 'C:\\j.nsp', { fullscreen: false }).args).toEqual(['-g', 'C:\\j.nsp'])
  })
})

describe('Eden : titre de la fenêtre', () => {
  it('en jeu : nom et version (titre réel d’Eden 0.2.1)', () => {
    expect(eden.gameFromWindowTitle('Eden | v0.2.1 | Clang 22.1.4 | Captain Toad: Treasure Tracker (32-bit) | 1.0.0 | AMD')).toEqual({ name: 'Captain Toad: Treasure Tracker', version: '1.0.0' })
  })

  it('liste des jeux, fenêtre vide ou autre programme : pas de jeu', () => {
    expect(eden.gameFromWindowTitle('Eden | v0.2.1 | Clang 22.1.4')).toBeNull()
    expect(eden.gameFromWindowTitle('')).toBeNull()
    expect(eden.gameFromWindowTitle('Firefox | a | b | c')).toBeNull()
  })
})

describe('Exécutable de l’émulateur', () => {
  it('accepte un programme Windows nommé eden.exe', async () => {
    expect(await validateExecutable(eden, await put(join(dir, 'ok', 'eden.exe'), fakeExe()))).toBeNull()
  })

  it('refuse un fichier absent, mal nommé ou qui n’est pas un programme', async () => {
    expect(await validateExecutable(eden, join(dir, 'absent', 'eden.exe'))).toMatch(/introuvable/)
    expect(await validateExecutable(eden, await put(join(dir, 'autre', 'yuzu.exe'), fakeExe()))).toMatch(/pas l’exécutable/)
    expect(await validateExecutable(eden, await put(join(dir, 'texte', 'eden.exe'), 'echo bonjour'))).toMatch(/pas un programme/)
    expect(await validateExecutable(eden, dir)).toMatch(/pas un fichier/)
  })

  it('détecte Eden dans un emplacement courant, sans recherche récursive', async () => {
    // Emplacements du dossier de test seulement (un vrai Eden installé sur ce PC serait trouvé avant).
    const local = { ...eden, candidatePaths: (env: NodeJS.ProcessEnv) => eden.candidatePaths(env).filter((p) => p.startsWith(dir)) }
    await put(join(dir, 'profil', 'Emulation', 'Eden', 'eden.exe'), fakeExe())
    expect(await detectInstallation(local, { USERPROFILE: join(dir, 'profil') })).toBe(join(dir, 'profil', 'Emulation', 'Eden', 'eden.exe'))
    // Rangé plus profond : non trouvé (pas de parcours du disque).
    await put(join(dir, 'profil2', 'Emulation', 'Sous', 'Eden', 'eden.exe'), fakeExe())
    expect(await detectInstallation(local, { USERPROFILE: join(dir, 'profil2') })).toBeNull()
  })
})
