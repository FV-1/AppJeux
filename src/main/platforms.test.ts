import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { detectByPublisher, exeFromIcon, parseXboxConfig } from './platforms'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'appjeux-platforms-test-')) })
afterEach(() => { if (root.startsWith(join(tmpdir(), 'appjeux-platforms-test-'))) rmSync(root, { recursive: true, force: true }) })

describe('exeFromIcon', () => {
  it('garde l’exécutable du jeu, relatif à son dossier', () => {
    expect(exeFromIcon('"D:\\EA\\FIFA 23\\FIFA23.exe"', 'D:\\EA\\FIFA 23')).toBe('FIFA23.exe')
    expect(exeFromIcon('D:\\Jeu\\bin\\jeu.exe,0', 'D:\\Jeu')).toBe(join('bin', 'jeu.exe'))
  })
  it('écarte une icône hors du dossier ou qui n’est pas un programme', () => {
    expect(exeFromIcon('C:\\ProgramData\\Package Cache\\setup.exe,0', 'D:\\Jeu')).toBeUndefined()
    expect(exeFromIcon('D:\\Jeu\\icone.ico', 'D:\\Jeu')).toBeUndefined()
    expect(exeFromIcon(undefined, 'D:\\Jeu')).toBeUndefined()
  })
})

describe('detectByPublisher', () => {
  it('trouve les jeux de l’éditeur, sans son lanceur ni les copies Steam', async () => {
    const fifa = join(root, 'EA', 'FIFA 23'), steam = join(root, 'SteamLibrary', 'steamapps', 'common', 'ItTakesTwo')
    mkdirSync(fifa, { recursive: true }); mkdirSync(steam, { recursive: true })
    const query = async () => ({
      'HKLM\\...\\{B2A1}': { displayname: 'FIFA 23', publisher: 'Electronic Arts', installlocation: fifa + '\\', displayicon: `"${join(fifa, 'FIFA23.exe')}"` },
      'HKLM\\...\\{10AD}': { displayname: 'It Takes Two', publisher: 'Electronic Arts, Inc.', installlocation: steam },
      'HKLM\\...\\{3bab}': { displayname: 'EA app', publisher: 'Electronic Arts', installlocation: fifa },
      'HKLM\\...\\{AAAA}': { displayname: 'Autre jeu', publisher: 'Autre éditeur', installlocation: fifa },
      'HKLM\\...\\{DEAD}': { displayname: 'Désinstallé', publisher: 'Electronic Arts', installlocation: join(root, 'absent') }
    })
    const games = await detectByPublisher('ea', /^electronic arts/i, /^ea app$/i, query)
    // Les deux vues du Registre renvoient la même entrée : elle n'est gardée qu'une fois.
    expect(games).toEqual([{ platform: 'ea', platformId: '{B2A1}', name: 'FIFA 23', folder: fifa, exe: 'FIFA23.exe' }])
  })
})

describe('parseXboxConfig', () => {
  it('lit l’identité, le nom et l’exécutable PC, sans les exemples en commentaire', () => {
    const xml = `<Game><Identity Name="Microsoft.4297127D64EC6" Version="2.6.2.0" />
      <ExecutableList><Executable Name="Minecraft.exe" TargetDeviceFamily="PC" IsDevOnly="false" />
      <!-- <Executable Name="YourProjectExeName" TargetDeviceFamily="XboxOne" /> --></ExecutableList>
      <ShellVisuals DefaultDisplayName="Minecraft Launcher" /></Game>`
    expect(parseXboxConfig(xml)).toEqual({ id: 'Microsoft.4297127D64EC6', name: 'Minecraft Launcher', exe: 'Minecraft.exe' })
  })
  it('refuse une configuration sans exécutable', () => {
    expect(parseXboxConfig('<Game><Identity Name="X" /></Game>')).toBeNull()
  })
})
