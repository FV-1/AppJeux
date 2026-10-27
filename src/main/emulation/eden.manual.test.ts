// Test sur le vrai Eden, désactivé par défaut : Eden installé, un jeu Switch, aucune fenêtre d'Eden ouverte.
// Ouvre Eden en plein écran une vingtaine de secondes.
//   $env:APPJEUX_TEST_EDEN = 'C:\Emulation\Switch\Games\MonJeu.nsp'; npx vitest run src/main/emulation/eden.manual.test.ts
import { execFile } from 'node:child_process'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../store', () => ({ loadData: () => ({ games: [], candidates: [], collections: [], settings: { ignored: [], emulation: { emulators: {}, folders: [], recursive: true, scanOnStart: false, fullscreen: true, closeAfterGame: true } } }), saveData: () => {}, saveNow: async () => {} }))
vi.mock('../sources', () => ({ findMatch: async () => ({ confidence: 0 }), IGDB_PLATFORMS: { switch: [130] } }))
const { Library } = await import('../library')
const { EmulationManager, EmuSession } = await import('./manager')
const { powershell } = await import('../windows')

const file = process.env['APPJEUX_TEST_EDEN'] ?? ''
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Titre de fenêtre par PowerShell (le processus d'aide d'AppJeux demande Electron). */
const title = async (pid: number) => {
  const out = (await powershell(`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { 'ok ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($p.MainWindowTitle)) } else { 'gone' }`)).trim()
  return out === 'gone' ? ('gone' as const) : { title: Buffer.from(out.slice(3), 'base64').toString('utf8') }
}
const keys = (pid: number, k: string) => powershell(`$w = New-Object -ComObject WScript.Shell; [void]$w.AppActivate(${pid}); Start-Sleep -Milliseconds 500; $w.SendKeys('${k}')`)

describe.runIf(!!file)('Eden réel', () => {
  it('lance le jeu en plein écran, confirme la partie, voit l’arrêt du jeu, puis se ferme normalement', async () => {
    const library = new Library()
    const log: unknown[] = []
    const manager = new EmulationManager({ library, log: (...a) => log.push(a) })
    expect((await manager.detect('eden')).state).toBe('ok')
    const id = await manager.addManual(file, 'switch', '')
    const game = library.game(id)
    const { adapter, command } = await manager.prepare(game)
    expect(command.args).toEqual(['-f', '-g', file])
    expect(await manager.runningInstances(command.executable)).toEqual([])

    const session = new EmuSession(id, adapter)
    await manager.start(session, command)
    expect(session.state).toBe('starting')
    const versions: string[] = []
    const probe = manager.probe(session, title, (v) => versions.push(v))
    let confirmed = false
    for (let i = 0; i < 60 && !confirmed; i++) {
      await sleep(1000)
      confirmed = await probe().catch(() => false)
    }
    expect(confirmed).toBe(true)
    expect(await manager.runningInstances(command.executable)).toEqual([session.pid])
    console.log('Titre en jeu :', (await title(session.pid!)) , 'version :', versions[0])

    // Arrêt du jeu dans Eden (F5 puis confirmation) : Eden reste ouvert, la sonde ne voit plus de jeu.
    await sleep(4000)
    await keys(session.pid!, '{F5}')
    await sleep(1500)
    await keys(session.pid!, '{ENTER}')
    let stopped = false
    for (let i = 0; i < 15 && !stopped; i++) {
      await sleep(1000)
      stopped = !(await probe().catch(() => true))
    }
    expect(stopped).toBe(true)
    expect(session.exited).toBe(false)

    // Fermeture normale (comme le bouton ✕) : Eden se ferme sans rien demander.
    await new Promise((r) => execFile('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${session.pid}).CloseMainWindow()`], r))
    for (let i = 0; i < 10 && !session.exited; i++) await sleep(1000)
    expect(session.exited).toBe(true)
  }, 180_000)
})
