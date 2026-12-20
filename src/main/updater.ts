import { app } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, watch, type FSWatcher } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { UpdateStatus } from '@shared/types'
import { compareVersions, defaultUpdatesFolder, parseGithubRelease, RELEASE_INFO_FILE, type GithubRelease, type ReleaseInfo } from './updates'

/** Relecture de secours : le dossier surveillé peut manquer (pas encore créé) ou être sur un lecteur réseau. */
const CHECK_EVERY_MS = 15 * 60 * 1000
/** Une publication écrit l'installateur puis la fiche de version : on attend la fin des écritures. */
const SETTLE_MS = 2000
/** Retour au premier plan : au plus une relecture par minute. */
const FOCUS_MIN_MS = 60 * 1000
/** GitHub, hors « Vérifier maintenant » : au plus une requête toutes les 10 minutes (60 par heure sans token). */
const GITHUB_MIN_MS = 10 * 60 * 1000
/** Progression du téléchargement envoyée à l'interface par pas de 2 %. */
const PROGRESS_STEP = 2

type Fetch = (url: string, init: RequestInit) => Promise<Response>

/** Releases GitHub du dépôt, en plus du dossier de publication. */
export interface GithubSource {
  /** « propriétaire/dépôt » */
  repo: string
  /** Token en lecture seule, seulement si le dépôt redevient privé. */
  token?: () => string
  fetch?: Fetch
  /** Où ranger l'installateur téléchargé (par défaut : dossier temporaire de Windows). */
  downloadFolder?: string
}

/**
 * Mises à jour depuis un dossier de publication local (voir scripts/release.mjs) et depuis les releases GitHub
 * (workflow Release). Le dossier est surveillé : une version publiée pendant que l'appli tourne est annoncée en
 * quelques secondes ; GitHub est relu au démarrage, toutes les 15 minutes et au retour sur l'appli (au plus toutes
 * les 10 minutes). La version la plus récente l'emporte ; à égalité, celle du dossier (rien à télécharger).
 */
export class Updater {
  status: UpdateStatus = { current: app.getVersion() }
  private timer: NodeJS.Timeout | null = null
  private watcher: FSWatcher | null = null
  private watched = ''
  private settle: NodeJS.Timeout | null = null
  private local: ReleaseInfo | undefined
  private localError: string | undefined
  private release: GithubRelease | undefined
  private githubError: string | undefined
  private githubAt = 0
  private githubPending: Promise<void> | null = null
  /** ETag de la dernière réponse : une release inchangée répond 304, sans entamer le quota de requêtes. */
  private etag = ''
  private etagToken = ''

  constructor(
    private folder: () => string,
    private onChange: () => void,
    private github?: GithubSource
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
          void this.check({ fromWatch: true })
        }, SETTLE_MS)
      })
      this.watcher.on('error', () => this.unwatch())
      this.watched = folder
    } catch {
      this.unwatch()
    }
  }

  /**
   * `fromWatch` : fiche peut-être en cours d'écriture ; illisible, elle est relue un peu plus tard (GitHub n'est pas relu).
   * `manual` : « Vérifier maintenant » ou dossier changé, GitHub est relu sans attendre.
   */
  async check(opts: { fromWatch?: boolean; manual?: boolean } = {}): Promise<UpdateStatus> {
    if (!(await this.readFolder(opts.fromWatch === true))) return this.status
    if (this.github && !opts.fromWatch && (opts.manual || Date.now() - this.githubAt >= GITHUB_MIN_MS)) await this.checkGithub()
    this.publish()
    return this.status
  }

  /** Lit la fiche du dossier de publication. false : fiche en cours d'écriture, relecture programmée. */
  private async readFolder(fromWatch: boolean): Promise<boolean> {
    const folder = this.resolvedFolder()
    this.watchFolder(folder)
    const info = join(folder, RELEASE_INFO_FILE)
    try {
      let found: ReleaseInfo | undefined
      if (existsSync(info)) {
        const r = JSON.parse(await readFile(info, 'utf8')) as ReleaseInfo
        if (compareVersions(r.version, app.getVersion()) > 0 && existsSync(join(folder, r.file))) found = r
      }
      this.local = found
      this.localError = undefined
    } catch (err) {
      if (fromWatch) {
        this.settle = setTimeout(() => void this.check(), SETTLE_MS)
        return false
      }
      this.local = undefined
      this.localError = `Fiche de version illisible : ${String(err)}`
    }
    return true
  }

  private headers(accept: string): Record<string, string> {
    const token = this.github?.token?.().trim() ?? ''
    return { Accept: accept, 'User-Agent': 'AppJeux', 'X-GitHub-Api-Version': '2022-11-28', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  }

  /** Dernière release GitHub. Hors ligne, la dernière release connue reste annoncée. */
  private checkGithub(): Promise<void> {
    if (this.githubPending) return this.githubPending
    const gh = this.github!
    this.githubPending = (async () => {
      const token = gh.token?.().trim() ?? ''
      if (token !== this.etagToken) {
        this.etag = ''
        this.etagToken = token
      }
      const headers = this.headers('application/vnd.github+json')
      if (this.etag) headers['If-None-Match'] = this.etag
      try {
        const res = await (gh.fetch ?? fetch)(`https://api.github.com/repos/${gh.repo}/releases/latest`, { headers, signal: AbortSignal.timeout(15_000) })
        this.githubAt = Date.now()
        if (res.status === 304) {
          this.githubError = undefined
          return
        }
        if (!res.ok) {
          this.etag = ''
          if (res.status === 404 || res.status === 401) this.release = undefined
          this.githubError = githubFailure(res, !!token)
          return
        }
        const r = parseGithubRelease(await res.json())
        this.release = r && compareVersions(r.version, app.getVersion()) > 0 ? r : undefined
        this.etag = res.headers.get('etag') ?? ''
        this.githubError = undefined
      } catch (err) {
        this.githubAt = Date.now()
        this.githubError = `GitHub injoignable : ${err instanceof Error ? err.message : String(err)}`
      }
    })().finally(() => {
      this.githubPending = null
    })
    return this.githubPending
  }

  private publish(): void {
    const current = app.getVersion()
    const found = [
      this.local && { version: this.local.version, notes: this.local.notes, date: this.local.date, file: this.local.file, source: 'folder' as const },
      this.release && { version: this.release.version, notes: this.release.notes, date: this.release.date, file: this.release.file, source: 'github' as const }
    ].filter((r) => !!r)
    const available = found.sort((a, b) => compareVersions(b.version, a.version) || (a.source === 'folder' ? -1 : 1))[0]
    const error = [this.localError, this.githubError].filter(Boolean).join(' · ') || undefined
    this.status = { current, available, checkedAt: Date.now(), error, downloading: this.status.downloading }
    this.onChange()
  }

  private progress(value: number | undefined): void {
    const was = this.status.downloading
    if (value === was) return
    if (value !== undefined && was !== undefined && value < 100 && value - was < PROGRESS_STEP) return
    this.status = { ...this.status, downloading: value }
    this.onChange()
  }

  /**
   * Télécharge l'installateur de la release GitHub annoncée et vérifie sa taille et son empreinte SHA-256.
   * Un installateur déjà téléchargé et intact est repris tel quel.
   */
  async downloadInstaller(): Promise<string> {
    const r = this.release
    const gh = this.github
    if (!r || !gh) throw new Error('Aucune release GitHub à télécharger')
    if (this.status.downloading !== undefined) throw new Error('Téléchargement déjà en cours')
    const dir = gh.downloadFolder ?? join(tmpdir(), 'AppJeux-mises-a-jour')
    const target = join(dir, r.file)
    if (await intact(target, r)) return target
    await mkdir(dir, { recursive: true })
    for (const f of await readdir(dir)) if (/\.exe(\.part)?$/i.test(f)) await rm(join(dir, f), { force: true })
    const part = `${target}.part`
    this.progress(0)
    try {
      const doFetch = gh.fetch ?? fetch
      const signal = AbortSignal.timeout(30 * 60_000)
      // Redirection suivie à la main : le token ne part que vers api.github.com, pas vers le stockage des fichiers.
      let res = await doFetch(r.assetUrl, { headers: this.headers('application/octet-stream'), redirect: 'manual', signal })
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        res = await doFetch(new URL(location, r.assetUrl).href, { headers: { 'User-Agent': 'AppJeux' }, signal })
      }
      if (!res.ok || !res.body) throw new Error(`Téléchargement de l'installateur impossible (${githubFailure(res, !!gh.token?.().trim())})`)
      const hash = createHash('sha256')
      let received = 0
      const count = new Transform({
        transform: (chunk: Buffer, _enc, done) => {
          hash.update(chunk)
          received += chunk.length
          this.progress(Math.min(99, Math.floor((received * 100) / r.size)))
          done(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(part))
      if (received !== r.size) throw new Error(`Installateur incomplet : ${received} octets reçus sur ${r.size}`)
      if (r.digest && `sha256:${hash.digest('hex')}` !== r.digest.toLowerCase()) throw new Error("Installateur corrompu : son empreinte SHA-256 ne correspond pas à celle de GitHub")
      await rename(part, target)
      return target
    } catch (err) {
      await rm(part, { force: true })
      throw err
    } finally {
      this.progress(undefined)
    }
  }

  /** Lance l'installateur en silence (il relance AppJeux à la fin) puis quitte l'appli. */
  async install(quit: () => void): Promise<void> {
    const r = this.status.available
    if (!r) throw new Error('Aucune mise à jour disponible')
    if (!app.isPackaged) throw new Error("Les mises à jour s'installent depuis l'appli installée, pas en mode développement")
    const installer = r.source === 'github' ? await this.downloadInstaller() : join(this.resolvedFolder(), r.file)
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

/** Réponse GitHub en échec → message pour les Paramètres. */
function githubFailure(res: Response, hasToken: boolean): string {
  if (res.status === 401) return 'GitHub : token refusé (expiré ou invalide)'
  if (res.status === 404) {
    return hasToken ? 'GitHub : aucune release publiée, ou le token n’a pas accès au dépôt' : 'GitHub : aucune release publiée, ou dépôt devenu privé'
  }
  if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') return 'GitHub : trop de requêtes, nouvel essai plus tard'
  return `GitHub : réponse ${res.status}`
}

/** Installateur déjà téléchargé, de la bonne taille et avec la bonne empreinte. */
async function intact(file: string, r: GithubRelease): Promise<boolean> {
  try {
    if ((await stat(file)).size !== r.size) return false
    if (!r.digest) return true
    const hash = createHash('sha256')
    await pipeline(createReadStream(file), hash)
    return `sha256:${hash.digest('hex')}` === r.digest.toLowerCase()
  } catch {
    return false
  }
}
