/** Fenêtre Windows appartenant au jeu suivi, jamais à une application étrangère. */
export interface LaunchGameWindow {
  handle: string
  pid: number
  title: string
  width: number
  height: number
  foreground: boolean
  blocked: boolean
}

export const usableGameWindow = (w: LaunchGameWindow) => !w.blocked && w.width >= 640 && w.height >= 360 &&
  !/\b(?:launcher|updater|splash|bootstrap|crash reporter|crash report|crash handler|error|erreur|configuration|settings)\b/i.test(w.title)

interface LaunchMonitorDeps {
  probe(): Promise<LaunchGameWindow | null>
  focused(): boolean
  focus(pid: number): Promise<boolean>
  ready(): void
  waiting(): void
  timeout(): void
}

/** Sonde rapide pendant la transition seulement ; aucune modification du suivi des sessions. */
export class LaunchMonitor {
  private timer: ReturnType<typeof setTimeout> | null = null
  private deadline: ReturnType<typeof setTimeout> | null = null
  private slow: ReturnType<typeof setTimeout> | null = null
  private stopped = true
  private candidate = ''
  private candidateSince = 0

  constructor(private deps: LaunchMonitorDeps, private limitMs = 180_000) {}

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.candidate = ''
    this.slow = setTimeout(() => { if (!this.stopped) this.deps.waiting() }, 20_000)
    this.deadline = setTimeout(() => { if (!this.stopped) { this.stop(); this.deps.timeout() } }, this.limitMs)
    void this.tick()
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    if (this.deadline) clearTimeout(this.deadline)
    if (this.slow) clearTimeout(this.slow)
    this.timer = null
    this.deadline = null
    this.slow = null
  }

  private async tick(): Promise<void> {
    if (this.stopped) return
    try {
      const window = await this.deps.probe()
      if (this.stopped) return
      if (!window || !usableGameWindow(window)) this.candidate = ''
      else {
        const key = `${window.pid}:${window.handle}:${window.width}:${window.height}`
        if (key !== this.candidate) {
          this.candidate = key
          this.candidateSince = Date.now()
        } else if (Date.now() - this.candidateSince >= 750) {
          // Aucun vol de focus si l'utilisateur a choisi une autre fenêtre (Alt+Tab, client Steam…).
          const handoff = window.foreground || !this.deps.focused() || await this.deps.focus(window.pid)
          if (this.stopped) return
          if (handoff) {
            this.stop()
            this.deps.ready()
            return
          }
        }
      }
    } catch {
      // Sonde indisponible : l'animation reste quittable, puis se retire au délai maximal.
      this.candidate = ''
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.tick(), 250)
  }
}
