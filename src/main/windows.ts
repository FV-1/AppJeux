// Accès aux informations Windows sans module natif : via PowerShell, sortie JSON.
import { execFile } from 'node:child_process'
import { cpus, totalmem } from 'node:os'
import { statfs } from 'node:fs/promises'
import type { HardwareInfo } from '@shared/types'

export function powershell(command: string, timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${command}`],
      { windowsHide: true, timeout, maxBuffer: 20 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout))
    )
  })
}

const asArray = <T>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])

export interface ProcessInfo {
  ProcessId: number
  Name: string
  ExecutablePath: string | null
}

let fastList: (() => Promise<ProcessInfo[] | null>) | null = null

/** Source plus légère (processus d'aide déjà ouvert), essayée avant un nouveau PowerShell. */
export function setFastProcessList(fn: () => Promise<ProcessInfo[] | null>): void {
  fastList = fn
}

export async function listProcesses(): Promise<ProcessInfo[]> {
  // Le suivi d'une Session interroge la liste toutes les 5 s pendant la partie : un PowerShell à chaque
  // fois prendrait du processeur au jeu.
  const fast = await fastList?.().catch(() => null)
  if (fast?.length) return fast
  const out = await powershell(
    'Get-CimInstance Win32_Process | Select-Object ProcessId,Name,ExecutablePath | ConvertTo-Json -Compress'
  )
  return asArray(JSON.parse(out || '[]') as ProcessInfo | ProcessInfo[])
}

let hardwareCache: HardwareInfo | null = null

const HW_SCRIPT = [
  '$os = Get-CimInstance Win32_OperatingSystem',
  '$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed',
  // Mémoire vidéo réelle : Win32_VideoController.AdapterRAM plafonne à 4 Go, le Registre non.
  String.raw`$vram = @(Get-ItemProperty "HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*" -ErrorAction SilentlyContinue | Where-Object { $_."HardwareInformation.qwMemorySize" } | ForEach-Object { @{ name = $_.DriverDesc; bytes = [int64]$_."HardwareInformation.qwMemorySize" } })`,
  '$gpu = @(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name)',
  '$disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID,FreeSpace,Size)',
  '$media = @(Get-Partition -ErrorAction SilentlyContinue | Where-Object DriveLetter | ForEach-Object { $n = ($_ | Get-Disk).Number; $p = Get-PhysicalDisk | Where-Object DeviceId -eq $n; @{ letter = "$($_.DriveLetter):"; media = "$($p.MediaType)" } })',
  '@{ os = $os.Caption; arch = $os.OSArchitecture; cpu = $cpu; gpu = $gpu; vram = $vram; disks = $disks; media = $media } | ConvertTo-Json -Compress -Depth 4'
].join('; ')

interface HwRaw {
  os?: string
  arch?: string
  cpu?: { Name?: string; NumberOfCores?: number; NumberOfLogicalProcessors?: number; MaxClockSpeed?: number }
  gpu?: string | string[]
  vram?: { name: string; bytes: number } | { name: string; bytes: number }[]
  disks?: { DeviceID: string; FreeSpace: number; Size: number } | { DeviceID: string; FreeSpace: number; Size: number }[]
  media?: { letter: string; media: string } | { letter: string; media: string }[]
}

const IGNORED_GPU = /basic|virtual|remote|parsec|meta|microsoft/i

let hardwarePending: Promise<HardwareInfo> | null = null

/**
 * Matériel du PC : une seule détection PowerShell, partagée par les demandes simultanées du démarrage.
 * `freshDisks` relit l'espace libre des disques (rapide, sans PowerShell) : il change avec les téléchargements.
 */
export async function hardware(freshDisks = false): Promise<HardwareInfo> {
  if (!hardwareCache) {
    hardwarePending ??= detectHardware().finally(() => (hardwarePending = null))
    return hardwarePending
  }
  if (!freshDisks) return hardwareCache
  const disks = await Promise.all(
    hardwareCache.disks.map(async (d) => {
      const s = await statfs(d.mount + '\\').catch(() => null)
      return s ? { ...d, freeGb: Math.round((s.bavail * s.bsize) / 1024 ** 3) } : d
    })
  )
  hardwareCache = { ...hardwareCache, disks }
  return hardwareCache
}

async function detectHardware(): Promise<HardwareInfo> {
  const fallback: HardwareInfo = {
    os: 'Windows',
    cpu: cpus()[0]?.model.trim() ?? 'Inconnu',
    cpuThreads: cpus().length,
    gpu: 'Inconnue',
    ramGb: Math.round(totalmem() / 1024 ** 3),
    disks: []
  }
  try {
    const r = JSON.parse(await powershell(HW_SCRIPT, 30000)) as HwRaw
    const vram = asArray(r.vram).filter((v) => !IGNORED_GPU.test(v.name))
    // Carte principale : celle qui a le plus de mémoire vidéo (la carte dédiée plutôt que le GPU intégré).
    const main = [...vram].sort((a, b) => b.bytes - a.bytes)[0]
    const gpus = asArray(r.gpu).filter((g) => !IGNORED_GPU.test(g))
    const media = asArray(r.media)
    hardwareCache = {
      ...fallback,
      os: r.os?.replace(/^Microsoft\s+/, '') ?? fallback.os,
      arch64: r.arch ? /64/.test(r.arch) : undefined,
      cpu: r.cpu?.Name?.trim() || fallback.cpu,
      cpuCores: r.cpu?.NumberOfCores,
      cpuThreads: r.cpu?.NumberOfLogicalProcessors ?? fallback.cpuThreads,
      cpuGhz: r.cpu?.MaxClockSpeed ? Math.round(r.cpu.MaxClockSpeed / 100) / 10 : undefined,
      gpu: main?.name ?? gpus[0] ?? asArray(r.gpu)[0] ?? fallback.gpu,
      vramGb: main ? Math.round(main.bytes / 1024 ** 3) : undefined,
      disks: asArray(r.disks).map((d) => {
        const m = media.find((x) => x.letter.toUpperCase() === d.DeviceID.toUpperCase())?.media
        return {
          mount: d.DeviceID,
          freeGb: Math.round(d.FreeSpace / 1024 ** 3),
          totalGb: Math.round(d.Size / 1024 ** 3),
          ssd: m === 'SSD' ? true : m === 'HDD' ? false : undefined
        }
      })
    }
    return hardwareCache
  } catch {
    return fallback
  }
}
