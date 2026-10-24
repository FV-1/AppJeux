// Tests sur le vrai matériel, désactivés par défaut : DualSense branchée, DS4Windows fermé, ViGEmBus installé.
//   $env:APPJEUX_TEST_DS4 = '1'; npx vitest run src/main/controllerCompat.manual.test.ts
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ControllerCompat, systemDeps } from './controllerCompat'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe.runIf(process.env['APPJEUX_TEST_DS4'] === '1')('DS4Windows réel', () => {
  let dir: string
  let log: string[]
  const make = () => new ControllerCompat(systemDeps(join(dir, 'session.json'), (level, message) => log.push(`${level} ${message}`)))
  /** Attend que DS4Windows soit ouvert (ou fermé) et sa manette virtuelle présente (ou absente). */
  const waitFor = async (compat: ControllerCompat, running: boolean) => {
    for (let i = 0; i < 20; i++) {
      const s = await compat.status(true)
      if (s.tools.ds4windows.running === running && (s.tools.virtualXbox > 0) === running) return s
      await sleep(1000)
    }
    return compat.status(true)
  }

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'appjeux-ds4-'))
    log = []
    expect((await make().status(true)).tools.ds4windows.running).toBe(false)
  })
  afterEach(async () => {
    // Quoi qu'il arrive, DS4Windows est refermé comme il était au départ.
    const s = await make().status(true)
    if (s.tools.ds4windows.running && s.tools.ds4windows.path) spawn(s.tools.ds4windows.path, ['-command', 'Shutdown'], { stdio: 'ignore' })
    await sleep(3000)
    rmSync(dir, { recursive: true, force: true })
  })

  it('ouvre DS4Windows pour une partie XInput, voit la manette virtuelle, puis le referme', async () => {
    const compat = make()
    const before = await compat.status(true)
    expect(before.devices.length).toBeGreaterThan(0)
    const { lease, notices } = await compat.prepare({ id: 'essai', controllerMode: 'xinput' })
    console.log('Messages :', notices.map((n) => n.text))
    expect(lease.started).toBeTruthy()
    const during = await compat.status(true)
    expect(during.tools.ds4windows.managed).toBe(true)
    expect(during.tools.virtualXbox).toBeGreaterThan(before.tools.virtualXbox)
    await compat.release(lease)
    const after = await compat.status(true)
    expect(after.tools.ds4windows.running).toBe(false)
    expect(after.tools.virtualXbox).toBe(before.tools.virtualXbox)
  }, 90_000)

  it('réutilise un DS4Windows ouvert par l’utilisateur et ne le ferme pas', async () => {
    const compat = make()
    const path = (await compat.status(true)).tools.ds4windows.path!
    spawn(path, ['-m'], { detached: true, stdio: 'ignore' }).unref() // ouvert « par l'utilisateur »
    const open = await waitFor(compat, true)
    expect(open.tools.ds4windows).toMatchObject({ running: true, managed: false })
    const { lease } = await compat.prepare({ id: 'essai', controllerMode: 'xinput' })
    expect(lease.plan.action).toBe('reuse-ds4windows')
    expect(lease.started).toBeUndefined()
    await compat.release(lease)
    await sleep(2000)
    expect((await compat.status(true)).tools.ds4windows.running).toBe(true)
    // Et un jeu en mode natif signale ce DS4Windows sans le fermer.
    const native = await compat.prepare({ id: 'essai', controllerMode: 'native' })
    expect(native.lease.plan.state).toBe('conflict')
  }, 90_000)

  it('après un plantage, le démarrage suivant referme le DS4Windows ouvert par AppJeux', async () => {
    const crashed = make()
    const { lease } = await crashed.prepare({ id: 'essai', controllerMode: 'xinput' })
    expect(lease.started).toBeTruthy()
    // AppJeux « plante » : pas de release. Une nouvelle instance relit manette-session.json.
    const next = make()
    await next.recover()
    const s = await waitFor(next, false)
    expect(s.tools.ds4windows.running).toBe(false)
  }, 90_000)

  it('signale un autre remappeur ouvert (programme factice nommé DSX.exe)', async () => {
    const fake = join(dir, 'DSX.exe')
    copyFileSync(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'PING.EXE'), fake)
    const child = spawn(fake, ['-n', '30', '127.0.0.1'], { stdio: 'ignore', windowsHide: true })
    try {
      await sleep(1000)
      const { plan, status } = await make().plan({ controllerMode: 'xinput' }, true)
      expect(status.tools.remappers).toContain('DSX')
      expect(plan.state).toBe('conflict')
      console.log('Avertissements :', plan.warnings)
    } finally {
      child.kill()
      await sleep(500)
    }
  }, 60_000)
})
