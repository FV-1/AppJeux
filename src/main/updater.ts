import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UpdateStatus } from '@shared/types'
import { compareVersions, defaultUpdatesFolder, RELEASE_INFO_FILE, type ReleaseInfo } from './updates'

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000

/** Mises à jour depuis un dossier de publication local (voir scripts/release.mjs). */
export class Updater {
  status: UpdateStatus = { current: app.getVersion() }
  private timer: NodeJS.Timeout | null = null

  constructor(
    private folder: () => string,
    private onChange: () => void
  ) {}

  resolvedFolder(): string {
    return this.folder().trim() || defaultUpdatesFolder()
  }

  start(): void {
    void this.check()
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }

  async check(): Promise<UpdateStatus> {
    const info = join(this.resolvedFolder(), RELEASE_INFO_FILE)
    let available: ReleaseInfo | undefined
    try {
      if (existsSync(info)) {
        const r = JSON.parse(await readFile(info, 'utf8')) as ReleaseInfo
        if (compareVersions(r.version, app.getVersion()) > 0 && existsSync(join(this.resolvedFolder(), r.file))) available = r
      }
      this.status = { current: app.getVersion(), available, checkedAt: Date.now() }
    } catch (err) {
      this.status = { current: app.getVersion(), checkedAt: Date.now(), error: `Fiche de version illisible : ${String(err)}` }
    }
    this.onChange()
    return this.status
  }

  /** Lance l'installateur en silence (il relance AppJeux à la fin) puis quitte l'appli. */
  async install(quit: () => void): Promise<void> {
    const r = this.status.available
    if (!r) throw new Error('Aucune mise à jour disponible')
    if (!app.isPackaged) throw new Error("Les mises à jour s'installent depuis l'appli installée, pas en mode développement")
    const installer = join(this.resolvedFolder(), r.file)
    if (!existsSync(installer)) throw new Error(`Installateur introuvable : ${installer}`)
    // AppJeux ne quitte qu'une fois l'installateur réellement démarré (sinon : ni mise à jour, ni appli).
    await new Promise<void>((resolve, reject) => {
      const child = spawn(installer, ['/S', '--force-run'], { detached: true, stdio: 'ignore' })
      child.once('error', (e) => reject(new Error(`Installateur impossible à lancer : ${e.message}`)))
      child.once('spawn', () => {
        child.unref()
        resolve()
      })
    })
    quit()
  }
}
