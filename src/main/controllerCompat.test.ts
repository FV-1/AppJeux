import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CompatStatus } from '@shared/types'
import { ControllerCompat, parseDetection, resolvePlan, type CompatDeps, type RawDetection } from './controllerCompat'

const DS4 = 'C:\\Program Files\\DS4Windows\\DS4Windows.exe'
const PAD_USB = 'HID\\VID_054C&PID_0CE6&MI_03\\8&12C62F8C&0&0000'
const PAD_BT = 'HID\\{00001124-0000-1000-8000-00805F9B34FB}_VID&0002054C_PID&0CE6\\9&ABC&0&0000'

/** Détection d'un PC « complet » : DualSense USB, DS4Windows fermé, ViGEmBus et HidHide bien réglés. */
function raw(over: Partial<RawDetection> = {}): RawDetection {
  return {
    pads: [{ id: PAD_USB, parent: 'USB\\VID_054C&PID_0CE6&MI_03\\7&2fe81803&5&0003' }],
    xbox: [],
    procs: [],
    services: [
      { name: 'ViGEmBus', status: 'Running' },
      { name: 'HidHide', status: 'Running' }
    ],
    exes: [{ path: DS4, product: 'DS4Windows', version: '3.3.3' }],
    hidhide: { cloak: ['--cloak-on'], devs: [`--dev-hide "${PAD_USB}"`], apps: [`--app-reg "${DS4}"`] },
    ...over
  }
}
const status = (over: Partial<RawDetection> = {}, managedPid?: number) => parseDetection(raw(over), { managedPid, capable: () => true })
const ds4Running = { procs: [{ name: 'DS4Windows.exe', pid: 42, path: DS4 }] }
const virtualPad = { xbox: [{ id: 'USB\\VID_045E&PID_028E\\1&2&3', parent: 'ROOT\\SYSTEM\\0001' }] }

describe('parseDetection', () => {
  it('reconnaît une DualSense USB, Bluetooth, et ignore les manettes virtuelles', () => {
    const s = status({ pads: [{ id: PAD_USB, parent: 'USB\\X' }, { id: PAD_BT, parent: 'BTHENUM\\Y' }, { id: 'HID\\VID_054C&PID_0CE6&MI_03\\virt', parent: 'ROOT\\SYSTEM\\0002' }] })
    expect(s.devices.map((d) => d.connection)).toEqual(['usb', 'bluetooth'])
    expect(s.devices[0].model).toBe('DualSense')
    expect(status({ pads: [{ id: 'HID\\VID_054C&PID_0DF2&MI_03\\1', parent: 'USB\\X' }] }).devices[0].model).toBe('DualSense Edge')
  })
  it('compte seulement les manettes Xbox virtuelles (sans port USB)', () => {
    expect(status({ xbox: [...virtualPad.xbox, { id: 'USB\\VID_045E&PID_028E\\real', parent: 'USB\\ROOT_HUB30\\4' }] }).tools.virtualXbox).toBe(1)
  })
  it('n’accepte qu’un DS4Windows.exe dont le produit est bien DS4Windows', () => {
    expect(status({ exes: [{ path: DS4, product: 'Autre chose', version: '1' }] }).tools.ds4windows.path).toBeNull()
    expect(status({ exes: [{ path: 'C:\\x\\evil.exe', product: 'DS4Windows', version: '1' }] }).tools.ds4windows.path).toBeNull()
    expect(status().tools.ds4windows).toMatchObject({ path: DS4, version: '3.3.3', running: false, commands: true })
  })
  it('lit l’état HidHide : masquage, DualSense masquée, DS4Windows autorisé', () => {
    expect(status().tools.hidhide).toMatchObject({ installed: true, running: true, cloaking: true, dualSenseHidden: true, ds4windowsAllowed: true })
    const moved = status({ hidhide: { cloak: ['--cloak-off'], devs: ['--dev-hide "HID\\VID_054C&PID_0CE6&MI_03\\8&288457eb&0&0000"'], apps: [] } }).tools.hidhide
    expect(moved).toMatchObject({ cloaking: false, dualSenseHidden: false, ds4windowsAllowed: false })
  })
  it('signale les autres remappeurs et Steam, et l’instance gérée par AppJeux', () => {
    const s = status({ procs: [...ds4Running.procs, { name: 'reWASDEngine.exe', pid: 7 }, { name: 'steam.exe', pid: 8 }] }, 42)
    expect(s.tools.remappers).toEqual(['reWASDEngine'])
    expect(s.tools.steamRunning).toBe(true)
    expect(s.tools.ds4windows).toMatchObject({ running: true, managed: true })
  })
})

describe('resolvePlan', () => {
  const offSteam = { platform: undefined, launchUri: undefined }
  const onSteam = { platform: 'steam' as const, launchUri: 'steam://rungameid/1' }

  it('sans DualSense : lancement normal, sans préparation', () => {
    const p = resolvePlan({ ...offSteam, controllerMode: 'xinput' }, status({ pads: [] }))
    expect(p).toMatchObject({ mode: 'native', action: 'none', state: 'unavailable' })
  })
  it('AUTO : Steam Input pour un jeu Steam, sans émulation', () => {
    expect(resolvePlan(onSteam, status())).toMatchObject({ requested: 'auto', mode: 'steam', action: 'none', state: 'ready' })
  })
  it('AUTO : DualSense native quand Steam l’annonce, ou pour un jeu clavier-souris', () => {
    expect(resolvePlan({ ...offSteam, fiche: { controller: 'full', dualsense: true } }, status())).toMatchObject({ mode: 'native', action: 'none' })
    expect(resolvePlan({ ...offSteam, fiche: { controller: 'none' } }, status())).toMatchObject({ mode: 'native', action: 'none' })
  })
  it('AUTO : XInput par DS4Windows pour un jeu hors Steam, signalé comme ambigu si la prise en charge est inconnue', () => {
    expect(resolvePlan({ ...offSteam, fiche: { controller: 'full' } }, status())).toMatchObject({ mode: 'xinput', action: 'start-ds4windows', state: 'ready', ambiguous: false })
    expect(resolvePlan(offSteam, status())).toMatchObject({ mode: 'xinput', ambiguous: true })
  })
  it('AUTO sans outil de traduction : repli natif, ambigu', () => {
    expect(resolvePlan(offSteam, status({ exes: [] }))).toMatchObject({ mode: 'native', ambiguous: true, action: 'none' })
  })
  it('NATIVE : n’ouvre rien et signale un DS4Windows déjà ouvert sans le fermer', () => {
    expect(resolvePlan({ ...offSteam, controllerMode: 'native' }, status())).toMatchObject({ mode: 'native', action: 'none', state: 'ready' })
    const p = resolvePlan({ ...offSteam, controllerMode: 'native' }, status(ds4Running))
    expect(p.state).toBe('conflict')
    expect(p.warnings.join()).toMatch(/ne le ferme pas/)
  })
  it('XINPUT : réutilise un DS4Windows déjà ouvert au lieu d’en ouvrir un second', () => {
    expect(resolvePlan({ ...offSteam, controllerMode: 'xinput' }, status(ds4Running))).toMatchObject({ mode: 'xinput', action: 'reuse-ds4windows' })
  })
  it('XINPUT impossible (DS4Windows absent ou ViGEmBus arrêté) : repli natif', () => {
    expect(resolvePlan({ ...offSteam, controllerMode: 'xinput' }, status({ exes: [] }))).toMatchObject({ mode: 'native', state: 'unavailable', action: 'none' })
    const noBus = resolvePlan({ ...offSteam, controllerMode: 'xinput' }, status({ services: [{ name: 'HidHide', status: 'Running' }] }))
    expect(noBus).toMatchObject({ mode: 'native', state: 'unavailable' })
    expect(noBus.warnings.join()).toMatch(/ViGEmBus/)
  })
  it('XINPUT : conflits de double entrée (HidHide, autre manette virtuelle, autre remappeur, Steam Input)', () => {
    const x = (o: Partial<RawDetection>, game: object = offSteam) => resolvePlan({ ...game, controllerMode: 'xinput' }, status(o))
    expect(x({ hidhide: { cloak: ['--cloak-off'], devs: [`--dev-hide "${PAD_USB}"`], apps: [`--app-reg "${DS4}"`] } }).state).toBe('conflict')
    expect(x({ hidhide: null, services: [{ name: 'ViGEmBus', status: 'Running' }] }).warnings.join()).toMatch(/HidHide n’est pas installé/)
    expect(x(virtualPad).warnings.join()).toMatch(/virtuelle existe déjà/)
    expect(x({ procs: [{ name: 'DSX.exe', pid: 5 }] })).toMatchObject({ state: 'conflict' })
    expect(x({ procs: [{ name: 'steam.exe', pid: 9 }] }, onSteam).warnings.join()).toMatch(/Steam Input/)
  })
  it('STEAM_INPUT refusé pour un jeu qui n’est pas lancé par Steam', () => {
    expect(resolvePlan({ ...offSteam, controllerMode: 'steam' }, status())).toMatchObject({ mode: 'native', state: 'unavailable' })
    expect(resolvePlan({ ...onSteam, controllerMode: 'steam' }, status())).toMatchObject({ mode: 'steam', state: 'ready' })
  })
})

/* ---------------- Préparation et nettoyage ---------------- */

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'appjeux-manette-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Système simulé : DS4Windows s'ouvre, crée une manette virtuelle, se ferme sur `-command Shutdown`. */
function fakeSystem(opts: { running?: boolean; createsPad?: boolean; ignoresShutdown?: boolean; detectFails?: boolean } = {}) {
  const sys = { running: !!opts.running, pid: opts.running ? 42 : 0, createdAt: 1000, pads: 0, calls: [] as string[] }
  const deps: CompatDeps = {
    stateFile: join(dir, 'manette-session.json'),
    log: () => undefined,
    capable: () => true,
    detect: async () => {
      if (opts.detectFails) throw new Error('PowerShell indisponible')
      return raw({ procs: sys.running ? [{ name: 'DS4Windows.exe', pid: sys.pid, path: DS4 }] : [], xbox: Array.from({ length: sys.pads }, (_, i) => ({ id: `v${i}`, parent: 'ROOT\\SYSTEM\\0001' })) })
    },
    start: async (path, args) => {
      sys.calls.push(`start ${args.join(' ')}`)
      sys.running = true
      sys.pid = 77
      if (opts.createsPad !== false) sys.pads = 1
      return 77
    },
    run: async (_path, args) => {
      sys.calls.push(`run ${args.join(' ')}`)
      if (args.join(' ') === '-command Shutdown' && !opts.ignoresShutdown) {
        sys.running = false
        sys.pads = 0
      }
    },
    processInfo: async (pid) => (sys.running && pid === sys.pid ? { path: DS4, createdAt: sys.createdAt } : null),
    kill: (pid) => {
      sys.calls.push(`kill ${pid}`)
      if (pid === sys.pid) sys.running = false
    },
    sleep: async () => undefined
  }
  return { sys, deps }
}
const game = { id: 'g1', controllerMode: 'xinput' as const }

describe('ControllerCompat', () => {
  it('ouvre DS4Windows, attend sa manette virtuelle, puis le referme en fin de partie', async () => {
    const { sys, deps } = fakeSystem()
    const compat = new ControllerCompat(deps)
    const { lease, notices } = await compat.prepare(game)
    expect(sys.calls).toEqual(['start -m'])
    expect(lease.started?.pid).toBe(77)
    expect(notices[0].text).toMatch(/Manette prête/)
    expect(JSON.parse(readFileSync(deps.stateFile, 'utf8')).pid).toBe(77)
    expect((await compat.status(true)).tools.ds4windows.managed).toBe(true)
    await compat.release(lease)
    expect(sys.calls).toEqual(['start -m', 'run -command Shutdown'])
    expect(sys.running).toBe(false)
    expect(existsSync(deps.stateFile)).toBe(false)
  })
  it('ne ferme jamais un DS4Windows déjà ouvert par l’utilisateur', async () => {
    const { sys, deps } = fakeSystem({ running: true })
    sys.pads = 1
    const compat = new ControllerCompat(deps)
    const { lease } = await compat.prepare(game)
    expect(lease.plan.action).toBe('reuse-ds4windows')
    await compat.release(lease)
    expect(sys.calls).toEqual([])
    expect(sys.running).toBe(true)
  })
  it('force l’arrêt de son propre DS4Windows s’il ignore la commande de fermeture', async () => {
    const { sys, deps } = fakeSystem({ ignoresShutdown: true })
    const compat = new ControllerCompat(deps)
    const { lease } = await compat.prepare(game)
    await compat.release(lease)
    expect(sys.calls).toEqual(['start -m', 'run -command Shutdown', 'kill 77'])
  })
  it('prévient si aucune manette virtuelle n’apparaît, sans bloquer le lancement', async () => {
    const { deps } = fakeSystem({ createsPad: false })
    const { notices } = await new ControllerCompat(deps).prepare(game)
    expect(notices.some((n) => n.error && /aucune manette Xbox virtuelle/.test(n.text))).toBe(true)
  })
  it('après un plantage, referme le DS4Windows qu’AppJeux avait ouvert, et seulement celui-là', async () => {
    const { sys, deps } = fakeSystem({ running: true })
    sys.pid = 77
    writeFileSync(deps.stateFile, JSON.stringify({ pid: 77, path: DS4, at: 1000 }))
    await new ControllerCompat(deps).recover()
    expect(sys.calls).toEqual(['run -command Shutdown'])
    expect(existsSync(deps.stateFile)).toBe(false)

    // Même PID réutilisé par un autre lancement (heure de création différente) : on n'y touche pas.
    const other = fakeSystem({ running: true })
    other.sys.pid = 77
    other.sys.createdAt = 999_999
    writeFileSync(other.deps.stateFile, JSON.stringify({ pid: 77, path: DS4, at: 1000 }))
    await new ControllerCompat(other.deps).recover()
    expect(other.sys.calls).toEqual([])
    expect(other.sys.running).toBe(true)
  })
  it('renvoie une erreur lisible à l’interface si la détection échoue', async () => {
    const { deps } = fakeSystem({ detectFails: true })
    const { plan, status: st } = await new ControllerCompat(deps).plan(game)
    expect(st.error).toMatch(/Détection impossible/)
    expect(plan).toMatchObject({ mode: 'native', action: 'none', state: 'unavailable' })
  })
  it('l’état renvoyé à l’interface est sérialisable (IPC)', async () => {
    const { deps } = fakeSystem()
    const res = await new ControllerCompat(deps).plan(game)
    expect(JSON.parse(JSON.stringify(res))).toEqual(res as unknown as CompatStatus)
  })
})
