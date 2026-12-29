import { describe, expect, it } from 'vitest'
import { cleanName, launchTargetIn, parseSteamRequirements, rankExes, similarity } from './naming'

describe('cleanName', () => {
  it.each([
    ['Elden.Ring.v1.10-RUNE', 'Elden Ring'],
    ['Ghost.of.Tsushima.DIRECTORS.CUT-RUNE', "Ghost of Tsushima Director's CUT"],
    ['Lies_of_P_v1.7.0.0', 'Lies of P'],
    ['Cyberpunk 2077 [FitGirl Repack]', 'Cyberpunk 2077'],
    ['Hollow Knight (GOG)', 'Hollow Knight'],
    ['GTA V', 'GTA V'],
    ['Stardew Valley Build 12345', 'Stardew Valley']
  ])('%s → %s', (input, expected) => {
    expect(cleanName(input)).toBe(expected)
  })

  it('ne renvoie jamais une chaîne vide', () => {
    expect(cleanName('_')).toBe('_')
  })
})

describe('similarity', () => {
  it('reconnaît un même titre écrit différemment', () => {
    expect(similarity('Baldurs Gate 3', "Baldur's Gate 3")).toBe(1)
    expect(similarity('the witcher 3', 'The Witcher 3: Wild Hunt')).toBeGreaterThan(0.75)
  })
  it('sépare des titres différents', () => {
    expect(similarity('Hades', 'Red Dead Redemption 2')).toBeLessThan(0.3)
  })
})

describe('rankExes', () => {
  it("préfère l'exécutable du jeu aux désinstalleurs et redistribuables", () => {
    const ranked = rankExes(
      [
        { rel: 'unins000.exe', size: 3e6 },
        { rel: 'redist\\vc_redist.x64.exe', size: 25e6 },
        { rel: 'GhostOfTsushima.exe', size: 90e6 },
        { rel: 'UnityCrashHandler64.exe', size: 1e6 }
      ],
      'Ghost of Tsushima'
    )
    expect(ranked[0].rel).toBe('GhostOfTsushima.exe')
  })
  it('préfère le binaire Shipping Win64 des jeux Unreal', () => {
    const ranked = rankExes(
      [
        { rel: 'LOP.exe', size: 0.3e6 },
        { rel: 'LiesofP\\Binaries\\Win64\\LOP-Win64-Shipping.exe', size: 140e6 },
        { rel: 'Engine\\Binaries\\Win64\\CrashReportClient.exe', size: 20e6 }
      ],
      'Lies of P'
    )
    expect(ranked[0].rel).toContain('Shipping')
  })
})

describe('parseSteamRequirements', () => {
  it('extrait les lignes libellé / valeur', () => {
    const html =
      '<strong>Minimale :</strong><br><ul class="bb_ul"><li>Nécessite un processeur 64 bits<br></li><li><strong>Système d\'exploitation :</strong> Windows 10<br></li><li><strong>Mémoire vive :</strong> 12 GB de mémoire<br></li></ul>'
    expect(parseSteamRequirements(html)).toEqual([
      { label: 'Note', value: 'Nécessite un processeur 64 bits' },
      { label: "Système d'exploitation", value: 'Windows 10' },
      { label: 'Mémoire vive', value: '12 GB de mémoire' }
    ])
  })
})

describe('launchTargetIn', () => {
  const files = [{ rel: String.raw`Jeu\bin\win_x64\amtrucks.exe`, size: 1 }, { rel: String.raw`Jeu\Setup.exe`, size: 1 }, { rel: String.raw`Jeu\redist\Setup.exe`, size: 1 }]
  it('retrouve le chemin indiqué, sous un dossier ou non, sans tenir compte de la casse', () => {
    expect(launchTargetIn(files, String.raw`bin\win_x64\AMTRUCKS.exe`)).toBe(String.raw`Jeu\bin\win_x64\amtrucks.exe`)
    expect(launchTargetIn(files, 'Setup.exe')).toBe(String.raw`Jeu\Setup.exe`)
  })
  it('ne renvoie rien sans exécutable correspondant', () => {
    expect(launchTargetIn(files, 'Game.exe')).toBeUndefined()
    expect(launchTargetIn(files, '')).toBeUndefined()
    expect(launchTargetIn(files, 'Minecraft Patch.rar')).toBeUndefined()
  })
})
