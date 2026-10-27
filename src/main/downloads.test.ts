import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PassThrough } from 'node:stream'
import type { Session } from 'electron'
import type { DownloadTask } from '@shared/types'

const mocks = vi.hoisted(() => ({ getPath: vi.fn(), dialog: vi.fn(), confirm: vi.fn(), show: vi.fn(), openPath: vi.fn(), external: vi.fn(), mega: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath: mocks.getPath }, dialog: { showSaveDialog: mocks.dialog, showMessageBox: mocks.confirm }, shell: { showItemInFolder: mocks.show, openPath: mocks.openPath, openExternal: mocks.external } }))
vi.mock('megajs', () => ({ File: { fromURL: mocks.mega } }))
import { Downloads } from './downloads'
import { downloadFolderFor } from '@shared/downloadFolders'
import { DEFAULT_SETTINGS } from './store'

class Item extends EventEmitter {
  paused = false
  received = 0
  total = 1000
  mime = 'application/octet-stream'
  resumable = true
  path = ''
  constructor(public url: string) { super() }
  getURLChain() { return [this.url, 'https://cdn.example.test/final'] }
  getMimeType() { return this.mime }
  setSavePath(p: string) { this.path = p }
  isPaused() { return this.paused }
  getReceivedBytes() { return this.received }
  getTotalBytes() { return this.total }
  getCurrentBytesPerSecond() { return 200 }
  pause() { this.paused = true }
  canResume() { return this.resumable }
  resume() { this.paused = false }
  cancel() { this.emit('done', {}, 'cancelled') }
}

let directory: string
let session: EventEmitter & { downloadURL: ReturnType<typeof vi.fn> }
let downloads: Downloads
let direct: string
let megaId: string
function attach() {
  const item = new Item(session.downloadURL.mock.calls.at(-1)![0])
  session.emit('will-download', {}, item)
  return item
}
beforeEach(() => {
  vi.clearAllMocks()
  directory = mkdtempSync(join(tmpdir(), 'appjeux-download-test-'))
  mocks.getPath.mockReturnValue(directory)
  mocks.dialog.mockResolvedValue({ canceled: false, filePath: join(directory, 'game.rar') })
  session = Object.assign(new EventEmitter(), { downloadURL: vi.fn() })
  downloads = new Downloads(session as unknown as Session)
  direct = downloads.listSources().find(s => s.title === 'Low-Budget Repairs')!.id
  megaId = downloads.listSources().find(s => s.title === 'Poly Bridge 2')!.id
})
afterEach(() => {
  downloads.stop()
  vi.useRealTimers()
  // Chemin absolu créé par mkdtemp et limité à notre préfixe dans le dossier temporaire.
  if (directory.startsWith(join(tmpdir(), 'appjeux-download-test-'))) rmSync(directory, { recursive: true, force: true })
})

describe('Gestionnaire de téléchargements', () => {
  it('relance un transfert arrêté après nettoyage du morceau sans réutiliser son état annulé', async () => {
    await downloads.start(direct)
    const first = attach(), previous = downloads.list()[0]
    writeFileSync(first.path, 'old partial data')
    downloads.action(previous.id, 'cancel')
    await downloads.action(previous.id, 'restart')
    const restarted = downloads.list()[0]
    expect(restarted.id).not.toBe(previous.id)
    expect(restarted.sourceId).toBe(previous.sourceId)
    expect(restarted.status).toBe('downloading')
    expect(restarted.received).toBe(0)
    const next = attach()
    writeFileSync(next.path, 'new partial data')
    await new Promise(resolve => setImmediate(resolve))
    expect(readFileSync(next.path, 'utf8')).toBe('new partial data')
    expect(previous.status).toBe('cancelled')
    next.cancel()
  })
  it('efface seulement les lignes inactives après confirmation, sans supprimer les fichiers', async () => {
    await downloads.start(direct)
    const active = attach(), running = downloads.list()[0]
    const archive = join(directory, 'kept.rar'); writeFileSync(archive, 'keep')
    const history: DownloadTask[] = [
      { ...running, id: 'completed', status: 'completed', path: archive, gameId: 'installed', importStatus: 'added' },
      { ...running, id: 'cancelled', status: 'cancelled', path: archive },
      { ...running, id: 'extracting', status: 'completed', path: archive, importStatus: 'extracting' },
      { ...running, id: 'resumable', status: 'error', resumable: true, path: archive }
    ]
    downloads.list().push(...history)
    mocks.confirm.mockResolvedValue({ response: 0 })
    expect(await downloads.clearHistory()).toBe(0)
    expect(downloads.list()).toHaveLength(5)
    mocks.confirm.mockResolvedValue({ response: 1 })
    expect(await downloads.clearHistory()).toBe(2)
    expect(downloads.list().map(t => t.id)).toEqual([running.id, 'extracting', 'resumable'])
    expect(readFileSync(archive, 'utf8')).toBe('keep')
    expect(JSON.parse(readFileSync(join(directory, 'telechargements.json'), 'utf8'))).toHaveLength(3)
    active.cancel()
  })
  it('protège une ligne redevenue active pendant la confirmation de nettoyage', async () => {
    const task: DownloadTask = { id: 'old', sourceId: direct, title: 'Doom', name: 'doom.rar', path: join(directory, 'doom.rar'), status: 'cancelled', received: 0, total: 100, speed: 0 }
    downloads.list().push(task)
    let confirm!: (value: { response: number }) => void
    mocks.confirm.mockImplementation(() => new Promise(resolve => { confirm = resolve }))
    const cleared = downloads.clearHistory()
    task.status = 'paused'
    confirm({ response: 1 })
    expect(await cleared).toBe(0)
    expect(downloads.list()).toContain(task)
  })
  it('enregistre les ROM Switch dans le dossier Eden et garde les téléchargements PC séparés', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-27T00:00:00Z'))
    const pcFolder = join(directory, 'PC')
    const switchFolder = join(directory, 'Switch', 'Games')
    const settings = { ...DEFAULT_SETTINGS, downloadFolder: pcFolder, emulation: { ...DEFAULT_SETTINGS.emulation, folders: [{ path: switchFolder, system: 'switch' as const }] } }
    const configured = new Downloads(session as unknown as Session, { folder: sourceId => downloadFolderFor(settings, sourceId) })
    try {
      const rom = configured.listSources().find(s => s.id.startsWith('nx:') && /\.nsp$/i.test(s.name))!
      await configured.start(rom.id)
      const task = configured.list()[0]
      expect(task.path).toBe(join(switchFolder, rom.name))
      expect(task.gameFolder).toBe(switchFolder)
      expect(mocks.dialog).not.toHaveBeenCalled()
      await configured.start(direct)
      expect(configured.list()[0].path.startsWith(pcFolder)).toBe(true)
      expect(downloadFolderFor(settings, direct)).toBe(pcFolder)
    } finally { configured.stop() }
  })
  it('ouvre le dossier du jeu après suppression de l’archive', async () => {
    writeFileSync(join(directory, 'telechargements.json'), JSON.stringify([{ id: 'old', path: join(directory, 'deleted.rar'), gameFolder: directory, archiveDeleted: true, status: 'completed' }]))
    const configured = new Downloads(session as unknown as Session)
    mocks.openPath.mockResolvedValue('')
    await configured.action('old', 'show')
    expect(mocks.openPath).toHaveBeenCalledWith(directory)
    expect(mocks.show).not.toHaveBeenCalled()
  })
  it('exige une confirmation pour l’envoi à VirusTotal et le contournement de la vérification', async () => {
    writeFileSync(join(directory, 'telechargements.json'), JSON.stringify([{ id: 'old', sourceId: direct, name: 'game.rar', path: join(directory, 'game.rar'), status: 'completed', speed: 0 }]))
    const onSecurityCheck = vi.fn(async () => {}), onComplete = vi.fn(async () => {})
    const configured = new Downloads(session as unknown as Session, { onSecurityCheck, onComplete })
    mocks.confirm.mockResolvedValue({ response: 0 })
    await configured.action('old', 'upload-scan'); await configured.action('old', 'import-unverified')
    expect(onSecurityCheck).not.toHaveBeenCalled(); expect(onComplete).not.toHaveBeenCalled()
    mocks.confirm.mockResolvedValue({ response: 1 })
    await configured.action('old', 'upload-scan')
    await vi.waitFor(() => expect(onSecurityCheck).toHaveBeenCalledOnce())
    expect(onSecurityCheck).toHaveBeenCalledWith(expect.anything(), true, expect.any(Function))
    await vi.waitFor(() => expect(configured.hasActive()).toBe(false))
    await configured.action('old', 'import-unverified')
    expect(onComplete).toHaveBeenCalledOnce(); expect(onComplete).toHaveBeenCalledWith(expect.anything(), expect.any(Array), expect.any(Array), true, expect.any(Function))
    configured.stop()
  })
  it('conserve les résultats et signale une vérification interrompue au redémarrage', () => {
    writeFileSync(join(directory, 'telechargements.json'), JSON.stringify([{ id: 'old', path: 'game.rar', status: 'completed', importStatus: 'checking', virusTotal: { status: 'uploading', sha256: 'b'.repeat(64) } }]))
    const restored = new Downloads(session as unknown as Session).list()[0]
    expect(restored.importStatus).toBe('error'); expect(restored.virusTotal?.status).toBe('error')
    expect(restored.virusTotal?.sha256).toBe('b'.repeat(64))
  })
  it('prépare GoFile après une page HTML puis reprend le même téléchargement avec la vraie archive', async () => {
    vi.useFakeTimers()
    const prepare = vi.fn(async () => {})
    const configured = new Downloads(session as unknown as Session, { gofile: { prepare, open: vi.fn(), dispose: vi.fn() } })
    await configured.start(direct)
    const html = new Item(session.downloadURL.mock.calls.at(-1)![0]); html.mime = 'text/html'
    session.emit('will-download', {}, html)
    expect(html.path).toBe(''); expect(prepare).toHaveBeenCalledTimes(1)
    expect(configured.list()[0].notice).toContain('GoFile')
    await vi.advanceTimersByTimeAsync(1201)
    const archive = attach(), task = configured.list()[0]
    expect(archive.path).toBe(join(directory, 'game.rar.appjeux-part')); expect(task.notice).toBeUndefined()
    archive.received = 1000; writeFileSync(archive.path, 'x'); archive.emit('done', {}, 'completed')
    await vi.advanceTimersByTimeAsync(65_000)
    expect(task.status).toBe('completed'); expect(configured.list()).toHaveLength(1)
    expect(session.downloadURL).toHaveBeenCalledTimes(2)
    configured.stop()
  })
  it('arrête la préparation GoFile sans relancer après une annulation', async () => {
    vi.useFakeTimers()
    let release!: () => void
    const prepare = vi.fn((_page: string, _signal: AbortSignal) => new Promise<void>(resolve => { release = resolve }))
    const configured = new Downloads(session as unknown as Session, { gofile: { prepare, open: vi.fn(), dispose: vi.fn() } })
    await configured.start(direct)
    const html = new Item(session.downloadURL.mock.calls[0][0]); html.mime = 'text/html'
    session.emit('will-download', {}, html)
    configured.action(configured.list()[0].id, 'cancel')
    expect(prepare.mock.calls[0][1].aborted).toBe(true)
    release(); await vi.advanceTimersByTimeAsync(5000)
    expect(session.downloadURL).toHaveBeenCalledTimes(1)
    expect(configured.list()[0].status).toBe('cancelled'); expect(configured.hasActive()).toBe(false)
    configured.stop()
  })
  it('attend la reprise si la préparation GoFile a été mise en pause', async () => {
    vi.useFakeTimers()
    const configured = new Downloads(session as unknown as Session, { gofile: { prepare: vi.fn(async () => {}), open: vi.fn(), dispose: vi.fn() } })
    await configured.start(direct)
    const html = new Item(session.downloadURL.mock.calls[0][0]); html.mime = 'text/html'
    session.emit('will-download', {}, html)
    const task = configured.list()[0]; configured.action(task.id, 'pause')
    await vi.advanceTimersByTimeAsync(2500)
    expect(session.downloadURL).toHaveBeenCalledTimes(1)
    configured.action(task.id, 'resume'); await vi.advanceTimersByTimeAsync(501)
    expect(session.downloadURL).toHaveBeenCalledTimes(2)
    const archive = attach(); archive.cancel(); configured.stop()
  })
  it('récupère le téléchargement de la fenêtre GoFile en refusant les autres fichiers', async () => {
    vi.useFakeTimers()
    const close = vi.fn(), open = vi.fn(() => ({ id: 42, close }))
    const configured = new Downloads(session as unknown as Session, { gofile: { prepare: vi.fn(async () => { throw new Error('Site à ouvrir') }), open, dispose: vi.fn() } })
    await configured.start(direct)
    const url = session.downloadURL.mock.calls[0][0], html = new Item(url); html.mime = 'text/html'
    session.emit('will-download', {}, html); await vi.advanceTimersByTimeAsync(0)
    expect(open).toHaveBeenCalledTimes(1)
    const wrong = new Item('https://store1.gofile.io/download/web/other/unrelated.rar')
    session.emit('will-download', {}, wrong, { id: 42 }); expect(wrong.path).toBe('')
    const archive = new Item(url)
    session.emit('will-download', {}, archive, { id: 42 })
    await vi.advanceTimersByTimeAsync(0)
    expect(archive.path).toBe(join(directory, 'game.rar.appjeux-part')); expect(close).toHaveBeenCalledTimes(1)
    archive.cancel(); configured.stop()
  })
  it('utilise le dossier mémorisé et crée un sous-dossier de jeu sans redemander le fichier', async () => {
    const configured = new Downloads(session as unknown as Session, { folder: () => join(directory, 'Mes jeux') })
    await configured.start(direct)
    const item = attach()
    expect(mocks.dialog).not.toHaveBeenCalled()
    expect(item.path).toContain(join('Mes jeux', 'Low-Budget Repairs'))
    expect(existsSync(join(directory, 'Mes jeux', 'Low-Budget Repairs'))).toBe(true)
    item.cancel()
  })
  it('déclenche le traitement seulement après une fin réussie et conserve une erreur de scan séparément', async () => {
    const onComplete = vi.fn(async () => { throw new Error('Archive invalide') })
    const configured = new Downloads(session as unknown as Session, { onComplete })
    await configured.start(direct)
    const item = attach(), task = configured.list()[0]
    item.received = 1000; writeFileSync(item.path, 'x'); item.emit('done', {}, 'completed')
    await vi.waitFor(() => expect(task.importStatus).toBe('error'))
    expect(task.status).toBe('completed'); expect(task.importMessage).toBe('Archive invalide')
    expect(onComplete).toHaveBeenCalledTimes(1)
    await configured.action(task.id, 'import')
    expect(onComplete).toHaveBeenCalledTimes(2)
  })
  it('propose de continuer après un avertissement VirusTotal, puis extrait sur accord', async () => {
    const onComplete = vi.fn(async (task: DownloadTask, _tasks: DownloadTask[], _sources: unknown, allowUnverified: boolean) => {
      task.importStatus = allowUnverified ? 'added' : 'blocked'
    })
    mocks.confirm.mockResolvedValue({ response: 1 })
    const configured = new Downloads(session as unknown as Session, { onComplete })
    await configured.start(direct)
    const item = attach(), task = configured.list()[0]
    item.received = 1000; writeFileSync(item.path, 'x'); item.emit('done', {}, 'completed')
    await vi.waitFor(() => expect(task.importStatus).toBe('added'))
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(mocks.confirm.mock.calls[0][0].buttons).toEqual(['Plus tard', 'Extraire quand même'])
    expect(onComplete.mock.calls.map(c => c[3])).toEqual([false, true])
  })
  it('laisse l’extraction suspendue si le choix est remis à plus tard', async () => {
    const onComplete = vi.fn(async (task: DownloadTask) => { task.importStatus = 'blocked' })
    mocks.confirm.mockResolvedValue({ response: 0 })
    const configured = new Downloads(session as unknown as Session, { onComplete })
    await configured.start(direct)
    const item = attach(), task = configured.list()[0]
    item.received = 1000; writeFileSync(item.path, 'x'); item.emit('done', {}, 'completed')
    await vi.waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(1))
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(task.importStatus).toBe('blocked'); expect(onComplete).toHaveBeenCalledTimes(1)
  })
  it('ne lance aucun scan après un téléchargement arrêté', async () => {
    const onComplete = vi.fn(async () => {})
    const configured = new Downloads(session as unknown as Session, { onComplete })
    await configured.start(direct); const item = attach(); item.cancel()
    expect(onComplete).not.toHaveBeenCalled()
  })
  it('ne lance rien si le choix du fichier est annulé', async () => {
    mocks.dialog.mockResolvedValue({ canceled: true })
    await downloads.start(direct)
    expect(downloads.list()).toEqual([])
    expect(session.downloadURL).not.toHaveBeenCalled()
  })
  it('suit le débit, la progression, pause/reprise et conserve la fin dans l’historique', async () => {
    await downloads.start(direct)
    const item = attach(), task = downloads.list()[0]
    item.received = 250; item.emit('updated', {}, 'progressing')
    expect(task.received).toBe(250); expect(task.total).toBe(1000); expect(task.speed).toBe(200)
    downloads.action(task.id, 'pause')
    expect(item.paused).toBe(true); expect(task.status).toBe('paused'); expect(task.speed).toBe(0)
    downloads.action(task.id, 'resume')
    expect(item.paused).toBe(false); expect(task.status).toBe('downloading')
    item.received = 1000; writeFileSync(item.path, 'x'); item.emit('done', {}, 'completed')
    expect(task.status).toBe('completed'); expect(task.received).toBe(1000)
    // Le nom final n'apparaît qu'une fois le transfert terminé.
    expect(readFileSync(join(directory, 'game.rar'), 'utf8')).toBe('x'); expect(existsSync(item.path)).toBe(false)
    const persisted = JSON.parse(readFileSync(join(directory, 'telechargements.json'), 'utf8'))
    expect(persisted[0].status).toBe('completed'); expect(downloads.hasActive()).toBe(false)
  })
  it('refuse les doublons et les chemins déjà utilisés, même avec une casse différente', async () => {
    await downloads.start(direct); const item = attach()
    await expect(downloads.start(direct)).rejects.toThrow('déjà en cours')
    const other = downloads.listSources().find(s => s.direct && s.id !== direct)!
    mocks.dialog.mockResolvedValue({ canceled: false, filePath: join(directory, 'GAME.RAR') })
    await expect(downloads.start(other.id)).rejects.toThrow('utilise déjà ce fichier')
    item.cancel()
  })
  it('ne sauvegarde pas une page HTML et limite à trois les tentatives GoFile', async () => {
    vi.useFakeTimers()
    await downloads.start(direct)
    for (let attempt = 0; attempt < 3; attempt++) {
      const item = new Item(session.downloadURL.mock.calls.at(-1)![0]); item.mime = 'text/html'
      session.emit('will-download', {}, item)
      expect(item.path).toBe('')
      if (attempt < 2) await vi.advanceTimersByTimeAsync(1201)
    }
    expect(downloads.list()[0].status).toBe('error')
    expect(session.downloadURL).toHaveBeenCalledTimes(3); expect(downloads.hasActive()).toBe(false)
  })
  it('permet de reprendre une interruption et signale une reprise refusée', async () => {
    await downloads.start(direct); const item = attach(), task = downloads.list()[0]
    item.emit('updated', {}, 'interrupted')
    expect(task.resumable).toBe(true)
    item.resumable = false
    expect(() => downloads.action(task.id, 'resume')).toThrow('ne permet pas la reprise')
    item.resumable = true; downloads.action(task.id, 'resume')
    expect(task.status).toBe('downloading'); expect(task.error).toBeUndefined()
    downloads.action(task.id, 'cancel'); expect(task.status).toBe('cancelled')
  })
  it('annule aussi un transfert arrêté avant la réponse du serveur', async () => {
    await downloads.start(direct)
    downloads.action(downloads.list()[0].id, 'cancel')
    const item = attach()
    expect(item.path).toBe(''); expect(downloads.list()[0].status).toBe('cancelled')
  })
  it('termine proprement une attente trop longue et refuse la réponse tardive', async () => {
    vi.useFakeTimers()
    await downloads.start(direct)
    await vi.advanceTimersByTimeAsync(190_000)
    expect(downloads.list()[0].status).toBe('error')
    const item = attach(); expect(item.path).toBe('')
  })
  it('restaure un historique interrompu sans prétendre que le transfert continue', () => {
    writeFileSync(join(directory, 'telechargements.json'), JSON.stringify([{ id: 'old', path: 'game.rar', status: 'paused', speed: 42, resumable: true }]))
    const restored = new Downloads(session as unknown as Session).list()[0]
    expect(restored.status).toBe('error'); expect(restored.speed).toBe(0); expect(restored.resumable).toBe(false)
  })
  it('résout le bon fichier MEGA dans un dossier et écrit le flux sans toucher au fichier final avant la fin', async () => {
    const stream = new PassThrough()
    const child = { directory: false, downloadId: ['folder', 'leACgIBI'], name: 'Poly Bridge 2.exe', size: 6, download: vi.fn(() => stream) }
    mocks.mega.mockReturnValue({ directory: true, children: [{ directory: true, children: [child] }], loadAttributes: async () => {} })
    await downloads.start(megaId)
    await vi.waitFor(() => expect(child.download).toHaveBeenCalled())
    expect(child.download).toHaveBeenCalledWith({ maxConnections: 16, initialChunkSize: 1024 * 1024, chunkSizeIncrement: 1024 * 1024, maxChunkSize: 8 * 1024 * 1024 })
    const task = downloads.list()[0]
    stream.write(Buffer.from('abc'))
    downloads.action(task.id, 'pause'); expect(task.status).toBe('paused')
    expect(stream.isPaused()).toBe(true); expect(existsSync(task.path)).toBe(false)
    // Même une reprise du flux par un événement drain ne doit pas contourner la pause.
    stream.resume(); stream.write(Buffer.from('def'))
    await new Promise(resolve => setTimeout(resolve, 25))
    expect(task.received).toBe(3)
    downloads.action(task.id, 'resume'); stream.end()
    await vi.waitFor(() => expect(task.status).toBe('completed'))
    expect(readFileSync(task.path, 'utf8')).toBe('abcdef'); expect(task.received).toBe(6)
  })
  it('reprend de MEGA le nom d’un fichier absent du catalogue, extension comprise', async () => {
    const source = downloads.listSources().find(s => s.title === 'Scrap Mechanic')!
    expect(source.name).toBe('Scrap Mechanic')
    mocks.dialog.mockResolvedValue({ canceled: false, filePath: join(directory, 'Scrap Mechanic') })
    const stream = new PassThrough()
    const child = { directory: false, nodeId: '8bwiEQpJ', name: 'Scrap Mechanic v0.7.rar', size: 3, download: vi.fn(() => stream) }
    mocks.mega.mockReturnValue({ directory: true, children: [child], loadAttributes: async () => {} })
    await downloads.start(source.id)
    await vi.waitFor(() => expect(child.download).toHaveBeenCalled())
    const task = downloads.list()[0]
    expect(task.name).toBe('Scrap Mechanic v0.7.rar'); expect(task.path).toBe(join(directory, 'Scrap Mechanic.rar'))
    stream.end(Buffer.from('abc'))
    await vi.waitFor(() => expect(task.status).toBe('completed'))
    expect(readFileSync(task.path, 'utf8')).toBe('abc')
  })
  it('supprime au démarrage le morceau MEGA laissé par une fermeture', async () => {
    const part = join(directory, 'game.rar.appjeux-part')
    writeFileSync(part, 'partiel')
    writeFileSync(join(directory, 'telechargements.json'), JSON.stringify([{ id: 'old', path: join(directory, 'game.rar'), status: 'downloading' }]))
    new Downloads(session as unknown as Session)
    await vi.waitFor(() => expect(existsSync(part)).toBe(false))
  })
  it('affiche les erreurs MEGA et nettoie le fichier partiel', async () => {
    const stream = new PassThrough()
    mocks.mega.mockReturnValue({ directory: false, size: 50, loadAttributes: async () => {}, download: () => stream })
    await downloads.start(megaId)
    await vi.waitFor(() => expect(stream.listenerCount('error')).toBeGreaterThan(0))
    stream.destroy(new Error('Bandwidth limit reached'))
    await vi.waitFor(() => expect(downloads.list()[0].status).toBe('error'))
    expect(downloads.list()[0].error).toContain('Bandwidth limit')
    expect(existsSync(join(directory, 'game.rar.appjeux-part'))).toBe(false)
  })
})
