// Emplacements de sauvegarde des vrais jeux du PC, désactivé par défaut (lecture seule) :
//   $env:APPJEUX_TEST_SAVES = '<dossier de données d'AppJeux>'; npx vitest run src/main/gameSaves.manual.test.ts
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { detectSaveRoots, diskProbe, listSaveFiles, windowsRegistry, type SaveEnv } from './gameSaves'
import { steamInstallPath } from './platforms'

const data = process.env['APPJEUX_TEST_SAVES']

describe.runIf(!!data)('Sauvegardes des vrais jeux', () => {
  it('trouve les emplacements de chaque jeu', async () => {
    const games = (JSON.parse(readFileSync(join(data!, 'bibliotheque.json'), 'utf8')) as { games: Game[] }).games
    const home = homedir()
    const env: SaveEnv = {
      documents: join(home, 'Documents'),
      savedGames: join(home, 'Saved Games'),
      appData: join(home, 'AppData', 'Roaming'),
      localAppData: join(home, 'AppData', 'Local'),
      localLow: join(home, 'AppData', 'LocalLow'),
      publicDocuments: join(process.env['PUBLIC'] || 'C:\\Users\\Public', 'Documents'),
      steamPath: await steamInstallPath(),
      edenDirs: [join(home, 'AppData', 'Roaming', 'eden')]
    }
    const probe = diskProbe(windowsRegistry)
    let total = 0
    let found = 0
    for (const g of games) {
      const roots = await detectSaveRoots(g, env, probe)
      const lines: string[] = []
      for (const r of roots) {
        if (r.kind === 'registry') {
          const reg = await windowsRegistry.export(r.path)
          lines.push(`   reg  ${((reg?.length ?? 0) / 1024).toFixed(0).padStart(7)} Ko  ${r.path}`)
          total += reg?.length ?? 0
          continue
        }
        const l = await listSaveFiles(r.path)
        total += l.bytes
        lines.push(`   ${r.how.padEnd(7)} ${(l.bytes / 1024 ** 2).toFixed(1).padStart(6)} Mo ${String(l.files.length).padStart(5)} f${l.tooBig ? ' TROP GROS' : ''}  ${r.path.replace(home, '~')}`)
      }
      if (roots.length) found++
      console.log(`${(g.customName ?? g.fiche?.title ?? g.folder).slice(0, 40)}${roots.length ? '' : '  — rien'}\n${lines.join('\n')}`)
    }
    console.log(`\n${found}/${games.length} jeux, ${(total / 1024 ** 2).toFixed(0)} Mo au total`)
    expect(found).toBeGreaterThan(0)
  }, 300_000)
})
