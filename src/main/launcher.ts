import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import type { Game } from '@shared/types'
import { listProcesses, powershell } from './windows'

/** Découpe une ligne d'arguments en respectant les guillemets. */
export function splitArgs(line: string): string[] {
  const out: string[] = []
  const re = /"([^"]*)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) out.push(m[1] ?? m[2])
  return out
}

const resolveExe = (game: Game, exe: string) => (isAbsolute(exe) ? exe : join(game.folder, exe))
const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`

export async function launchExe(game: Game, exe: string, args: string, cwd?: string): Promise<void> {
  const path = resolveExe(game, exe)
  if (!existsSync(path)) throw new Error(`Exécutable introuvable : ${path}`)
  const workDir = cwd?.trim() ? resolveExe(game, cwd.trim()) : dirname(path)
  if (game.runAsAdmin) {
    const list = splitArgs(args)
    const argPart = list.length ? ` -ArgumentList ${list.map(psQuote).join(',')}` : ''
    await powershell(`Start-Process -FilePath ${psQuote(path)} -WorkingDirectory ${psQuote(workDir)}${argPart} -Verb RunAs`, 60000)
    return
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(path, splitArgs(args), { cwd: workDir, detached: true, stdio: 'ignore', windowsHide: false })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

/**
 * Suit une Session de jeu : elle dure tant qu'au moins un programme issu du Dossier
 * d'installation tourne (ou le processus de secours indiqué dans les réglages du Jeu).
 */
export class SessionTracker {
  private timer: NodeJS.Timeout | null = null
  private misses = 0
  private seen = false
  private busy = false
  private lastSeenAt = 0
  /** Appelé à chaque tour où un programme du jeu tourne (enregistrement régulier de la partie). */
  onAlive?: (at: number) => void
  /**
   * Partie coupée en deux (veille du PC, inactivité) : le temps entre `end` et `resumedAt` n'est pas compté.
   * La partie continue à partir de `resumedAt`.
   */
  onPause?: (end: number, resumedAt: number) => void
  /** Secondes depuis la dernière action au clavier ou à la souris (pause pour inactivité, voir idleLimitSec). */
  idleSeconds?: () => number
  /** Au-delà, le temps n'est plus compté (0 = jamais). */
  idleLimitSec = 0
  /**
   * Remplace la recherche des programmes du Dossier d'installation (jeu émulé : le jeu tourne tant que la fenêtre
   * de l'émulateur lancé par AppJeux affiche un jeu). Une erreur compte comme un tour sans réponse.
   */
  probe?: () => Promise<boolean>
  /** Remplace la reconnaissance des programmes du jeu (fermeture, son, overlay) : ex. le seul émulateur lancé. */
  matcher?: (p: { ProcessId: number; Name: string; ExecutablePath: string | null }) => boolean
  /** Premier tour où le jeu tourne : lancement confirmé. */
  onSeen?: (at: number) => void
  /** Mise en veille du PC signalée : heure de la mise en veille. */
  private suspendedAt = 0
  /** Inactivité en cours : heure de la dernière action. */
  private idleSince = 0

  constructor(
    private game: Game,
    private startedAt: number,
    /** `seen` : faux si aucun programme du jeu n'a été vu (jeu qui n'a pas démarré). */
    private onEnd: (endedAt: number, seen: boolean) => void,
    private graceMs = 30000,
    private intervalMs = 5000
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.tick(), this.intervalMs)
  }

  /** Le PC se met en veille : la partie s'arrête là, et reprend au premier tour après le réveil si le jeu tourne encore. */
  suspend(at = Date.now()): void {
    if (this.seen && !this.suspendedAt) this.suspendedAt = at
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  matches(p: { ProcessId: number; Name: string; ExecutablePath: string | null }): boolean {
    if (this.matcher) return this.matcher(p)
    const folder = this.game.folder.toLowerCase().replace(/[\\/]+$/, '') + '\\'
    if (p.ExecutablePath && p.ExecutablePath.toLowerCase().startsWith(folder)) return true
    const name = p.Name.toLowerCase()
    const watch = this.game.watchProcess.trim().toLowerCase()
    if (watch && (name === watch || name === watch + '.exe')) return true
    // Processus élevés : le chemin est illisible sans droits admin, on se rabat sur le nom de l'exécutable.
    return !p.ExecutablePath && name === basename(this.game.exe).toLowerCase()
  }

  private async tick(): Promise<void> {
    // Liste des programmes plus lente que l'intervalle : un seul tour à la fois, sinon la fin serait signalée deux fois.
    if (this.busy) return
    this.busy = true
    let running: boolean
    try {
      running = this.probe ? await this.probe() : (await listProcesses()).some((p) => this.matches(p))
    } catch {
      return // PowerShell indisponible un instant : on réessaie au prochain tour
    } finally {
      this.busy = false
    }
    if (!this.timer) return // arrêté pendant la lecture
    if (running) {
      const now = Date.now()
      // Trou entre deux tours (veille signalée, ou réveil d'une veille non signalée) : le trou n'est pas compté.
      const gapEnd = this.suspendedAt || (this.seen && now - this.lastSeenAt > Math.max(120_000, this.intervalMs * 6) ? this.lastSeenAt + this.intervalMs / 2 : 0)
      this.suspendedAt = 0
      if (gapEnd) {
        this.idleSince = 0
        this.onPause?.(gapEnd, now)
      } else if (this.seen && this.idleLimitSec > 0 && this.idleSeconds) {
        const idle = this.idleSeconds()
        if (idle >= this.idleLimitSec) {
          // Inactif : le temps cesse d'être compté depuis la dernière action.
          if (!this.idleSince) this.idleSince = now - idle * 1000
          this.misses = 0
          return
        }
        if (this.idleSince) {
          const since = this.idleSince
          this.idleSince = 0
          this.onPause?.(since, now - idle * 1000)
        }
      }
      if (!this.seen) this.onSeen?.(now)
      this.seen = true
      this.misses = 0
      this.lastSeenAt = now
      this.onAlive?.(this.lastSeenAt)
      return
    }
    if (!this.seen && Date.now() - this.startedAt < this.graceMs) return
    if (++this.misses >= 2) {
      this.stop()
      // Le jeu s'est fermé entre le dernier tour où il tournait et le premier où il manquait : on compte le milieu.
      // Jeu fermé pendant une inactivité : la partie s'arrête à la dernière action.
      const end = this.idleSince ? Math.min(this.idleSince, this.lastSeenAt + this.intervalMs / 2) : this.lastSeenAt + this.intervalMs / 2
      this.onEnd(this.seen ? end : Date.now(), this.seen)
    }
  }
}
