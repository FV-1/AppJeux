import { execFile, type ChildProcess } from 'node:child_process'
import { mkdir, open, readFile, readdir, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { DownloadTask } from '@shared/types'
import { launchHint } from './catalogueInfos'

export function safeDownloadName(value: string): string {
  let name = value.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '').slice(0, 150).trim()
  if (!name || /^\.+$/.test(name)) name = 'Jeu'
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)) name = '_' + name
  return name
}

export const isArchive = (name: string) => /\.(zip|rar|7z|tar|tar\.gz|tgz|tar\.bz2|tar\.xz)$/i.test(name)

/** Refuse les chemins absolus, remontées de dossiers et flux NTFS avant toute extraction. */
export function validateArchiveListing(list: string): void {
  for (const line of list.split(/\r?\n/).filter(Boolean)) {
    const path = line.replace(/\\/g, '/')
    if (path.startsWith('/') || path.includes(':') || path.split('/').some(p => /^\.\.[ .]*$/.test(p)) || /[\u0000-\u001f]/.test(path)) throw new Error('L’archive contient un chemin qui sort du dossier du jeu.')
    if (path.split('/').some(p => /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p))) throw new Error('L’archive contient un nom de fichier incompatible avec Windows.')
  }
}

const extractions = new Set<ChildProcess>()
export function stopExtractions(): void { for (const child of extractions) child.kill() }

function runExtractor(executable: string, args: string[], encoding: BufferEncoding = 'utf8'): Promise<string> {
  return new Promise((resolveResult, reject) => {
    const child = execFile(executable, args, { encoding, windowsHide: true, timeout: 2 * 60 * 60 * 1000, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
      extractions.delete(child)
      if (error) {
        const detail = (stderr || stdout || error.message).trim().slice(0, 600)
        const help = /dictionary size is not supported/i.test(detail)
          ? 'Installe une version récente de WinRAR : AppJeux utilisera automatiquement UnRAR. L’archive téléchargée est conservée.'
          : 'Vérifie les fichiers, l’espace disque et les éventuels mots de passe. Si le format RAR est trop récent, mets WinRAR à jour.'
        reject(new Error(`Extraction impossible : ${detail}. ${help}`))
      } else resolveResult(stdout)
    })
    extractions.add(child)
  })
}

const tarExecutable = () => process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'

function findUnrar(): string | undefined {
  if (process.platform !== 'win32') return undefined
  const folders = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')]
  return folders.filter((p): p is string => Boolean(p)).map(p => join(p, 'WinRAR', 'UnRAR.exe')).find(existsSync)
}

async function isRar(file: string): Promise<boolean> {
  const handle = await open(file, 'r')
  try {
    const header = Buffer.alloc(8)
    await handle.read(header, 0, 8, 0)
    return header.subarray(0, 7).equals(Buffer.from('526172211a0700', 'hex')) || header.equals(Buffer.from('526172211a070100', 'hex'))
  } finally { await handle.close() }
}

/** UnRAR traduit sa sortie selon l'installation. Accepte uniquement les fichiers et dossiers ordinaires. */
export function validateRarDetails(details: string, entries: number): void {
  const types = [...details.matchAll(/^[ \t]*Type:[ \t]*(.+)\r?$/gm)].map(match => match[1].trim())
  if (types.length !== entries || types.some(type => !/^(File|Directory|Fichier|Dossier|Répertoire)$/i.test(type))) {
    throw new Error('L’archive contient des liens de fichiers ou des entrées non reconnues. Extrais-la manuellement avant de scanner.')
  }
}

interface ExtractionRecord { fingerprint: string; folder: string; entries?: string[]; previousContent?: string }
const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase()

/** Accepte aussi le cache après suppression des archives, sans réutiliser une archive remplacée. */
async function cachedExtraction(paths: string[], root: string): Promise<{ record: ExtractionRecord; content: string; missing: boolean } | undefined> {
  try {
    const record = JSON.parse(await readFile(join(root, '.appjeux-contenu.json'), 'utf8')) as ExtractionRecord
    const saved = JSON.parse(record.fingerprint) as [string, number, number][]
    if (!Array.isArray(saved) || saved.length !== paths.length) return
    let missing = false
    for (const file of paths) {
      const previous = saved.find(p => Array.isArray(p) && typeof p[0] === 'string' && samePath(p[0], file))
      if (!previous) return
      try { const info = await stat(file); if (info.size !== previous[1] || info.mtimeMs !== previous[2]) return }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; missing = true }
    }
    const content = resolve(root, record.folder)
    if (content !== root && !content.startsWith(root + sep)) return
    if (!(await stat(content)).isDirectory()) return
    if (content === root) {
      if (!record.entries?.length) return
      for (const name of record.entries) {
        if (basename(name) !== name || !existsSync(join(root, name))) return
      }
    }
    return { record, content, missing }
  } catch { return undefined }
}

/** Retire les enveloppes uniques, jamais les sous-dossiers techniques du jeu. */
async function placeGameContent(source: string, root: string): Promise<{ entries: string[]; previousContent: string }> {
  if (!resolve(source).startsWith(root + sep)) throw new Error('Dossier d’extraction en dehors du dossier du jeu.')
  let content = source
  const technical = /^(bin(?:32|64)?|binaries|content|data|engine|assets|resources|_commonredist|redist)$/i
  for (let depth = 0; depth < 12; depth++) {
    const entries = await readdir(content, { withFileTypes: true })
    if (entries.length !== 1 || !entries[0].isDirectory() || technical.test(entries[0].name)) break
    content = join(content, entries[0].name)
  }
  const entries = await readdir(content)
  if (!entries.length) throw new Error('L’archive ne contient aucun fichier à extraire.')
  const existing = new Set((await readdir(root)).map(name => name.toLowerCase()))
  for (const name of entries) {
    if (name.startsWith('.appjeux-') || existing.has(name.toLowerCase())) throw new Error(`Le dossier du jeu contient déjà « ${name} ». Aucun fichier existant n’a été remplacé ; l’archive est conservée.`)
  }
  const moved: string[] = []
  try {
    for (const name of entries) {
      if (existsSync(join(root, name))) throw new Error(`Le fichier « ${name} » existe déjà.`)
      await rename(join(content, name), join(root, name)); moved.push(name)
    }
  } catch (error) {
    // Annule uniquement les déplacements de cet appel, en gardant le contenu récupérable.
    for (const name of moved.reverse()) await rename(join(root, name), join(content, name))
    throw error
  }
  // Retire uniquement les enveloppes devenues vides ; aucun dossier existant n'est effacé récursivement.
  for (let empty = content; empty.startsWith(root + sep); empty = dirname(empty)) {
    try { await rmdir(empty) } catch { break }
  }
  return { entries, previousContent: relative(root, content) }
}

/** Extrait hors du contenu visible puis place les fichiers directement dans le dossier du jeu. */
export async function extractDownloadedArchives(paths: string[], folder: string): Promise<string> {
  const root = resolve(folder)
  const marker = join(root, '.appjeux-contenu.json')
  const cached = await cachedExtraction(paths, root)
  if (cached) {
    if (cached.content !== root) {
      const layout = await placeGameContent(cached.content, root)
      await writeFile(marker, JSON.stringify({ ...cached.record, folder: '.', ...layout }), 'utf8')
    }
    return root
  }
  const fingerprint = JSON.stringify(await Promise.all(paths.map(async p => { const info = await stat(p); return [resolve(p), info.size, info.mtimeMs] })))
  const archives = paths.filter(p => isArchive(p) && !/\.part(?!0*1\.rar$)\d+\.rar$/i.test(p))
  if (!archives.length) throw new Error('La première partie de l’archive est manquante.')
  const unrar = findUnrar()
  const extractors: { file: string; unrar?: string }[] = []
  for (const file of archives) {
    // La signature évite de confondre un ZIP renommé avec un véritable RAR.
    if (unrar && await isRar(file)) {
      // Liste tous les volumes pour contrôler aussi les chemins des parties suivantes.
      const flags = ['-cfg-', '-p-', '-c-', '-scu', '-v', '-y']
      const names = await runExtractor(unrar, ['lb', ...flags, file], 'utf16le')
      validateArchiveListing(names)
      validateRarDetails(await runExtractor(unrar, ['lt', ...flags, file], 'utf16le'), names.split(/\r?\n/).filter(Boolean).length)
      extractors.push({ file, unrar })
    } else {
      validateArchiveListing(await runExtractor(tarExecutable(), ['-tf', file]))
      const details = await runExtractor(tarExecutable(), ['-tvf', file])
      if (details.split(/\r?\n/).some(line => /^[lh]/.test(line))) throw new Error('L’archive contient des liens de fichiers. Extrais-la manuellement avant de scanner.')
      extractors.push({ file })
    }
  }
  const temporary = join(root, '.appjeux-extraction-' + randomUUID())
  await mkdir(temporary, { recursive: true })
  let extractionCompleted = false
  try {
    for (const { file, unrar } of extractors) {
      if (unrar) await runExtractor(unrar, ['x', '-cfg-', '-p-', '-c-', '-scu', '-idq', '-o-', '-y', file, temporary + sep], 'utf16le')
      else await runExtractor(tarExecutable(), ['-xf', file, '-C', temporary, '--no-same-owner', '--no-same-permissions', '-k'])
    }
    extractionCompleted = true
    const { entries } = await placeGameContent(temporary, root)
    await writeFile(marker, JSON.stringify({ fingerprint, folder: '.', entries }), 'utf8')
    return root
  } catch (error) {
    // Laisse une éventuelle extraction récupérable si un déplacement a été interrompu.
    if (!extractionCompleted) await rm(temporary, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

export interface DownloadImporter {
  importDownloaded(folder: string, title: string, excludedFiles?: string[], launch?: string): Promise<{ gameId?: string; message: string }>
  relocateDownloaded?(folder: string, previousContent: string): Promise<void>
}

export async function importCompletedDownload(task: DownloadTask, siblings: DownloadTask[], sources: { id: string; title: string; name?: string }[], library: DownloadImporter, options: { importSwitch?: (content: string, task: DownloadTask) => Promise<{ gameId?: string; message: string }>; verify?: (task: DownloadTask) => Promise<boolean>; allowUnverified?: boolean; changed?: () => void } = {}): Promise<void> {
  const folder = dirname(task.path)
  const originalName = sources.find(s => s.id === task.sourceId)?.name ?? task.name
  const multipart = originalName.match(/^(.*)\.part\d+\.rar$/i)?.[1]?.toLowerCase()
  // Les fichiers d'un même hébergeur peuvent être des variantes, DLC ou chapitres.
  // Seules les parties d'une même archive doivent attendre les autres fichiers.
  const related = sources.filter(s => multipart
    ? s.title === task.title && s.name?.match(/^(.*)\.part\d+\.rar$/i)?.[1]?.toLowerCase() === multipart
    : s.id === task.sourceId)
  const files: DownloadTask[] = []
  for (const source of related) {
    const latest = siblings.find(t => t.sourceId === source.id && dirname(t.path).toLowerCase() === folder.toLowerCase())
    if (!latest || latest.status !== 'completed') {
      task.importStatus = 'waiting'; task.importMessage = 'En attente des autres fichiers de ce jeu avant extraction.'; return
    }
    files.push(latest)
  }
  const archives = files.filter(t => isArchive(t.path))
  const cached = archives.length ? await cachedExtraction(archives.map(t => t.path), resolve(folder)) : undefined
  // Un retraitement du contenu déjà extrait n'a plus d'archive à envoyer ou à hacher.
  if (archives.length && !cached?.missing && options.verify && !options.allowUnverified) {
    task.importStatus = 'checking'; task.importMessage = 'Vérification VirusTotal avant extraction…'; options.changed?.()
    for (const file of archives) {
      if (!await options.verify(file)) {
        for (const related of files) { related.importStatus = 'blocked'; related.importMessage = `Extraction suspendue : ${file.name} — ${file.virusTotal?.message ?? 'vérification antivirus incomplète'}` }
        options.changed?.()
        return
      }
    }
  }
  let content = folder
  if (archives.length) {
    task.importStatus = 'extracting'; task.importMessage = 'Extraction de l’archive en cours…'
    for (const file of archives) file.archiveIntegrity = 'checking'
    options.changed?.()
    try {
      content = await extractDownloadedArchives(archives.map(t => t.path), folder)
      for (const file of archives) file.archiveIntegrity = 'passed'
    } catch (error) {
      for (const file of archives) file.archiveIntegrity = 'error'
      throw error
    }
  } else if (!task.gameFolder && !task.sourceId.startsWith('nx:')) {
    task.importStatus = 'manual'; task.importMessage = 'Fichier téléchargé. Ajoute le dossier d’installation du jeu ou utilise Ajouter un jeu manuellement pour un jeu autonome.'; return
  }
  task.importStatus = 'scanning'; task.importMessage = 'Scan du dossier du jeu…'
  if (archives.length && library.relocateDownloaded) {
    const record = JSON.parse(await readFile(join(content, '.appjeux-contenu.json'), 'utf8')) as ExtractionRecord
    const previous = record.previousContent && resolve(content, record.previousContent)
    if (previous && previous.startsWith(resolve(content) + sep)) await library.relocateDownloaded(content, previous)
  }
  // Un exécutable téléchargé peut être un installateur. Seuls les fichiers présents
  // après extraction/installation sont éligibles à l'ajout automatique.
  const result = task.sourceId.startsWith('nx:') && options.importSwitch
    ? await options.importSwitch(content, task)
    : await library.importDownloaded(content, task.title, files.map(file => file.path), launchHint(task.sourceId))
  if (!result.gameId && !archives.length && files.some(t => /\.(exe|msi)$/i.test(t.path))) result.message = 'Exécutable téléchargé : installe le jeu puis ajoute son dossier d’installation, ou utilise Ajouter un jeu manuellement pour un jeu autonome.'
  for (const file of files) {
    file.importStatus = result.gameId ? 'added' : 'manual'; file.importMessage = result.message; file.gameId = result.gameId
  }
  // Supprime les parties téléchargées uniquement après extraction complète et Scan réussi.
  for (const file of archives) {
    try {
      if (!samePath(dirname(file.path), folder)) throw new Error('Archive en dehors du dossier du jeu.')
      try { await unlink(file.path) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
      file.archiveDeleted = true; file.archiveCleanupError = undefined; file.gameFolder = content
    } catch {
      file.archiveCleanupError = 'Le jeu est extrait, mais l’archive n’a pas pu être supprimée. Vérifie qu’elle n’est pas ouverte dans un autre programme.'
    }
  }
}
