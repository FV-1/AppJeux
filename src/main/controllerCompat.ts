// Compatibilité manette DualSense : détection du matériel et des outils installés (DS4Windows, ViGEmBus,
// HidHide, Steam), choix du mode par jeu, et préparation de DS4Windows le temps d'une partie.
//
// Aucun pilote n'est installé et aucun réglage global n'est modifié : HidHide est seulement lu
// (--cloak-state, --dev-list, --app-list). DS4Windows n'est ouvert que s'il était fermé, et seule
// l'instance ouverte par AppJeux est refermée à la fin de la partie.
import { execFile, spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { CONTROLLER_MODE_LABELS, type CompatPlan, type CompatStatus, type CompatTools, type ControllerDevice, type ControllerMode, type Game } from '@shared/types'
import { powershell } from './windows'

/* ---------------- Lecture de l'état (PowerShell, lecture seule) ---------------- */

/** Ce que renvoie le script de détection. */
export interface RawDetection {
  /** `up` : parents suivants (grand-parent…), pour reconnaître une manette branchée sur le contrôleur USB/IP. */
  pads?: { id: string; parent?: string | null; up?: string[] | string | null }[]
  xbox?: { id: string; parent?: string | null; up?: string[] | string | null }[]
  procs?: { name: string; pid: number; path?: string | null }[]
  services?: { name: string; status: string }[]
  exes?: { path: string; product?: string | null; version?: string | null; productVersion?: string | null }[]
  /** Contrôleurs USB/IP présents (« USBip 3.X Emulated Host Controller », ROOT\USB\…). */
  usbip?: string[] | string | null
  hidhide?: { cloak?: string[]; devs?: string[]; apps?: string[] } | null
}

const asArray = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])
const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`
const HIDHIDE_CLI = join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Nefarius Software Solutions', 'HidHide', 'x64', 'HidHideCLI.exe')

/** Dossiers où l'on range DS4Windows : le classique, et DS4Windows Nexus tel qu'il sort de son archive. */
const DS4_FOLDERS = ['DS4Windows', 'DS4Windows Nexus', 'DS4WindowsNexus', 'DS4Windows Nexus x64', join('DS4Windows-Nexus-x64', 'DS4Windows Nexus x64')]

/** Emplacements de DS4Windows : celui choisi dans les Paramètres d'abord, puis les dossiers habituels (portable ou installé). */
export function ds4windowsCandidates(env: NodeJS.ProcessEnv = process.env, chosen?: string): string[] {
  const roots = [env['ProgramFiles'], env['ProgramFiles(x86)'], env['LOCALAPPDATA'], env['APPDATA']].filter(Boolean) as string[]
  const usual = roots.flatMap((r) => DS4_FOLDERS.map((f) => join(r, f, 'DS4Windows.exe')))
  return chosen?.trim() ? [chosen.trim(), ...usual] : usual
}

/** Script de détection : un seul PowerShell, sortie JSON. Les chemins viennent d'AppJeux, jamais de l'interface. */
function detectionScript(candidates: string[]): string {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    '$present = @(Get-PnpDevice -PresentOnly)',
    '$parent = { param($id) (Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_Device_Parent).Data }',
    // Parents suivants (3 niveaux) : une manette USB/IP est rattachée à un hub, lui-même sous le contrôleur USB/IP.
    '$up = { param($id) $out = @(); $cur = $id; for ($i = 0; $i -lt 3 -and $cur; $i++) { $cur = (& $parent $cur); if ($cur) { $out += $cur } }; $out }',
    // Une entrée HID de jeu par DualSense (USB : HID\VID_054C&PID_0CE6&MI_03 ; Bluetooth : HID\{00001124-…}_VID&0002054C_PID&0CE6).
    String.raw`$pads = @($present | Where-Object { $_.Class -eq 'HIDClass' -and $_.InstanceId -match '^HID\\' -and $_.InstanceId -match '054C' -and $_.InstanceId -match 'PID[_&](0CE6|0DF2)' } | ForEach-Object { $p = (& $parent $_.InstanceId); @{ id = $_.InstanceId; parent = $p; up = @(& $up $p) } })`,
    // Manettes Xbox 360 (PID 028E), réelles ou virtuelles (ViGEm) : distinguées ensuite par leur parent.
    String.raw`$xbox = @($present | Where-Object { $_.InstanceId -match '^USB\\VID_045E&PID_028E\\' } | ForEach-Object { $p = (& $parent $_.InstanceId); @{ id = $_.InstanceId; parent = $p; up = @(& $up $p) } })`,
    String.raw`$usbip = @($present | Where-Object { $_.Class -eq 'USB' -and $_.FriendlyName -match 'USB ?/? ?IP' } | ForEach-Object { $_.InstanceId })`,
    String.raw`$procs = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(DS4Windows|DSX|DualSenseX|reWASD.*|x360ce.*|InputMapper|JoyToKey|antimicrox|steam)\.exe$' } | ForEach-Object { @{ name = $_.Name; pid = $_.ProcessId; path = $_.ExecutablePath } })`,
    '$services = @(Get-Service -Name ViGEmBus, HidHide | ForEach-Object { @{ name = $_.Name; status = "$($_.Status)" } })',
    `$cands = @(${candidates.map(psQuote).join(', ')}) + @($procs | Where-Object { $_.name -eq 'DS4Windows.exe' -and $_.path } | ForEach-Object { $_.path })`,
    '$exes = @($cands | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { $v = (Get-Item -LiteralPath $_).VersionInfo; @{ path = $_; product = $v.ProductName; version = $v.FileVersion; productVersion = $v.ProductVersion } })',
    '@{ pads = $pads; xbox = $xbox; procs = $procs; services = $services; exes = $exes; usbip = $usbip } | ConvertTo-Json -Compress -Depth 4'
  ].join('\n')
}

/**
 * Une manette virtuelle est rattachée à un bus logiciel (ViGEmBus : périphérique ROOT\…) et non à un port USB
 * ou Bluetooth (USB\…, BTHENUM\…, BTHLEDEVICE\…). Celle de DS4Windows Nexus (VIIPER) passe par USB/IP : elle
 * a l'air d'une vraie manette USB, mais son hub est branché sur le contrôleur USB/IP.
 */
function isVirtual(dev: { parent?: string | null; up?: string[] | string | null }, usbip: string[] = []): boolean {
  if (dev.parent && /^(ROOT|SWD)\\/i.test(dev.parent)) return true
  const chain = [dev.parent, ...asArray(dev.up)].filter(Boolean).map((x) => x!.toLowerCase())
  return usbip.some((host) => chain.includes(host.toLowerCase()))
}

/** Produit d'un DS4Windows.exe accepté : le DS4Windows classique ou DS4Windows Nexus. */
const isDs4Product = (product?: string | null) => /^DS4Windows( Nexus)?$/.test((product ?? '').trim())

/** Valeur entre guillemets d'une ligne HidHideCLI (`--dev-hide "HID\…"`, `--app-reg "C:\…"`). */
const quoted = (line: string) => line.match(/"([^"]+)"/)?.[1] ?? ''

/** Transforme la détection brute en état lisible par l'interface. `capable` : DS4Windows accepte `-command`. */
export function parseDetection(raw: RawDetection, opts: { managedPid?: number | null; capable?: (path: string) => boolean } = {}): Omit<CompatStatus, 'at'> {
  const usbip = asArray(raw.usbip)
  const devices: ControllerDevice[] = asArray(raw.pads)
    .filter((p) => !isVirtual(p, usbip))
    .map((p): ControllerDevice => ({
      model: /PID[_&]0DF2/i.test(p.id) ? 'DualSense Edge' : 'DualSense',
      connection: /00001124|BTH/i.test(p.id) || /BTH/i.test(p.parent ?? '') ? 'bluetooth' : /MI_0\d|^USB\\/i.test(p.id) || /^USB\\/i.test(p.parent ?? '') ? 'usb' : 'unknown',
      instanceId: p.id
    }))
    // Câble branché sur une manette jumelée : Windows garde aussi l'entrée Bluetooth, la liaison USB passe en premier.
    .sort((a, b) => (a.connection === 'usb' ? 0 : 1) - (b.connection === 'usb' ? 0 : 1))
  const procs = asArray(raw.procs)
  const service = (name: string) => asArray(raw.services).find((s) => s.name.toLowerCase() === name.toLowerCase())
  const running = procs.find((p) => p.name.toLowerCase() === 'ds4windows.exe')
  // Seul un exécutable dont le produit est bien « DS4Windows » (ou « DS4Windows Nexus ») est retenu : celui ouvert
  // en priorité, puis celui choisi dans les Paramètres (premier candidat), puis les dossiers habituels.
  const verified = asArray(raw.exes).filter((e) => basename(e.path).toLowerCase() === 'ds4windows.exe' && isDs4Product(e.product))
  const exe = verified.find((e) => running?.path && e.path.toLowerCase() === running.path.toLowerCase()) ?? verified[0]
  const nexus = /Nexus/.test(exe?.product ?? '')
  const hh = raw.hidhide
  const hidden = asArray(hh?.devs).map(quoted).map((x) => x.toLowerCase())
  const apps = asArray(hh?.apps).map(quoted).map((x) => x.toLowerCase())
  const tools: CompatTools = {
    ds4windows: {
      path: exe?.path ?? null,
      // Nexus numérote ses versions à part (« Nexus 1.0.2 ») : sa version de fichier (1.0.2.0) dirait moins.
      version: (nexus ? exe?.productVersion?.replace(/^Nexus\s*/i, '') : exe?.version)?.trim() || exe?.version?.trim() || null,
      nexus,
      running: !!running,
      managed: !!running && opts.managedPid === running.pid,
      commands: !!exe && (opts.capable?.(exe.path) ?? false)
    },
    vigem: service('ViGEmBus')?.status === 'Running',
    usbip: usbip.length > 0,
    hidhide: {
      installed: !!service('HidHide') || !!hh,
      running: service('HidHide')?.status === 'Running',
      cloaking: hh ? asArray(hh.cloak).some((l) => /--cloak-on/.test(l)) : undefined,
      dualSenseHidden: hh ? devices.length > 0 && devices.every((d) => hidden.includes(d.instanceId.toLowerCase())) : undefined,
      ds4windowsAllowed: hh && exe ? apps.includes(exe.path.toLowerCase()) : undefined
    },
    virtualXbox: asArray(raw.xbox).filter((x) => isVirtual(x, usbip)).length,
    remappers: [...new Set(procs.filter((p) => !/^(ds4windows|steam)\.exe$/i.test(p.name)).map((p) => p.name.replace(/\.exe$/i, '')))],
    steamRunning: procs.some((p) => p.name.toLowerCase() === 'steam.exe')
  }
  return { devices, tools }
}

/* ---------------- Choix du mode ---------------- */

type PlanGame = Pick<Game, 'controllerMode' | 'platform' | 'launchUri'> & { fiche?: { controller?: string; dualsense?: boolean } }

const MODE_LABELS = CONTROLLER_MODE_LABELS

/** Mode de compatibilité d'un jeu au lancement, d'après son profil et l'état détecté. Ne fait rien sur le système. */
export function resolvePlan(game: PlanGame, status: Pick<CompatStatus, 'devices' | 'tools'>): CompatPlan {
  const requested: ControllerMode = game.controllerMode ?? 'auto'
  const { tools } = status
  const ds4 = tools.ds4windows
  const viaSteam = game.platform === 'steam' && !!game.launchUri
  // Pilote de la manette virtuelle : ViGEmBus pour le DS4Windows classique, USB/IP (VIIPER) pour Nexus.
  const backendReady = !!ds4.path && (ds4.nexus ? tools.usbip : tools.vigem)
  const reasons: string[] = []
  const warnings: string[] = []
  let ambiguous = false

  if (!status.devices.length) {
    return { requested, mode: 'native', action: 'none', state: 'unavailable', ambiguous: false, reasons: ['Aucune DualSense branchée : le jeu est lancé sans préparation.'], warnings }
  }

  let mode: CompatPlan['mode']
  if (requested === 'auto') {
    if (viaSteam) {
      mode = 'steam'
      reasons.push('Jeu Steam : Steam Input gère la DualSense sans émulation supplémentaire.')
    } else if (game.fiche?.dualsense) {
      mode = 'native'
      reasons.push('Steam annonce la prise en charge directe de la DualSense pour ce jeu.')
    } else if (game.fiche?.controller === 'none') {
      mode = 'native'
      reasons.push('Ce jeu ne se joue pas à la manette : aucune émulation n’est utile.')
    } else if (backendReady || ds4.running) {
      mode = 'xinput'
      reasons.push('Jeu hors Steam : la plupart attendent une manette Xbox, traduite par DS4Windows.')
      if (!game.fiche?.controller) {
        ambiguous = true
        warnings.push('Prise en charge de la manette inconnue pour ce jeu : choisis un mode manuellement si le jeu ne réagit pas.')
      }
    } else {
      mode = 'native'
      ambiguous = true
      warnings.push('Aucun outil de traduction XInput disponible : la DualSense est utilisée telle quelle.')
    }
  } else mode = requested

  if (mode === 'steam' && !viaSteam) {
    warnings.push('Steam Input ne s’applique qu’aux jeux lancés par Steam : mode natif utilisé.')
    return finish('native', 'none', 'unavailable')
  }

  if (mode === 'xinput') {
    if (!ds4.running && !backendReady) {
      warnings.push(
        !ds4.path
          ? 'DS4Windows est introuvable : mode natif utilisé. Indique son emplacement dans Paramètres › Manette.'
          : ds4.nexus
            ? 'USB/IP n’est pas prêt : DS4Windows Nexus ne peut pas créer de manette Xbox (termine sa configuration VIIPER, un redémarrage du PC peut être demandé). Mode natif utilisé.'
            : 'Le pilote ViGEmBus n’est pas actif : DS4Windows ne peut pas créer de manette Xbox. Mode natif utilisé.'
      )
      return finish('native', 'none', 'unavailable')
    }
    let conflict = false
    if (ds4.running) reasons.push(ds4.managed ? 'DS4Windows ouvert par AppJeux.' : 'DS4Windows déjà ouvert : il est utilisé tel quel et ne sera pas fermé.')
    else reasons.push('DS4Windows sera ouvert pendant la partie puis refermé.')
    // Une manette virtuelle sans DS4Windows ouvert vient d'un autre émulateur : ne pas en créer une deuxième.
    if (!ds4.running && tools.virtualXbox > 0) {
      conflict = true
      warnings.push('Une manette Xbox virtuelle existe déjà (autre émulateur) : le jeu pourrait recevoir les commandes en double.')
    }
    const hh = tools.hidhide
    if (!hh.installed) {
      conflict = true
      warnings.push('HidHide n’est pas installé : le jeu peut voir à la fois la DualSense et la manette Xbox virtuelle (double entrée).')
    } else if (hh.cloaking === false || hh.dualSenseHidden === false || hh.ds4windowsAllowed === false) {
      conflict = true
      warnings.push(
        hh.cloaking === false
          ? 'Le masquage HidHide est désactivé : risque de double entrée. Active-le dans HidHide Configuration Client.'
          : hh.dualSenseHidden === false
            ? 'Ta DualSense actuelle n’est pas masquée par HidHide (autre port USB ou Bluetooth ?) : coche-la dans HidHide Configuration Client.'
            : 'DS4Windows n’est pas autorisé dans HidHide : il ne verrait plus la DualSense masquée.'
      )
    }
    if (viaSteam && tools.steamRunning) warnings.push('Jeu Steam : désactive Steam Input pour ce jeu (Propriétés › Manette) afin d’éviter une double traduction.')
    otherRemappers()
    return finish('xinput', ds4.running ? 'reuse-ds4windows' : 'start-ds4windows', conflict || tools.remappers.length ? 'conflict' : 'ready')
  }

  // Natif ou Steam Input : rien à démarrer, seulement prévenir des traducteurs déjà ouverts.
  let conflict = false
  if (mode === 'native') reasons.push(requested === 'native' ? 'La DualSense communique directement avec le jeu.' : '')
  if (ds4.running) {
    conflict = true
    warnings.push(ds4.managed ? 'DS4Windows est encore ouvert par AppJeux.' : 'DS4Windows est ouvert (par toi) : il peut doubler les commandes. AppJeux ne le ferme pas.')
  }
  otherRemappers()
  return finish(mode, 'none', conflict || tools.remappers.length ? 'conflict' : 'ready')

  function otherRemappers() {
    if (tools.remappers.length) warnings.push(`Autre logiciel de remapping ouvert : ${tools.remappers.join(', ')}. Risque de double entrée.`)
  }
  function finish(m: CompatPlan['mode'], action: CompatPlan['action'], state: CompatPlan['state']): CompatPlan {
    return { requested, mode: m, action, state, ambiguous, reasons: reasons.filter(Boolean), warnings }
  }
}

/* ---------------- Préparation et nettoyage ---------------- */

/** Ce qui a été préparé pour une partie, à libérer à sa fin. */
export interface CompatLease {
  gameId: string
  plan: CompatPlan
  /** DS4Windows ouvert par AppJeux pour cette partie. */
  started?: { pid: number; path: string; at: number }
}

export interface CompatDeps {
  detect(candidates: string[]): Promise<RawDetection>
  /** La version de DS4Windows accepte `-command` (lecture de ses fichiers). */
  capable(path: string): boolean
  /** Demande à un programme de se fermer normalement (sa fenêtre reçoit WM_CLOSE), sans le tuer. */
  close(pid: number): Promise<void>
  /** Ouvre un programme détaché ; renvoie son PID. */
  start(path: string, args: string[]): Promise<number>
  /** Exécute un programme et attend sa fin (sans shell). */
  run(path: string, args: string[], timeoutMs: number): Promise<void>
  /** Chemin et date de création du processus, ou null s'il n'existe plus. */
  processInfo(pid: number): Promise<{ path: string | null; createdAt: number } | null>
  kill(pid: number): void
  sleep(ms: number): Promise<void>
  /** Fichier qui retient le DS4Windows ouvert par AppJeux (nettoyage après un plantage). */
  stateFile: string
  /** DS4Windows choisi dans les Paramètres, cherché avant les dossiers habituels. */
  chosenPath?: () => string | undefined
  log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void
}

const STATUS_TTL = 4000

export class ControllerCompat {
  private cache: CompatStatus | null = null
  private pending: Promise<CompatStatus> | null = null
  private managedPid: number | null = null

  constructor(private deps: CompatDeps) {}

  /** État des manettes et des outils (mis en cache quelques secondes). */
  status(force = false): Promise<CompatStatus> {
    if (!force && this.cache && Date.now() - this.cache.at < STATUS_TTL) return Promise.resolve(this.cache)
    this.pending ??= this.deps
      .detect(ds4windowsCandidates(process.env, this.deps.chosenPath?.()))
      .then((raw) => ({ at: Date.now(), ...parseDetection(raw, { managedPid: this.managedPid, capable: (p) => this.deps.capable(p) }) }))
      .catch((e: unknown): CompatStatus => {
        this.deps.log('error', 'Détection de la manette impossible', e)
        return { at: Date.now(), devices: [], tools: emptyTools(), error: 'Détection impossible : ' + (e instanceof Error ? e.message : String(e)) }
      })
      .then((s) => (this.cache = s))
      .finally(() => (this.pending = null))
    return this.pending
  }

  async plan(game: PlanGame, force = false): Promise<{ plan: CompatPlan; status: CompatStatus }> {
    const status = await this.status(force)
    return { plan: resolvePlan(game, status), status }
  }

  /**
   * Prépare la manette avant le lancement : ouvre DS4Windows si le mode XInput le demande et attend que
   * sa manette Xbox virtuelle apparaisse. Renvoie les messages à montrer ; ne lève pas d'erreur (repli natif).
   */
  async prepare(game: PlanGame & { id: string }, progress?: (text: string) => void): Promise<{ lease: CompatLease; notices: { text: string; error?: boolean }[] }> {
    const { plan, status } = await this.plan(game, true)
    const lease: CompatLease = { gameId: game.id, plan }
    const notices: { text: string; error?: boolean }[] = plan.warnings.map((text) => ({ text, error: plan.state !== 'ready' }))
    this.deps.log('info', `Manette : ${MODE_LABELS[plan.requested]} → ${MODE_LABELS[plan.mode]}`, { action: plan.action, state: plan.state, warnings: plan.warnings })
    if (plan.action === 'reuse-ds4windows' && !status.tools.virtualXbox)
      notices.push({ text: 'DS4Windows est ouvert mais n’émule aucune manette Xbox : vérifie que ses contrôleurs sont démarrés et que le profil émule une manette Xbox 360.', error: true })
    if (plan.action !== 'start-ds4windows') return { lease, notices }

    const path = status.tools.ds4windows.path!
    const before = status.tools.virtualXbox
    progress?.('Préparation de la manette : ouverture de DS4Windows…')
    try {
      const pid = await this.deps.start(path, ['-m'])
      const info = await this.deps.processInfo(pid)
      lease.started = { pid, path, at: info?.createdAt ?? Date.now() }
      this.managedPid = pid
      this.remember(lease.started)
    } catch (e) {
      this.deps.log('error', 'Ouverture de DS4Windows impossible', e)
      notices.push({ text: 'DS4Windows n’a pas pu être ouvert : la DualSense est utilisée telle quelle.', error: true })
      return { lease, notices }
    }
    // Disponible quand une manette Xbox virtuelle de plus apparaît (au plus 15 secondes).
    for (let i = 0; i < 15; i++) {
      await this.deps.sleep(1000)
      const s = await this.status(true)
      if (s.tools.virtualXbox > before) {
        notices.unshift({ text: 'Manette prête : DS4Windows traduit la DualSense en manette Xbox.' })
        return { lease, notices }
      }
      if (!s.tools.ds4windows.running && i > 3) break
    }
    notices.push({ text: 'DS4Windows est ouvert mais aucune manette Xbox virtuelle n’est apparue : vérifie que son profil émule une manette Xbox 360.', error: true })
    return { lease, notices }
  }

  /** Fin de partie : referme uniquement le DS4Windows ouvert par AppJeux. */
  async release(lease: CompatLease | null | undefined): Promise<void> {
    if (!lease?.started) return
    await this.shutdown(lease.started)
    lease.started = undefined
  }

  /** Au démarrage : referme un DS4Windows laissé ouvert par une session interrompue (plantage, coupure). */
  async recover(): Promise<void> {
    let saved: { pid: number; path: string; at: number } | null = null
    try {
      saved = JSON.parse(readFileSync(this.deps.stateFile, 'utf8'))
    } catch {
      return
    }
    if (saved && typeof saved.pid === 'number' && typeof saved.path === 'string') {
      this.deps.log('warn', 'DS4Windows ouvert par une session précédente : fermeture', saved)
      await this.shutdown(saved)
    }
    this.forget()
  }

  private async shutdown(target: { pid: number; path: string; at: number }): Promise<void> {
    // Même PID, même exécutable, même heure de création : c'est bien le processus ouvert par AppJeux.
    const ours = async () => {
      const info = await this.deps.processInfo(target.pid)
      return !!info && (info.path ?? '').toLowerCase() === target.path.toLowerCase() && Math.abs(info.createdAt - target.at) < 15_000
    }
    try {
      if (!(await ours())) return
      // DS4Windows 3.x se ferme sur `-command Shutdown` ; Nexus n'a plus cette commande : on ferme sa fenêtre.
      if (this.deps.capable(target.path)) await this.deps.run(target.path, ['-command', 'Shutdown'], 10_000).catch(() => undefined)
      else await this.deps.close(target.pid).catch(() => undefined)
      for (let i = 0; i < 8 && (await ours()); i++) await this.deps.sleep(1000)
      if (await ours()) {
        this.deps.log('warn', 'DS4Windows ne s’est pas fermé : arrêt forcé', target)
        this.deps.kill(target.pid)
      }
    } catch (e) {
      this.deps.log('error', 'Fermeture de DS4Windows impossible', e)
    } finally {
      if (this.managedPid === target.pid) this.managedPid = null
      this.forget()
      this.cache = null
    }
  }

  private remember(started: { pid: number; path: string; at: number }): void {
    try {
      writeFileSync(this.deps.stateFile, JSON.stringify(started))
    } catch (e) {
      this.deps.log('warn', 'Session manette non enregistrée', e)
    }
  }

  private forget(): void {
    try {
      rmSync(this.deps.stateFile, { force: true })
    } catch {
      /* déjà absent */
    }
  }
}

function emptyTools(): CompatTools {
  return {
    ds4windows: { path: null, version: null, nexus: false, running: false, managed: false, commands: false },
    vigem: false,
    usbip: false,
    hidhide: { installed: false, running: false },
    virtualXbox: 0,
    remappers: [],
    steamRunning: false
  }
}

/* ---------------- Accès réels au système ---------------- */

/**
 * Lance un programme sans shell, entrée standard fermée (HidHideCLI attend sur son entrée sinon), et
 * renvoie sa sortie. Arrêté au bout de `timeout`.
 */
function capture(path: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(path, args, { cwd: dirname(path), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`${basename(path)} ne répond pas`))
    }, timeout)
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.once('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.once('close', () => {
      clearTimeout(timer)
      resolve(out)
    })
  })
}

/** État de HidHide en lecture seule : masquage, périphériques masqués, applications autorisées. */
async function queryHidHide(): Promise<RawDetection['hidhide']> {
  if (!existsSync(HIDHIDE_CLI)) return null
  const lines = async (arg: string) => (await capture(HIDHIDE_CLI, [arg], 5000)).split('\n').map((l) => l.trim()).filter(Boolean)
  try {
    const [cloak, devs, apps] = await Promise.all([lines('--cloak-state'), lines('--dev-list'), lines('--app-list')])
    return { cloak, devs, apps }
  } catch {
    return null
  }
}

/** Cherche une chaîne UTF-16 (« -command ») dans les fichiers de DS4Windows, sans les charger d'un bloc. */
function fileContains(file: string, needle: Buffer): boolean {
  const fd = openSync(file, 'r')
  try {
    const chunk = Buffer.alloc(1 << 20)
    let carry = Buffer.alloc(0)
    for (let pos = 0; ; ) {
      const n = readSync(fd, chunk, 0, chunk.length, pos)
      if (!n) return false
      const view = Buffer.concat([carry, chunk.subarray(0, n)])
      if (view.includes(needle)) return true
      carry = view.subarray(Math.max(0, view.length - needle.length))
      pos += n
    }
  } finally {
    closeSync(fd)
  }
}

const capableCache = new Map<string, boolean>()
/** DS4Windows 3.x (Ryochan7) transmet `-command Start|Stop|Shutdown` à l'instance ouverte : vérifié dans ses fichiers. */
export function ds4windowsCapable(path: string): boolean {
  try {
    const files = [join(dirname(path), 'DS4Windows.dll'), path].filter((f) => existsSync(f))
    const key = files.map((f) => `${f}:${statSync(f).mtimeMs}`).join('|')
    if (capableCache.has(key)) return capableCache.get(key)!
    const needle = Buffer.from('-command', 'utf16le')
    const ok = files.some((f) => fileContains(f, needle))
    capableCache.set(key, ok)
    return ok
  } catch {
    return false
  }
}

export function systemDeps(stateFile: string, log: CompatDeps['log']): CompatDeps {
  return {
    stateFile,
    log,
    capable: ds4windowsCapable,
    async detect(candidates) {
      const [out, hidhide] = await Promise.all([powershell(detectionScript(candidates), 20_000), queryHidHide()])
      return { ...(JSON.parse(out || '{}') as RawDetection), hidhide }
    },
    start: (path, args) =>
      new Promise((resolve, reject) => {
        if (basename(path).toLowerCase() !== 'ds4windows.exe') return reject(new Error('Exécutable refusé'))
        const child = spawn(path, args, { cwd: dirname(path), detached: true, stdio: 'ignore', windowsHide: false })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          resolve(child.pid!)
        })
      }),
    run: async (path, args, timeout) => {
      if (basename(path).toLowerCase() !== 'ds4windows.exe') throw new Error('Exécutable refusé')
      await capture(path, args, timeout)
    },
    async processInfo(pid) {
      if (!Number.isInteger(pid) || pid <= 0) return null
      const out = await powershell(
        `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; if ($p) { @{ path = $p.ExecutablePath; created = [DateTimeOffset]::new($p.CreationDate).ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress }`
      )
      if (!out.trim()) return null
      const r = JSON.parse(out) as { path: string | null; created: number }
      return { path: r.path, createdAt: r.created }
    },
    close: async (pid) => {
      if (!Number.isInteger(pid) || pid <= 0) return
      // taskkill sans /F : la fenêtre reçoit WM_CLOSE et le programme se ferme comme si l'on cliquait sur la croix.
      await new Promise<void>((resolve) => execFile('taskkill.exe', ['/PID', String(pid)], { windowsHide: true, timeout: 10_000 }, () => resolve()))
    },
    kill: (pid) => {
      try {
        process.kill(pid)
      } catch {
        /* déjà fermé */
      }
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms))
  }
}
