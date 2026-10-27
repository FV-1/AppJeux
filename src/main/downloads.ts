import { nxEntries, nxTitle } from './nxCatalogue'
import { app, dialog, shell, type DownloadItem, type Session } from 'electron'
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, createWriteStream } from 'node:fs'
import { join, basename, dirname, extname, normalize } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { rename, unlink } from 'node:fs/promises'
import type { File } from 'megajs'
import { catalogue } from './catalogue'
import type { AskOptions, DownloadAction, DownloadSource, DownloadTask } from '@shared/types'
import { canClearDownloadHistory } from '@shared/downloadControls'
import { safeDownloadName } from './downloadImport'
import { isGoFileUrl, type GoFileAccess } from './gofile'

interface HttpJob {
  task: DownloadTask
  url: string
  page?: string
  gofile: boolean
  attempts: number
  abort: AbortController
  retry?: ReturnType<typeof setTimeout>
  browser?: { id: number; close(): void }
  browserTimer?: ReturnType<typeof setTimeout>
}

const samePath = (a: string, b: string) => normalize(a).toLowerCase() === normalize(b).toLowerCase()
const message = (e: unknown) => e instanceof Error ? e.message : String(e)
const hosterPage = (external: string) => {
  const url = new URL(external)
  if (url.protocol !== 'https:') throw new Error('Adresse de l’hébergeur invalide')
  const contentId = url.hostname === 'api.gofile.io' ? url.pathname.match(/^\/contents\/([^/]+)/)?.[1] : undefined
  return contentId ? `https://gofile.io/d/${contentId}` : url.href
}

export class Downloads {
  private tasks: DownloadTask[] = []
  private active = new Map<string, DownloadItem>()
  private mega = new Map<string, { stream?: Readable; abort: AbortController; release?: () => void }>()
  private pending = new Map<string, { id: string; path: string; timer: ReturnType<typeof setTimeout> }>()
  private starting = new Set<string>()
  private expired = new Set<string>()
  private lastProgress = new Map<string, number>()
  private processing = new Set<string>()
  /** Téléchargements dont la fenêtre de choix VirusTotal est ouverte. */
  private asking = new Set<string>()
  private importQueue: Promise<void> = Promise.resolve()
  private httpJobs = new Map<string, HttpJob>()
  private cleanup = new Map<string, Promise<void>>()
  private file = join(app.getPath('userData'), 'telechargements.json')
  private sources = catalogue().entries.flatMap(entry => {
    const files = entry.fichiers as { id: string; nom: string; taille?: number; directDownloadUrl?: string }[]
    // Quelques dossiers MEGA n'ont pas de nom de fichier dans le catalogue : le titre en tient lieu, le vrai nom
    // est repris de MEGA au départ du transfert.
    return files.map((f, index) => ({ id: `${entry.id}:${index}`, fileId: f.id, title: entry.titre, name: f.nom || entry.titre, bytes: f.taille ?? 0,
      url: f.directDownloadUrl || (files.length === 1 ? entry.directDownloadUrl : null), external: entry.hosterUrl,
      gofile: entry.fournisseur === 'gofile',
      mega: entry.fournisseur === 'mega' && !!entry.hosterUrl?.startsWith('https://mega.nz/') }))
  }).concat(nxEntries.flatMap(entry => entry.files.map((file, index) => {
    const f = file as { directDownloadUrl?: string; resolvedDownloadUrl?: string; resolvedUrlExpiresAt?: string; hosterUrl?: string; size?: number; type?: string }
    const url = f.resolvedDownloadUrl || f.directDownloadUrl
    let name = `${entry.id}-${index}.nsp`
    try { if (f.directDownloadUrl) name = decodeURIComponent(new URL(f.directDownloadUrl).pathname.split('/').pop()!) || name } catch { /* nom de secours */ }
    return { id: `nx:${entry.id}:${index}`, fileId: String(index), title: nxTitle(entry.title), name, bytes: f.size ?? 0,
      url: url ?? null, external: f.hosterUrl || entry.ficheUrl, gofile: false, mega: false }
  })))

  constructor(private session: Session, private options: {
    folder?: (sourceId: string) => string
    /** Question posée dans une fenêtre de l'appli ; renvoie l'indice du bouton choisi. */
    ask?: (o: AskOptions) => Promise<number>
    gofile?: GoFileAccess
    onComplete?: (task: DownloadTask, tasks: DownloadTask[], sources: { id: string; title: string; name: string }[], allowUnverified: boolean, changed: () => void) => Promise<void>
    onSecurityCheck?: (task: DownloadTask, upload: boolean, changed: () => void) => Promise<void>
    stopSecurity?: () => void
    /** Téléchargement arrivé au bout : en erreur, ou après son traitement (ajouté, à installer, extraction ratée). */
    onFinished?: (task: DownloadTask) => void
  } = {}) {
    try {
      const saved: DownloadTask[] = JSON.parse(readFileSync(this.file, 'utf8'))
      if (Array.isArray(saved)) this.tasks = saved.filter(t => t && typeof t.id === 'string' && typeof t.path === 'string')
      for (const t of this.tasks) {
        if (t.status === 'downloading' || t.status === 'paused' || t.resumable) {
          t.status = 'error'; t.error = 'Application fermée : relancer le téléchargement.'
          // Morceau MEGA laissé par la fermeture : il ne peut pas reprendre et occupe souvent plusieurs Go.
          this.cleanupPart(t, t.path + '.appjeux-part')
        }
        t.speed = 0; t.resumable = false; t.notice = undefined
        if (t.importStatus === 'checking' || t.importStatus === 'extracting' || t.importStatus === 'scanning') { t.importStatus = 'error'; t.importMessage = 'Traitement interrompu à la fermeture. Clique sur Extraire et scanner pour réessayer.' }
        if (t.virusTotal && ['hashing', 'checking', 'uploading'].includes(t.virusTotal.status)) { t.virusTotal.status = 'error'; t.virusTotal.message = 'Vérification interrompue. Relance-la pour obtenir un résultat.' }
      }
    } catch { /* Premier lancement ou historique illisible */ }
    session.on('will-download', (_event, item, webContents) => {
      const url = item.getURLChain().find(u => this.pending.has(u))
      let pending = url ? this.pending.get(url) : undefined
      const browserJob = [...this.httpJobs.values()].find(job => job.browser && job.browser.id === webContents?.id)
      if (browserJob) {
        const source = this.sources.find(s => s.id === browserJob.task.sourceId)!
        const expected = item.getURLChain().some(link => {
          try { return isGoFileUrl(link) && (link.includes(source.fileId) || decodeURIComponent(new URL(link).pathname).endsWith('/' + source.name)) }
          catch { return false }
        })
        if (!expected) { item.cancel(); browserJob.task.notice = 'Choisis le fichier « ' + source.name + ' » dans la page GoFile.'; this.save(); return }
        pending ??= { id: browserJob.task.id, path: browserJob.task.path, timer: setTimeout(() => {}, 0) }
      }
      if (!pending) { if (item.getURLChain().some(u => this.expired.has(u))) item.cancel(); return }
      clearTimeout(pending.timer); if (url) this.pending.delete(url)
      const task = this.tasks.find(t => t.id === pending.id)!
      if (task.status === 'cancelled') { item.cancel(); return }
      if (item.getMimeType().includes('text/html') || item.getMimeType().includes('application/json')) {
        item.cancel()
        const job = this.httpJobs.get(task.id)
        if (job?.gofile) {
          if (job.browser) task.notice = 'GoFile n’a pas encore envoyé le fichier. Réessaie le bouton Télécharger de sa page.'
          else void this.retryGoFile(job)
        } else { task.status = 'error'; task.error = 'Le serveur renvoie une page au lieu du fichier.'; this.endHttp(task.id) }
        this.save(); return
      }
      task.notice = undefined; task.error = undefined
      this.endHttp(task.id)
      // Nom provisoire jusqu'à la fin : un transfert coupé ne laisse jamais un fichier incomplet sous le nom final.
      const part = pending.path + '.appjeux-part'
      item.setSavePath(part); this.active.set(task.id, item)
      item.on('updated', (_event, state) => {
        task.received = item.getReceivedBytes(); task.total = item.getTotalBytes() || task.total
        task.status = item.isPaused() ? 'paused' : state === 'interrupted' ? 'error' : 'downloading'
        task.speed = task.status === 'downloading' ? item.getCurrentBytesPerSecond() : 0
        task.resumable = state === 'interrupted' && item.canResume()
        task.error = state === 'interrupted' ? 'Connexion interrompue. Réessaie de reprendre.' : undefined
      })
      item.once('done', (_event, state) => {
        task.status = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'error'
        task.speed = 0; task.resumable = false
        if (state === 'completed') {
          try {
            renameSync(part, task.path)
            task.received = item.getReceivedBytes(); task.total = task.received; task.error = undefined
          } catch (e) {
            task.status = 'error'; task.error = `Fichier téléchargé, mais impossible de le renommer : ${message(e)}`
          }
        }
        if (state === 'interrupted') task.error = 'Téléchargement interrompu (lien expiré, réseau ou espace disque). Relance-le.'
        if (state !== 'completed') this.cleanupPart(task, part)
        this.active.delete(task.id); this.save()
        if (task.status === 'completed') void this.finishTask(task)
        else if (task.status === 'error') this.options.onFinished?.(task)
      })
      if (task.status === 'paused') item.pause()
      this.save()
    })
  }
  /** Fenêtre de l'appli si elle est fournie, sinon fenêtre de Windows (tests, appli sans fenêtre). */
  private ask(o: AskOptions): Promise<number> {
    if (this.options.ask) return this.options.ask(o)
    return Promise.resolve(dialog.showMessageBox({ type: o.tone === 'danger' ? 'warning' : o.tone ?? 'question', title: o.title, message: o.message, detail: o.detail, buttons: o.buttons, defaultId: o.defaultId, cancelId: o.cancelId })).then(r => r?.response ?? o.cancelId ?? 0)
  }
  private save() {
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(this.file + '.tmp', JSON.stringify(this.tasks)); renameSync(this.file + '.tmp', this.file)
    } catch (e) { console.warn('Historique des téléchargements :', message(e)) }
  }
  hasActive() { return this.active.size > 0 || this.mega.size > 0 || this.httpJobs.size > 0 || this.pending.size > 0 || this.processing.size > 0 }
  list() {
    for (const t of this.tasks) {
      const item = this.active.get(t.id)
      if (item && t.status === 'downloading') t.speed = item.getCurrentBytesPerSecond()
      if (this.mega.has(t.id) && Date.now() - (this.lastProgress.get(t.id) ?? 0) > 3000) t.speed = 0
    }
    return this.tasks
  }
  listSources(): DownloadSource[] { return this.sources.map(s => ({ id: s.id, title: s.title, name: s.name, bytes: s.bytes, direct: !!s.url || s.mega })) }
  async start(id: string) {
    const source = this.sources.find(s => s.id === id)
    if (!source) throw new Error('Lien de téléchargement inconnu')
    if (id.startsWith('nx:')) {
      const [, entryId, index] = id.split(':')
      const file = nxEntries.find(e => e.id === entryId)?.files[Number(index)] as { resolvedUrlExpiresAt?: string } | undefined
      if (file?.resolvedUrlExpiresAt && Date.parse(file.resolvedUrlExpiresAt) <= Date.now()) {
        if (source.external) await shell.openExternal(hosterPage(source.external))
        throw new Error('Lien NX Archive expiré : la page source a été ouverte pour récupérer un lien à jour.')
      }
    }
    if (!source.url && !source.mega) {
      if (source.external && /^https:\/\//.test(source.external)) { await shell.openExternal(hosterPage(source.external)); return }
      throw new Error('Aucun lien disponible pour ce fichier')
    }
    if (this.starting.has(id) || this.tasks.some(t => t.sourceId === id && (t.status === 'downloading' || t.status === 'paused' || t.resumable))) throw new Error('Ce fichier est déjà en cours de téléchargement')
    if (source.url && this.pending.has(source.url)) throw new Error('Le précédent transfert est encore en préparation. Réessaie dans un instant.')
    this.starting.add(id)
    try {
      await Promise.all(this.tasks.filter(t => t.sourceId === id).map(t => this.cleanup.get(t.id)))
      const configuredFolder = this.options.folder?.(id).trim()
      const gameName = id.startsWith('nx:') ? source.title.replace(/ · Nintendo Switch$/, '') : source.title
      // Les ROM seules vont directement dans le dossier déjà visible par Eden.
      // Les archives conservent le rangement et l'extraction dans un sous-dossier par jeu.
      const standaloneSwitch = id.startsWith('nx:') && /\.(nsp|xci)$/i.test(source.name)
      const gameFolder = configuredFolder && (standaloneSwitch ? configuredFolder : join(configuredFolder, safeDownloadName(gameName)))
      let result: { canceled: boolean; filePath?: string }
      if (configuredFolder) {
        mkdirSync(gameFolder!, { recursive: true })
        const filePath = join(gameFolder!, safeDownloadName(basename(source.name)))
        result = existsSync(filePath) ? await dialog.showSaveDialog({ title: 'Ce fichier existe déjà : choisir où enregistrer', defaultPath: filePath }) : { canceled: false, filePath }
      } else result = await dialog.showSaveDialog({ title: 'Enregistrer le téléchargement', defaultPath: join(app.getPath('downloads'), safeDownloadName(basename(source.name))) })
      if (result.canceled || !result.filePath) return
      if (this.tasks.some(t => samePath(t.path, result.filePath!) && (t.status === 'downloading' || t.status === 'paused' || this.active.has(t.id) || this.mega.has(t.id)))) throw new Error('Un téléchargement utilise déjà ce fichier')
      const task: DownloadTask = { id: randomUUID(), sourceId: id, title: source.title, name: source.name, path: result.filePath, received: 0, total: source.bytes, speed: 0, status: 'downloading' }
      if (gameFolder && samePath(dirname(task.path), gameFolder)) task.gameFolder = dirname(task.path)
      this.tasks.unshift(task); this.save()
      if (source.mega && !source.url) { void this.startMega(task, source.external!, source.fileId) }
      else {
        const job: HttpJob = { task, url: source.url!, page: source.external ?? undefined, gofile: source.gofile, attempts: 0, abort: new AbortController() }
        this.httpJobs.set(task.id, job)
        this.requestHttp(job)
      }
    } finally { this.starting.delete(id) }
  }
  private requestHttp(job: HttpJob): void {
    if (job.abort.signal.aborted) return
    if (job.task.status === 'paused') { job.retry = setTimeout(() => this.requestHttp(job), 500); return }
    job.attempts++
    const timer = setTimeout(() => {
      this.pending.delete(job.url); this.expired.add(job.url)
      if (job.gofile && job.attempts < 3) void this.retryGoFile(job)
      else this.failHttp(job, 'L’hébergeur ne répond pas. Relance le téléchargement.')
    }, 60_000)
    timer.unref(); this.pending.set(job.url, { id: job.task.id, path: job.task.path, timer })
    try { this.session.downloadURL(job.url) }
    catch (e) { this.failHttp(job, message(e)) }
  }
  private async retryGoFile(job: HttpJob): Promise<void> {
    if (job.abort.signal.aborted) return
    if (job.attempts >= 3) { this.openGoFile(job); return }
    job.task.notice = `GoFile prépare le téléchargement… nouvelle tentative ${job.attempts + 1}/3.`
    this.save()
    if (job.attempts === 1 && job.page && this.options.gofile) {
      try { await this.options.gofile.prepare(job.page, job.abort.signal) }
      catch { if (!job.abort.signal.aborted) { this.openGoFile(job); return } }
    }
    if (!job.abort.signal.aborted) job.retry = setTimeout(() => this.requestHttp(job), 1200)
  }
  private openGoFile(job: HttpJob): void {
    if (!this.options.gofile || !job.page) { this.failHttp(job, 'GoFile renvoie une page de préparation. Ouvre l’hébergeur puis réessaie.'); return }
    if (job.abort.signal.aborted || job.browser) return
    job.task.notice = 'Dans la fenêtre GoFile, clique sur Télécharger pour ce fichier. Le suivi reprendra ici.'
    try {
      job.browser = this.options.gofile.open(job.page, job.task.title, () => {
        if (this.httpJobs.has(job.task.id)) this.failHttp(job, 'La fenêtre GoFile a été fermée avant le départ du téléchargement.')
      })
    } catch (e) { this.failHttp(job, message(e)); return }
    job.browserTimer = setTimeout(() => this.failHttp(job, 'La préparation GoFile a expiré. Relance le téléchargement.'), 10 * 60_000)
    job.browserTimer.unref(); this.save()
  }
  private failHttp(job: HttpJob, error: string): void {
    job.task.status = 'error'; job.task.error = error; job.task.notice = undefined; job.task.speed = 0
    this.endHttp(job.task.id); this.save()
    this.options.onFinished?.(job.task)
  }
  private endHttp(id: string): void {
    const job = this.httpJobs.get(id)
    if (!job) return
    this.httpJobs.delete(id)
    job.abort.abort(); clearTimeout(job.retry); clearTimeout(job.browserTimer)
    const pending = this.pending.get(job.url)
    if (pending?.id === id) { clearTimeout(pending.timer); this.pending.delete(job.url) }
    if (job.browser) { const browser = job.browser; setImmediate(() => browser.close()) }
  }
  stop(): void {
    this.options.stopSecurity?.()
    for (const job of [...this.httpJobs.values()]) this.failHttp(job, 'Préparation interrompue à la fermeture.')
    this.options.gofile?.dispose()
  }
  private async startMega(task: DownloadTask, url: string, fileId: string) {
    const abort = new AbortController()
    this.mega.set(task.id, { abort })
    try {
      // Bibliothèque MEGA chargée au premier téléchargement MEGA seulement.
      const mega = await import('megajs')
      if (abort.signal.aborted) return
      const root = mega.File.fromURL(url)
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([root.loadAttributes(), new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('MEGA ne répond pas. Réessaie plus tard.')), 30_000)
          timer.unref()
          abort.signal.addEventListener('abort', () => reject(new Error('Téléchargement arrêté')), { once: true })
        })])
      } finally { clearTimeout(timer) }
      if (abort.signal.aborted) return
      const findFile = (file: File): File | undefined => {
        const downloadId = file.downloadId as string | string[]
        if (!file.directory && (file.nodeId === fileId || (Array.isArray(downloadId) ? downloadId[1] === fileId : downloadId === fileId) || file.name === task.name)) return file
        for (const child of file.children ?? []) { const found = findFile(child); if (found) return found }
      }
      const file = root.directory ? findFile(root) : root
      if (!file) throw new Error('Fichier introuvable dans le dossier MEGA. Le lien a peut-être changé.')
      task.total = file.size ?? task.total
      // Nom absent du catalogue : celui du fichier MEGA donne l'extension (archive à extraire ensuite).
      const ext = file.name ? extname(file.name) : ''
      if (ext && !extname(task.name)) {
        if (!task.path.toLowerCase().endsWith(ext.toLowerCase())) task.path += ext
        task.name = file.name!
        this.save()
      }
      // Des blocs plus grands amortissent la latence des requêtes sur les grosses archives. 16 connexions :
      // 3 à 4 fois plus rapide que 8 (voir rapports/benchmark-hebergeurs.md), sans gain net au-delà.
      // Garder le déchiffrement et la vérification d'intégrité assurés par megajs.
      const stream = file.download({
        maxConnections: 16,
        initialChunkSize: 1024 * 1024,
        chunkSizeIncrement: 1024 * 1024,
        maxChunkSize: 8 * 1024 * 1024
      })
      const control: { stream: Readable; abort: AbortController; release?: () => void } = { stream, abort }
      this.mega.set(task.id, control)
      let lastBytes = 0, lastAt = Date.now()
      const markProgress = () => this.lastProgress.set(task.id, Date.now())
      const meter = new Transform({ highWaterMark: 1024 * 1024, transform(chunk, _encoding, callback) {
        const forward = () => {
          task.received += chunk.length
          markProgress()
          const now = Date.now()
          if (now - lastAt > 500) { task.speed = (task.received - lastBytes) / ((now - lastAt) / 1000); lastBytes = task.received; lastAt = now }
          callback(null, chunk)
        }
        // La contre-pression bloque aussi les requêtes MEGA après les blocs déjà en vol.
        if (task.status === 'paused') control.release = forward
        else forward()
      } })
      const transfer = pipeline(stream, meter, createWriteStream(task.path + '.appjeux-part', { highWaterMark: 1024 * 1024 }), { signal: abort.signal })
      if (task.status === 'paused') stream.pause()
      await transfer
      await rename(task.path + '.appjeux-part', task.path)
      task.status = 'completed'; task.total = task.received; task.error = undefined
    } catch (e) { if (task.status !== 'cancelled') { task.status = 'error'; task.error = `MEGA : ${message(e)}` } }
    finally {
      this.mega.delete(task.id); this.lastProgress.delete(task.id); task.speed = 0; task.resumable = false
      if (task.status !== 'completed') await this.cleanupPart(task, task.path + '.appjeux-part')
      this.save()
    }
    if (task.status === 'completed') await this.finishTask(task)
    else if (task.status === 'error') this.options.onFinished?.(task)
  }
  private finishTask(task: DownloadTask, allowUnverified = false): Promise<void> {
    if (!this.options.onComplete || this.processing.has(task.id)) return Promise.resolve()
    this.processing.add(task.id)
    task.importStatus = 'waiting'; task.importMessage = 'En attente du scan automatique…'
    this.save()
    const job = this.importQueue.then(async () => {
      try { await this.options.onComplete!(task, this.tasks, this.sources, allowUnverified, () => this.save()) }
      catch (e) { task.importStatus = 'error'; task.importMessage = message(e) }
      finally { this.processing.delete(task.id); this.save() }
      // Parties en attente des autres (popup au dernier fichier) et extraction suspendue (fenêtre de choix) : rien ici.
      if (task.importStatus !== 'waiting' && task.importStatus !== 'blocked') this.options.onFinished?.(task)
    })
    this.importQueue = job
    // Extraction suspendue par VirusTotal : le choix est proposé tout de suite, sans aller dans Téléchargements.
    return job.then(() => { if (!allowUnverified) this.askUnverified(task) })
  }
  /** Fenêtre de choix après un avertissement VirusTotal : continuer l'extraction ou décider plus tard. */
  private askUnverified(task: DownloadTask): void {
    if (task.importStatus !== 'blocked' || task.status !== 'completed' || this.asking.has(task.id)) return
    this.asking.add(task.id)
    const flagged = task.virusTotal?.status === 'flagged'
    void this.ask({
      tone: 'warning',
      title: 'Avertissement VirusTotal',
      message: flagged ? `VirusTotal signale des détections pour « ${task.title} ». Extraire quand même ?` : `La vérification VirusTotal de « ${task.title} » n’est pas concluante. Extraire quand même ?`,
      detail: (task.virusTotal?.message ?? task.importMessage ?? 'Aucun verdict antivirus disponible.') + '\nConsulte le rapport VirusTotal en cas de doute. Le choix reste possible plus tard depuis Téléchargements.',
      buttons: ['Plus tard', 'Extraire quand même'], defaultId: 0, cancelId: 0
    })
      .then(async response => { if (response === 1 && task.importStatus === 'blocked') await this.finishTask(task, true) })
      .catch(() => undefined)
      .finally(() => this.asking.delete(task.id))
  }
  private checkTask(task: DownloadTask, upload: boolean): void {
    if (!this.options.onSecurityCheck) throw new Error('Module VirusTotal indisponible.')
    if (task.status !== 'completed') throw new Error('Attends la fin du téléchargement avant la vérification.')
    if (task.archiveDeleted) throw new Error('L’archive a été supprimée après extraction. Son rapport précédent reste consultable.')
    if (this.processing.has(task.id)) return
    this.processing.add(task.id)
    const previous = task.importStatus
    task.importStatus = 'checking'; task.importMessage = 'Vérification VirusTotal en attente…'; this.save()
    const job = this.importQueue.then(async () => {
      try {
        await this.options.onSecurityCheck!(task, upload, () => this.save())
        task.importStatus = task.gameId ? previous : task.virusTotal?.status === 'no-detections' ? 'manual' : 'blocked'
        task.importMessage = task.gameId ? 'Le jeu est déjà dans ta bibliothèque.' : task.virusTotal?.status === 'no-detections' ? 'Vérification terminée. Tu peux extraire et scanner le jeu.' : 'Extraction en attente d’une vérification complète.'
      } catch (e) { task.importStatus = 'error'; task.importMessage = message(e) }
      finally { this.processing.delete(task.id); this.save() }
    })
    this.importQueue = job
    void job.then(() => this.askUnverified(task))
  }
  action(id: string, action: DownloadAction): void | Promise<void> {
    const task = this.tasks.find(t => t.id === id)
    if (!task) throw new Error('Téléchargement inconnu')
    if (action === 'restart' || (action === 'resume' && (task.status === 'cancelled' || (task.status === 'error' && !task.resumable)))) return this.restart(task)
    if (action === 'security-report') {
      if (!/^[a-f0-9]{64}$/.test(task.virusTotal?.sha256 ?? '')) throw new Error('Calcule d’abord l’empreinte du fichier.')
      return shell.openExternal('https://www.virustotal.com/gui/file/' + task.virusTotal!.sha256)
    }
    if (action === 'check') { this.checkTask(task, false); return }
    if (action === 'remove') return this.remove(task)
    if (action === 'upload-scan') {
      if (this.processing.has(task.id)) return
      return this.ask({ tone: 'warning', title: 'Envoyer à VirusTotal', message: 'Envoyer cette archive au service public VirusTotal ?', detail: 'Son contenu sera transmis à VirusTotal et pourra être partagé avec ses partenaires et utilisateurs autorisés. N’envoie pas de fichiers personnels ou confidentiels. La recherche par empreinte n’envoie pas l’archive.', buttons: ['Annuler', 'Envoyer l’archive'], defaultId: 0, cancelId: 0 }).then(response => { if (response === 1) this.checkTask(task, true) })
    }
    if (action === 'import-unverified') {
      if (task.status !== 'completed' || this.processing.has(task.id)) return
      return this.ask({ tone: 'warning', title: 'Extraction sans validation antivirus', message: 'Extraire malgré la vérification incomplète ou les détections ?', detail: (task.virusTotal?.message ?? task.importMessage ?? 'Aucun verdict antivirus disponible.') + '\nLes autres parties de cette archive peuvent aussi être non vérifiées. Consulte les rapports avant de continuer.', buttons: ['Annuler', 'Extraire quand même'], defaultId: 0, cancelId: 0 }).then(async response => { if (response === 1) await this.finishTask(task, true) })
    }
    if (action === 'import') {
      if (task.status !== 'completed') throw new Error('Attends la fin du téléchargement avant de scanner')
      return this.finishTask(task)
    }
    if (action === 'host') {
      const source = this.sources.find(s => s.id === task.sourceId)
      if (!source?.external?.startsWith('https://')) throw new Error('Page de l’hébergeur indisponible')
      return shell.openExternal(hosterPage(source.external))
    }
    if (action === 'show') {
      if (task.archiveDeleted) {
        const folder = task.gameFolder || dirname(task.path)
        if (!existsSync(folder)) throw new Error('Le dossier du jeu a été déplacé ou supprimé')
        return shell.openPath(folder).then(error => { if (error) throw new Error(error) })
      }
      // Pendant le transfert, le fichier porte encore son nom provisoire.
      const shown = existsSync(task.path) ? task.path : existsSync(task.path + '.appjeux-part') ? task.path + '.appjeux-part' : null
      if (!shown) throw new Error('Le fichier a été déplacé ou supprimé')
      shell.showItemInFolder(shown); return
    }
    if (!['pause', 'resume', 'cancel'].includes(action)) throw new Error('Commande de téléchargement inconnue')
    if (task.status === 'completed') throw new Error('Ce téléchargement est terminé')
    const mega = this.mega.get(id)
    if (mega) {
      if (action === 'pause') { mega.stream?.pause(); task.status = 'paused'; task.speed = 0 }
      if (action === 'resume') { task.status = 'downloading'; const release = mega.release; mega.release = undefined; release?.(); mega.stream?.resume() }
      if (action === 'cancel') { task.status = 'cancelled'; task.speed = 0; task.resumable = false; mega.abort.abort() }
      this.save(); return
    }
    const job = this.httpJobs.get(id)
    if (job) {
      task.status = action === 'cancel' ? 'cancelled' : action === 'pause' ? 'paused' : 'downloading'
      task.speed = 0
      if (action === 'cancel') { task.notice = undefined; this.expired.add(job.url); this.endHttp(id) }
      this.save(); return
    }
    const pendingEntry = [...this.pending.entries()].find(([, p]) => p.id === id)
    if (pendingEntry) {
      task.status = action === 'cancel' ? 'cancelled' : action === 'pause' ? 'paused' : 'downloading'
      task.speed = 0
      this.save(); return
    }
    const item = this.active.get(id)
    if (!item) throw new Error('Téléchargement en préparation ou terminé. Relance-le si nécessaire.')
    if (action === 'pause') { item.pause(); task.status = 'paused'; task.speed = 0 }
    if (action === 'resume') {
      if (!item.canResume()) throw new Error('Le serveur ne permet pas la reprise. Arrête puis relance le téléchargement.')
      item.resume(); task.status = 'downloading'; task.error = undefined; task.resumable = false
    }
    if (action === 'cancel') item.cancel()
    this.save()
  }

  private cleanupPart(task: DownloadTask, path: string): Promise<void> {
    const work = unlink(path).catch(() => undefined).finally(() => { if (this.cleanup.get(task.id) === work) this.cleanup.delete(task.id) })
    this.cleanup.set(task.id, work)
    return work
  }

  private async restart(task: DownloadTask): Promise<void> {
    if (task.status !== 'cancelled' && task.status !== 'error') throw new Error('Arrête le transfert avant de le relancer')
    if (task.resumable) throw new Error('Arrête ou reprends ce transfert avant de le relancer')
    // L'arrêt du flux et le nettoyage du morceau doivent finir avant de réutiliser le même chemin.
    for (let i = 0; i < 50 && (this.active.has(task.id) || this.mega.has(task.id)); i++) await new Promise(resolve => setTimeout(resolve, 100))
    if (this.active.has(task.id) || this.mega.has(task.id)) throw new Error('Le transfert précédent finit de s’arrêter. Réessaie dans un instant.')
    await this.cleanup.get(task.id)
    await this.start(task.sourceId)
  }

  private historyEntry(task: DownloadTask): boolean {
    return canClearDownloadHistory(task) && !this.active.has(task.id) && !this.mega.has(task.id) && !this.httpJobs.has(task.id) &&
      !this.processing.has(task.id) && !this.asking.has(task.id) && !this.cleanup.has(task.id) && !this.starting.has(task.sourceId)
  }

  async clearHistory(): Promise<number> {
    const ids = new Set(this.tasks.filter(t => this.historyEntry(t)).map(t => t.id))
    if (!ids.size) return 0
    const answer = await this.ask({ tone: 'info', title: 'Effacer l’historique', message: `Retirer ${ids.size} téléchargement${ids.size > 1 ? 's' : ''} de l’historique ?`, detail: 'Les fichiers et les jeux sont conservés. Les transferts, vérifications et extractions en cours restent dans la liste.', buttons: ['Annuler', 'Effacer l’historique'], defaultId: 0, cancelId: 0 })
    if (answer !== 1) return 0
    const before = this.tasks.length
    this.tasks = this.tasks.filter(t => !ids.has(t.id) || !this.historyEntry(t))
    this.save()
    return before - this.tasks.length
  }
  /** Retire un téléchargement de la liste (en l'arrêtant s'il est en cours), avec ou sans son fichier. */
  private async remove(task: DownloadTask): Promise<void> {
    if (this.processing.has(task.id)) throw new Error('Vérification ou extraction en cours : attends sa fin avant de supprimer ce téléchargement.')
    const hasFile = !task.archiveDeleted && existsSync(task.path)
    const running = task.status === 'downloading' || task.status === 'paused'
    const buttons = ['Annuler', 'Retirer de la liste', ...(hasFile ? ['Retirer et supprimer le fichier'] : [])]
    const response = await this.ask({
      tone: hasFile ? 'danger' : 'info', title: 'Supprimer le téléchargement', message: `Supprimer « ${task.name} » des téléchargements ?`,
      detail: (running ? 'Le transfert en cours sera arrêté. ' : '') + (hasFile ? 'Le fichier peut rester sur le disque ou être supprimé. Le jeu déjà ajouté à la Bibliothèque n’est pas touché.' : 'Le jeu déjà ajouté à la Bibliothèque n’est pas touché.'),
      buttons, defaultId: 1, cancelId: 0
    })
    if (response === 0) return
    if (running) { try { await this.action(task.id, 'cancel') } catch { /* déjà arrêté */ } }
    this.tasks = this.tasks.filter(t => t !== task)
    this.save()
    if (response === 2) await unlink(task.path).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw new Error('Retiré de la liste, mais le fichier n’a pas pu être supprimé : ' + message(e)) })
  }
}
