// Mesure des FPS de l'overlay avec PresentMon (outil open source d'Intel) : il lit les événements d'affichage de
// Windows (ETW) sans rien injecter dans le jeu, et donne le temps entre deux images. Windows réserve ces
// événements aux administrateurs et au groupe « Utilisateurs du journal de performances » (S-1-5-32-559) :
// AppJeux propose d'y ajouter le compte une fois, plutôt que de tourner en administrateur.
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FpsStatus } from '@shared/types'
import { powershell } from './windows'

/** Version officielle téléchargée et son empreinte publiée sur GitHub (refusée si elle ne correspond pas). */
export const PRESENTMON = {
  version: '2.6.0',
  url: 'https://github.com/GameTechDev/PresentMon/releases/download/v2.6.0/PresentMon-2.6.0-x64.exe',
  sha256: 'b2a706bc6ad475749e3b7e3409263aa1e6906d45bdcf993f6dbc0f660188f1af'
}
const PERF_LOG_USERS = 'S-1-5-32-559'
const SESSION = 'AppJeuxFPS'

export const presentMonPath = (dataDir: string) => join(dataDir, 'outils', `PresentMon-${PRESENTMON.version}-x64.exe`)

/** Téléchargement, puis empreinte vérifiée avant de garder le fichier. */
export async function installPresentMon(dataDir: string, fetcher: typeof fetch): Promise<void> {
  const target = presentMonPath(dataDir)
  if (existsSync(target)) return
  await mkdir(join(dataDir, 'outils'), { recursive: true })
  const res = await fetcher(PRESENTMON.url, { signal: AbortSignal.timeout(120_000) })
  if (!res.ok) throw new Error(`Téléchargement de PresentMon impossible (HTTP ${res.status})`)
  const data = Buffer.from(await res.arrayBuffer())
  const hash = createHash('sha256').update(data).digest('hex')
  if (hash !== PRESENTMON.sha256) throw new Error('Le fichier téléchargé ne correspond pas à la version officielle de PresentMon : il a été refusé.')
  const tmp = target + '.part'
  await writeFile(tmp, data)
  await rename(tmp, target)
}

/** État de la mesure : programme présent, session Windows autorisée, ou en attente d'une reconnexion. */
export async function fpsStatus(dataDir: string): Promise<FpsStatus> {
  const installed = existsSync(presentMonPath(dataDir))
  const script = [
    '$id = [Security.Principal.WindowsIdentity]::GetCurrent()',
    '$admin = ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
    `$token = [bool]($id.Groups | Where-Object { $_.Value -eq '${PERF_LOG_USERS}' })`,
    `$member = $false; try { $member = [bool](Get-LocalGroupMember -SID '${PERF_LOG_USERS}' -ErrorAction Stop | Where-Object { $_.SID.Value -eq $id.User.Value }) } catch {}`,
    "'{0} {1}' -f [int]($admin -or $token), [int]$member"
  ].join('; ')
  const out = (await powershell(script).catch(() => '0 0')).trim()
  const [allowed, member] = out.split(' ').map((x) => x === '1')
  return { installed, allowed, pendingLogon: !allowed && member }
}

/** Ajoute le compte au groupe « Utilisateurs du journal de performances » (fenêtre d'autorisation de Windows). */
export async function allowFps(): Promise<void> {
  const sid = (await powershell('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value')).trim()
  if (!/^S-1-[\d-]+$/.test(sid)) throw new Error('Compte Windows introuvable')
  const inner = `Add-LocalGroupMember -SID '${PERF_LOG_USERS}' -Member '${sid}' -ErrorAction SilentlyContinue`
  // Refus de la fenêtre d'autorisation : Start-Process lève une erreur, remontée telle quelle.
  // Tout entre apostrophes (doublées à l'intérieur) : des guillemets se perdraient en passant d'un PowerShell à l'autre.
  await powershell(`Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-Command','${inner.replace(/'/g, "''")}'`, 120_000)
}

/* ---------------- Calculs (façon RivaTuner) ---------------- */

export interface FpsSample {
  /** Images par seconde sur la dernière seconde, et temps d'image moyen (ms). */
  fps: number
  frametime: number
  /** Depuis le début de la mesure : FPS minimum et maximum (par seconde), moyen, 1 % low et 0,1 % low. */
  min: number
  max: number
  avg: number
  low1: number
  low01: number
  /** FPS des 60 dernières secondes et temps des 120 dernières images (graphiques). */
  fpsHistory: number[]
  frametimes: number[]
}

const MAX_FRAMES = 30_000

/** Accumule les temps d'image reçus et produit une mesure à chaque seconde. */
export class FrameStats {
  private bucket = new Map<number, number[]>()
  private history: number[] = []
  private recent: number[] = []
  private all: number[] = []
  private totalMs = 0
  private totalFrames = 0
  private min = Infinity
  private max = 0
  private lows = { low1: 0, low01: 0 }
  private seconds = 0

  /** Une image du programme `pid`, `ms` après la précédente. */
  add(pid: number, ms: number): void {
    if (!(ms > 0) || ms > 5000) return
    let list = this.bucket.get(pid)
    if (!list) this.bucket.set(pid, (list = []))
    list.push(ms)
  }

  /** Clôt la seconde écoulée. Plusieurs programmes (lanceur, overlay d'un tiers) : celui qui affiche le plus d'images. */
  sample(): FpsSample | null {
    let frames: number[] = []
    for (const list of this.bucket.values()) if (list.length > frames.length) frames = list
    this.bucket.clear()
    let fps = 0
    let frametime = 0
    if (frames.length) {
      const sum = frames.reduce((a, b) => a + b, 0)
      fps = (frames.length * 1000) / sum
      frametime = sum / frames.length
      this.totalMs += sum
      this.totalFrames += frames.length
      this.min = Math.min(this.min, fps)
      this.max = Math.max(this.max, fps)
      this.recent.push(...frames)
      if (this.recent.length > 120) this.recent.splice(0, this.recent.length - 120)
      this.all.push(...frames)
      if (this.all.length > MAX_FRAMES * 1.2) this.all.splice(0, this.all.length - MAX_FRAMES)
    } else if (!this.totalFrames) return null
    this.history.push(fps)
    if (this.history.length > 60) this.history.shift()
    // Centiles recalculés toutes les 2 s : trier 30 000 valeurs chaque seconde serait inutile.
    if (this.seconds++ % 2 === 0 && this.all.length) {
      const sorted = [...this.all].sort((a, b) => a - b)
      const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
      this.lows = { low1: 1000 / at(0.99), low01: 1000 / at(0.999) }
    }
    return {
      fps,
      frametime,
      min: Number.isFinite(this.min) ? this.min : 0,
      max: this.max,
      avg: this.totalMs ? (this.totalFrames * 1000) / this.totalMs : 0,
      ...this.lows,
      fpsHistory: [...this.history],
      frametimes: [...this.recent]
    }
  }
}

/* ---------------- Lancement de PresentMon ---------------- */

export class FpsMeter {
  private child: ChildProcess | null = null
  private key = ''
  private stats = new FrameStats()
  /** off : arrêté ; waiting : lancé, aucune image reçue ; running ; denied : droits refusés ; error. */
  state: 'off' | 'waiting' | 'running' | 'denied' | 'error' = 'off'

  constructor(private exe: () => string) {}

  /** Mesure les programmes de ce nom ; ne relance PresentMon que si la liste change. */
  start(names: string[]): void {
    const key = [...new Set(names.map((n) => n.toLowerCase()))].sort().join('|')
    if (!key) return this.stop()
    if (key === this.key && this.child) return
    this.stop()
    const exe = this.exe()
    if (!existsSync(exe)) return
    this.key = key
    this.stats = new FrameStats()
    this.state = 'waiting'
    const args = ['--output_stdout', '--session_name', SESSION, '--stop_existing_session', '--no_track_display', '--no_track_input', '--no_track_gpu', ...key.split('|').flatMap((n) => ['--process_name', n])]
    const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    let header: string[] | null = null
    let msCol = -1
    let pidCol = -1
    let rest = ''
    let errors = ''
    child.stdout!.on('data', (d: Buffer) => {
      rest += d.toString()
      const lines = rest.split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const line of lines) {
        const cols = line.split(',')
        if (!header) {
          if (!cols.includes('MsBetweenPresents')) continue
          header = cols
          msCol = cols.indexOf('MsBetweenPresents')
          pidCol = cols.indexOf('ProcessID')
          continue
        }
        this.stats.add(Number(cols[pidCol]) || 0, parseFloat(cols[msCol]))
      }
    })
    child.stderr!.on('data', (d: Buffer) => void (errors = (errors + d.toString()).slice(-2000)))
    child.once('error', () => {
      if (this.child === child) this.state = 'error'
    })
    child.once('exit', (code) => {
      if (this.child !== child) return
      this.child = null
      this.key = ''
      // Sans les droits, PresentMon s'arrête aussitôt en le disant sur sa sortie d'erreur.
      this.state = code && /admin|elevat|privilege|access|denied|refus/i.test(errors) ? 'denied' : code ? 'error' : 'off'
    })
  }

  stop(): void {
    const child = this.child
    this.child = null
    this.key = ''
    if (child) child.kill()
    if (this.state !== 'denied') this.state = 'off'
  }

  /** Mesure de la seconde écoulée (null tant qu'aucune image n'est arrivée). */
  sample(): FpsSample | null {
    const s = this.stats.sample()
    if (s && this.state === 'waiting') this.state = 'running'
    return s
  }
}

/** Fichier téléchargé interrompu : retiré au démarrage. */
export async function cleanPresentMon(dataDir: string): Promise<void> {
  await rm(presentMonPath(dataDir) + '.part', { force: true }).catch(() => undefined)
}
