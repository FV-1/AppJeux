import { app } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, watch, type FSWatcher } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { UpdateStatus } from '@shared/types'
import { compareVersions, defaultUpdatesFolder, RELEASE_INFO_FILE, type ReleaseInfo } from './updates'

/** Relecture de secours : le dossier surveillé peut manquer (pas encore créé) ou être sur un lecteur réseau. */
const CHECK_EVERY_MS = 15 * 60 * 1000
/** Une publication écrit l'installateur puis la fiche de version : on attend la fin des écritures. */
const SETTLE_MS = 2000
/** Retour au premier plan : au plus une relecture par minute. */
const FOCUS_MIN_MS = 60 * 1000

/**
 * Mises à jour depuis un dossier de publication local (voir scripts/release.mjs). Le dossier est surveillé :
 * une version publiée pendant que l'appli tourne est annoncée en quelques secondes.
 */
export class Updater {
  status: UpdateStatus = { current: app.getVersion() }
  private timer: NodeJS.Timeout | null = null
  private watcher: FSWatcher | null = null
  private watched = ''
  private settle: NodeJS.Timeout | null = null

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
    if (this.settle) clearTimeout(this.settle)
    this.unwatch()
  }

  /** Fenêtre revenue au premier plan : relecture si la dernière date d'au moins une minute. */
  checkSoon(): void {
    if (Date.now() - (this.status.checkedAt ?? 0) >= FOCUS_MIN_MS) void this.check()
  }

  private unwatch(): void {
    this.watcher?.close()
    this.watcher = null
    this.watched = ''
  }

  /** Surveille le dossier de publication (rien s'il n'existe pas encore : la relecture régulière le retrouvera). */
  private watchFolder(folder: string): void {
    if (this.watched === folder && this.watcher) return
    this.unwatch()
    if (!existsSync(folder)) return
    try {
      this.watcher = watch(folder, (_event, name) => {
        if (name && name !== RELEASE_INFO_FILE && !name.toLowerCase().endsWith('.exe')) return
        if (this.settle) clearTimeout(this.settle)
        this.settle = setTimeout(() => {
          this.settle = null
          void this.check(true)
        }, SETTLE_MS)
      })
      this.watcher.on('error', () => this.unwatch())
      this.watched = folder
    } catch {
      this.unwatch()
    }
  }

  /** `fromWatch` : fiche peut-être en cours d'écriture ; illisible, elle est relue un peu plus tard. */
  async check(fromWatch = false): Promise<UpdateStatus> {
    const folder = this.resolvedFolder()
    this.watchFolder(folder)
    const info = join(folder, RELEASE_INFO_FILE)
    let available: ReleaseInfo | undefined
    try {
      if (existsSync(info)) {
        const r = JSON.parse(await readFile(info, 'utf8')) as ReleaseInfo
        if (compareVersions(r.version, app.getVersion()) > 0 && existsSync(join(this.resolvedFolder(), r.file))) available = r
      }
      this.status = { current: app.getVersion(), available, checkedAt: Date.now() }
    } catch (err) {
      if (fromWatch) {
        this.settle = setTimeout(() => void this.check(), SETTLE_MS)
        return this.status
      }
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
