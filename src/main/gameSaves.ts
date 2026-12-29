// Sauvegarde des parties : retrouve les fichiers de sauvegarde de chaque jeu, les copie dans un dossier à part
// (une version par changement, les plus récentes gardées) et sait remettre une version en place.
//
// Emplacements cherchés, sans base de données à télécharger :
// - Unreal Engine : %LOCALAPPDATA%\<Projet>\Saved\SaveGames (ou dans le dossier d'installation), le projet étant lu
//   dans le chemin de l'exécutable (…\<Projet>\Binaries\Win64\…) ;
// - Unity : %USERPROFILE%\AppData\LocalLow\<Éditeur>\<Produit> (lus dans <Jeu>_Data\app.info), et la clé du registre
//   HKCU\Software\<Éditeur>\<Produit> où Unity range les PlayerPrefs ;
// - émulateurs Steam des versions sans plateforme (GSE, Goldberg, CODEX, RUNE, EMPRESS, OnlineFix…), par numéro Steam ;
// - Steam Cloud : <Steam>\userdata\<compte>\<numéro> ;
// - dossiers au nom du jeu dans Saved Games, Documents, Documents\My Games, AppData (et un niveau plus bas : éditeur) ;
// - dossier « Saves » dans le dossier d'installation ;
// - jeux Switch : sauvegardes d'Eden (nand\user\save\…\<identifiant de titre>).
// Les journaux, caches, mods et captures sont laissés de côté (un Player.log peut peser plus d'1 Go).
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import type { Game, GameSavesInfo, SaveBackupResult, SaveReason, SaveRoot, SaveRootInfo, SaveVersion, Settings, SavesSummary } from '@shared/types'

/* ---------------- Emplacements du système ---------------- */

export interface SaveEnv {
  documents: string
  savedGames: string
  /** AppData\Roaming */
  appData: string
  localAppData: string
  localLow: string
  publicDocuments: string
  steamPath?: string
  /** Dossiers de données d'Eden (AppData\Roaming\eden, ou « user » à côté d'une installation portable). */
  edenDirs: string[]
}

/** Lecture du disque (et du registre) dont la détection a besoin : remplaçable dans les tests. */
export interface SaveProbe {
  /** Sous-dossiers (noms) d'un dossier ; vide s'il n'existe pas. */
  dirs(path: string): Promise<string[]>
  isDir(path: string): Promise<boolean>
  read(path: string): Promise<string | null>
  regExists(key: string): Promise<boolean>
}

/** Lecture réelle, avec un cache pour un passage sur toute la bibliothèque. */
export function diskProbe(reg: Pick<RegistryOps, 'exists'>): SaveProbe {
  const dirsCache = new Map<string, Promise<string[]>>()
  return {
    dirs: (path) => {
      const key = path.toLowerCase()
      let hit = dirsCache.get(key)
      if (!hit) {
        hit = readdir(path, { withFileTypes: true })
          .then((list) => list.filter((e) => e.isDirectory()).map((e) => e.name))
          .catch(() => [])
        dirsCache.set(key, hit)
      }
      return hit
    },
    isDir: (path) => stat(path).then((s) => s.isDirectory(), () => false),
    read: (path) => readFile(path, 'utf8').catch(() => null),
    regExists: (key) => reg.exists(key)
  }
}

/* ---------------- Détection ---------------- */

/** Nom comparable : sans accents, signes ni espaces (« Watch_Dogs® 2 » = « Watch_Dogs 2 » = watchdogs2). */
export const saveKey = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Noms trop vagues pour désigner un jeu (dossiers d'exécutables, lanceurs). */
const GENERIC = new Set(['game', 'games', 'bin', 'binaries', 'win64', 'win32', 'x64', 'launcher', 'client', 'content', 'live', 'data', 'app', 'common', 'steam', 'windows', 'program', 'setup', 'release', 'shipping', 'appjeux'])

/** Dossiers d'éditeur qu'on ne parcourt pas en cherchant un jeu un niveau plus bas (trop gros, jamais des jeux). */
const SKIP_PARENTS = new Set(['microsoft', 'packages', 'temp', 'google', 'mozilla', 'nvidia', 'nvidiacorporation', 'amd', 'intel', 'adobe', 'programs', 'npmcache', 'npm', 'pip', 'unity', 'unityhub', 'electron', 'discord', 'appjeux', 'code', 'jetbrains', 'python'])

/** Dossier de sauvegarde rangé dans le dossier d'installation. */
const INSTALL_SAVE_DIR = /^(saves?|savegames?|save[ _-]?data|saved ?games|sauvegardes?)$/i

/** Dossiers d'émulateurs Steam où les versions sans plateforme rangent les sauvegardes, par numéro Steam. */
const crackRoots = (env: SaveEnv): string[] => [
  join(env.appData, 'GSE Saves'),
  join(env.appData, 'Goldberg SteamEmu Saves'),
  join(env.appData, 'Steam', 'CODEX'),
  join(env.publicDocuments, 'Steam', 'CODEX'),
  join(env.publicDocuments, 'Steam', 'RUNE'),
  join(env.appData, 'EMPRESS'),
  join(env.publicDocuments, 'EMPRESS'),
  join(env.publicDocuments, 'OnlineFix'),
  join(env.localAppData, 'SKIDROW'),
  join(env.documents, 'CPY_SAVES')
]

/** Jeux dont le dossier au nom du jeu contient bien plus que les sauvegardes : seul ce sous-dossier est gardé. */
const ONLY_SUBFOLDER: Record<string, string> = { minecraft: 'saves' }

const lower = (p: string) => p.toLowerCase().replace(/[\\/]+$/, '')
/** `inner` est `outer` ou se trouve dedans. */
export const isInside = (inner: string, outer: string): boolean => {
  const a = lower(inner)
  const b = lower(outer)
  return a === b || a.startsWith(b + '\\') || a.startsWith(b + '/')
}

const exePath = (g: Game): string => (g.exe ? (isAbsolute(g.exe) ? g.exe : join(g.folder, g.exe)) : '')

/** Numéro Steam du jeu : celui de sa Fiche, ou de la Plateforme Steam. */
const steamAppOf = (g: Game): string | undefined => {
  const id = g.fiche?.steamAppId ?? (g.platform === 'steam' ? g.platformId : undefined)
  return id && /^\d+$/.test(String(id)) ? String(id) : undefined
}

/** Projets Unreal du jeu : lus dans le chemin de l'exécutable, puis cherchés dans le dossier d'installation. */
async function unrealProjects(g: Game, probe: SaveProbe): Promise<{ name: string; parent: string }[]> {
  const found = new Map<string, { name: string; parent: string }>()
  const add = (name: string, parent: string) => {
    if (name && saveKey(name) !== 'engine' && !found.has(name.toLowerCase())) found.set(name.toLowerCase(), { name, parent })
  }
  const exe = exePath(g)
  const m = exe.match(/^(.*)[\\/]([^\\/]+)[\\/]Binaries[\\/]Win(?:64|32)[\\/]/i)
  if (m) add(m[2], m[1])
  // Exécutable « <Projet>-Win64-Shipping.exe » lancé depuis un autre dossier.
  const ship = basename(exe).match(/^(.+?)-Win(?:64|32)-Shipping\.exe$/i)
  if (ship) add(ship[1], '')
  for (const top of await probe.dirs(g.folder)) {
    if (await probe.isDir(join(g.folder, top, 'Binaries'))) add(top, g.folder)
    else for (const sub of await probe.dirs(join(g.folder, top))) if (await probe.isDir(join(g.folder, top, sub, 'Binaries'))) add(sub, join(g.folder, top))
  }
  return [...found.values()]
}

/** Éditeur et produit des jeux Unity (fichier <Jeu>_Data\app.info). */
async function unityProducts(g: Game, probe: SaveProbe): Promise<{ company: string; product: string }[]> {
  const out = new Map<string, { company: string; product: string }>()
  const look = async (dir: string) => {
    for (const d of await probe.dirs(dir)) {
      if (!/_Data$/i.test(d)) continue
      const info = await probe.read(join(dir, d, 'app.info'))
      const [company, product] = (info ?? '').split(/\r?\n/).map((s) => s.trim())
      if (company && product) out.set(`${company}\n${product}`.toLowerCase(), { company, product })
    }
  }
  await look(g.folder)
  for (const sub of await probe.dirs(g.folder)) await look(join(g.folder, sub))
  return [...out.values()]
}

/**
 * Dossier Unreal (« Saved » dedans) : seulement SaveGames (au plus un niveau plus bas, ex. Saved\<compte>\SaveGames)
 * et la configuration à côté. Rien si aucune SaveGames (jeu en ligne : ses données sont sur les serveurs).
 */
async function unrealSaved(saved: string, probe: SaveProbe): Promise<string[]> {
  const out: string[] = []
  if (await probe.isDir(join(saved, 'SaveGames'))) out.push(join(saved, 'SaveGames'))
  else for (const sub of await probe.dirs(saved)) if (await probe.isDir(join(saved, sub, 'SaveGames'))) out.push(join(saved, sub, 'SaveGames'))
  if (out.length && (await probe.isDir(join(saved, 'Config')))) out.push(join(saved, 'Config'))
  return out
}

/** Noms sous lesquels le jeu peut avoir rangé ses sauvegardes. */
function nameKeys(g: Game, extra: string[]): Set<string> {
  const exe = basename(exePath(g)).replace(/\.exe$/i, '').replace(/-Win(64|32)-Shipping$/i, '')
  const keys = [g.customName, g.fiche?.title, basename(g.folder), exe, ...extra].filter((s): s is string => !!s).map(saveKey)
  return new Set(keys.filter((k) => k.length >= 4 && !GENERIC.has(k)))
}

/** Emplacements de sauvegarde d'un jeu, sans ceux que l'utilisateur a retirés. */
export async function detectSaveRoots(g: Game, env: SaveEnv, probe: SaveProbe): Promise<SaveRoot[]> {
  const found: SaveRoot[] = []
  const folder = (path: string, how: SaveRoot['how']) => found.push({ path, kind: 'folder', how })

  if (g.emulation) {
    const title = g.emulation.titleId?.toUpperCase()
    if (title && g.emulation.emulatorId === 'eden') {
      for (const base of env.edenDirs) {
        const saves = join(base, 'nand', 'user', 'save', '0000000000000000')
        for (const user of await probe.dirs(saves)) {
          const match = (await probe.dirs(join(saves, user))).find((d) => d.toUpperCase() === title)
          if (match) folder(join(saves, user, match), 'switch')
        }
      }
    }
  } else {
    const projects = await unrealProjects(g, probe)
    for (const p of projects) {
      for (const saved of [join(env.localAppData, p.name, 'Saved'), ...(p.parent ? [join(p.parent, p.name, 'Saved')] : [])]) {
        for (const dir of await unrealSaved(saved, probe)) folder(dir, 'unreal')
      }
    }

    const unity = await unityProducts(g, probe)
    for (const u of unity) {
      for (const base of [env.localLow, env.appData, env.localAppData]) {
        const dir = join(base, u.company, u.product)
        if (await probe.isDir(dir)) folder(dir, 'unity')
      }
      const key = `HKCU\\Software\\${u.company}\\${u.product}`
      if (await probe.regExists(key)) found.push({ path: key, kind: 'registry', how: 'unity' })
    }

    const app = steamAppOf(g)
    if (app) {
      for (const root of crackRoots(env)) if (await probe.isDir(join(root, app))) folder(join(root, app), 'crack')
      if (env.steamPath) {
        const userdata = join(env.steamPath, 'userdata')
        for (const user of await probe.dirs(userdata)) if (await probe.isDir(join(userdata, user, app))) folder(join(userdata, user, app), 'steam')
      }
    }

    // Dossiers au nom du jeu : directement dans les dossiers usuels, ou un niveau plus bas (éditeur).
    const keys = nameKeys(g, [...unity.map((u) => u.product), ...projects.map((p) => p.name)])
    const near = [env.savedGames, join(env.documents, 'My Games'), env.documents, env.appData, env.localAppData, env.localLow]
    const deep = [env.savedGames, env.documents, env.appData, env.localLow]
    const candidates: string[] = []
    for (const base of near) for (const d of await probe.dirs(base)) if (keys.has(saveKey(d))) candidates.push(join(base, d))
    for (const base of deep) {
      for (const parent of await probe.dirs(base)) {
        if (SKIP_PARENTS.has(saveKey(parent)) || keys.has(saveKey(parent))) continue
        for (const d of await probe.dirs(join(base, parent))) if (keys.has(saveKey(d))) candidates.push(join(base, parent, d))
      }
    }
    for (const dir of candidates) {
      // Jamais le dossier d'installation (ni un dossier qui le contient), jamais les données d'AppJeux.
      if (isInside(g.folder, dir) || isInside(dir, g.folder)) continue
      const only = ONLY_SUBFOLDER[saveKey(basename(dir))]
      if (only) {
        if (await probe.isDir(join(dir, only))) folder(join(dir, only), 'name')
      } else if (await probe.isDir(join(dir, 'Saved'))) {
        for (const sub of await unrealSaved(join(dir, 'Saved'), probe)) folder(sub, 'name')
      } else folder(dir, 'name')
    }

    // Dossier « Saves » dans le dossier d'installation (ou à côté de l'exécutable).
    const exeDir = exePath(g) ? dirname(exePath(g)) : ''
    for (const base of new Set([g.folder, ...(exeDir ? [exeDir] : [])])) {
      for (const d of await probe.dirs(base)) if (INSTALL_SAVE_DIR.test(d)) folder(join(base, d), 'install')
    }
  }

  for (const path of g.saveFolders ?? []) folder(path, 'manual')
  return cleanRoots(found, g.saveIgnored ?? [])
}

/** Sans doublons, sans emplacement rangé dans un autre déjà gardé, sans ceux retirés par l'utilisateur. */
export function cleanRoots(roots: SaveRoot[], ignored: string[]): SaveRoot[] {
  const out: SaveRoot[] = []
  const sorted = [...roots].sort((a, b) => a.path.length - b.path.length)
  for (const r of sorted) {
    if (r.how !== 'manual' && ignored.some((i) => lower(i) === lower(r.path))) continue
    if (out.some((o) => o.kind === r.kind && isInside(r.path, o.path))) continue
    out.push(r)
  }
  // Ordre d'origine (le plus sûr d'abord).
  return roots.filter((r) => out.includes(r))
}

/* ---------------- Fichiers à copier ---------------- */

/**
 * Dossiers jamais copiés : journaux, caches, mods, captures et clips (GTA V : 290 Mo de clips), contenus téléchargés
 * (Fall Guys : DlcItems, ROB RUN : Media), statistiques d'Unity.
 */
const JUNK_DIR = /^(logs?|crash(es|dumps?|reports?)?|crashpad|.*cache[s]?|webcache.*|d3dscache|pipelinecaches?|temp|tmp|mods?|mod\.io|workshop|screenshots|videos?|clips|media|dlc.*|downloads?|unity|analytics|blob_storage|service worker|sentry)$/i
/** Fichiers jamais copiés : journaux, vidages, caches, sons et vidéos. */
const JUNK_FILE = /(\.(log|dmp|mdmp|tmp|etl|pso|upipelinecache|ushaderprecache|ushaderbytecode|wem|bnk|dlc|clip|mp4|webm|mov|avi|mkv)$)|cache|^output_log.*\.txt$|^log\.txt$/i

export const MAX_ROOT_BYTES = 1024 ** 3
export const MAX_ROOT_FILES = 20_000

export interface SaveFile {
  rel: string
  size: number
  mtimeMs: number
}

/** Fichiers à garder d'un dossier ; `tooBig` s'il dépasse les limites (la liste s'arrête alors là). */
export async function listSaveFiles(root: string, filter = true): Promise<{ files: SaveFile[]; bytes: number; tooBig: boolean; missing: boolean }> {
  const files: SaveFile[] = []
  let bytes = 0
  const top = await stat(root).catch(() => null)
  if (!top?.isDirectory()) return { files, bytes, tooBig: false, missing: true }
  const walk = async (dir: string, rel: string): Promise<boolean> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      const path = join(dir, e.name)
      const r = rel ? `${rel}\\${e.name}` : e.name
      // Liens et jonctions laissés de côté : ni boucle, ni copie d'un autre disque.
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        if (filter && JUNK_DIR.test(e.name)) continue
        if (!(await walk(path, r))) return false
      } else if (e.isFile()) {
        if (filter && JUNK_FILE.test(e.name)) continue
        const s = await lstat(path).catch(() => null)
        if (!s) continue
        files.push({ rel: r, size: s.size, mtimeMs: Math.round(s.mtimeMs) })
        bytes += s.size
        if (bytes > MAX_ROOT_BYTES || files.length > MAX_ROOT_FILES) return false
      }
    }
    return true
  }
  const complete = await walk(root, '')
  return { files, bytes, tooBig: !complete, missing: false }
}

/* ---------------- Registre ---------------- */

export interface RegistryOps {
  exists(key: string): Promise<boolean>
  /** Contenu exporté (fichier .reg), ou null si la clé n'existe pas. */
  export(key: string): Promise<Buffer | null>
  import(file: string): Promise<void>
}

const run = (args: string[]) =>
  new Promise<boolean>((resolve) => execFile('reg.exe', args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err) => resolve(!err)))

export const windowsRegistry: RegistryOps = {
  // Seule la valeur par défaut est lue : la clé existe-t-elle ? Lister toutes ses valeurs (PlayerPrefs d'Unity,
  // 1,4 Mo pour Fall Guys) occupait reg.exe et l'appli plusieurs minutes, un cœur à 100 %.
  exists: (key) => run(['query', key, '/ve']),
  export: async (key) => {
    const file = join(tmpdir(), `appjeux-reg-${randomUUID()}.reg`)
    try {
      if (!(await run(['export', key, file, '/y']))) return null
      return await readFile(file)
    } finally {
      await rm(file, { force: true })
    }
  },
  import: async (file) => {
    if (!(await run(['import', file]))) throw new Error('Import du registre impossible')
  }
}

/* ---------------- Versions ---------------- */

interface Manifest {
  version: 1
  gameId: string
  title: string
  at: number
  reason: SaveReason
  fingerprint: string
  files: number
  bytes: number
  roots: (SaveRoot & { dir: string; files: number; bytes: number })[]
}

const VERSION_NAME = /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}(-\d+)?$/
const MANIFEST = 'sauvegarde.json'

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
}

/** Nom lisible dans l'Explorateur ; le jeu est reconnu par la fin, [8 premiers caractères de son identifiant]. */
const safeName = (s: string) =>
  s
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 60) || 'Jeu'

export const titleOf = (g: Game): string => g.customName ?? g.fiche?.title ?? basename(g.folder)

/** Dossier des copies d'un jeu (null s'il n'en a encore aucune et que `create` est faux). */
export async function gameStoreDir(store: string, g: Game, create: boolean): Promise<string | null> {
  const tag = `[${g.id.slice(0, 8)}]`
  const existing = (await readdir(store).catch(() => [] as string[])).find((n) => n.endsWith(tag))
  if (existing) return join(store, existing)
  if (!create) return null
  const dir = join(store, `${safeName(titleOf(g))} ${tag}`)
  await mkdir(dir, { recursive: true })
  return dir
}

async function readManifest(dir: string): Promise<Manifest | null> {
  try {
    const m = JSON.parse(await readFile(join(dir, MANIFEST), 'utf8')) as Manifest
    return m && m.version === 1 && Array.isArray(m.roots) ? m : null
  } catch {
    return null
  }
}

const versionOf = (id: string, m: Manifest): SaveVersion => ({ id, at: m.at, reason: m.reason, files: m.files, bytes: m.bytes })

/** Versions d'un dossier de jeu, de la plus récente à la plus ancienne (copies inachevées ignorées). */
export async function listVersions(gameDir: string | null): Promise<(SaveVersion & { fingerprint: string })[]> {
  if (!gameDir) return []
  const names = (await readdir(gameDir).catch(() => [] as string[])).filter((n) => VERSION_NAME.test(n)).sort().reverse()
  const out: (SaveVersion & { fingerprint: string })[] = []
  for (const n of names) {
    const m = await readManifest(join(gameDir, n))
    if (m) out.push({ ...versionOf(n, m), fingerprint: m.fingerprint })
  }
  return out
}

export interface BackupOptions {
  game: Game
  roots: SaveRoot[]
  store: string
  keep: number
  reason: SaveReason
  reg: RegistryOps
  /** Faux : ne retire pas les vieilles versions (juste avant une restauration). */
  prune?: boolean
  now?: number
}

/** Copie les sauvegardes d'un jeu dans une nouvelle version, sauf si rien n'a changé depuis la dernière. */
export async function backupSaves(o: BackupOptions): Promise<SaveBackupResult> {
  type Part = { root: SaveRoot; files: SaveFile[]; bytes: number; reg?: Buffer }
  const parts: Part[] = []
  for (const root of o.roots) {
    if (root.kind === 'registry') {
      const reg = await o.reg.export(root.path)
      if (reg) parts.push({ root, files: [], bytes: reg.length, reg })
      continue
    }
    const list = await listSaveFiles(root.path)
    if (list.missing || list.tooBig || !list.files.length) continue
    parts.push({ root, files: list.files, bytes: list.bytes })
  }
  if (!parts.length) return { status: 'none' }

  // Empreinte : chemins, tailles et dates des fichiers, contenu du registre. Identique : pas de nouvelle version.
  const hash = createHash('sha1')
  for (const p of parts) {
    hash.update(`${p.root.kind}|${lower(p.root.path)}\n`)
    if (p.reg) hash.update(p.reg)
    for (const f of [...p.files].sort((a, b) => (a.rel < b.rel ? -1 : 1))) hash.update(`${f.rel.toLowerCase()}|${f.size}|${f.mtimeMs}\n`)
  }
  const fingerprint = hash.digest('hex')

  await mkdir(o.store, { recursive: true })
  const gameDir = (await gameStoreDir(o.store, o.game, true))!
  const versions = await listVersions(gameDir)
  if (versions[0]?.fingerprint === fingerprint) return { status: 'unchanged', version: stripFingerprint(versions[0]) }

  const at = o.now ?? Date.now()
  let id = stamp(at)
  for (let i = 2; versions.some((v) => v.id === id); i++) id = `${stamp(at)}-${i}`
  const partial = join(gameDir, `${id}.partiel`)
  await rm(partial, { recursive: true, force: true })
  const manifest: Manifest = { version: 1, gameId: o.game.id, title: titleOf(o.game), at, reason: o.reason, fingerprint, files: 0, bytes: 0, roots: [] }
  try {
    for (const [i, p] of parts.entries()) {
      const dir = `r${i}`
      if (p.reg) {
        await mkdir(partial, { recursive: true })
        await writeFile(join(partial, `${dir}.reg`), p.reg)
      } else {
        for (const f of p.files) {
          const target = join(partial, dir, f.rel)
          await mkdir(dirname(target), { recursive: true })
          await copyFile(join(p.root.path, f.rel), target)
          // Date d'origine gardée : à la restauration, le jeu retrouve ses fichiers tels quels.
          await utimes(target, new Date(), new Date(f.mtimeMs)).catch(() => undefined)
        }
      }
      manifest.roots.push({ ...p.root, dir, files: p.reg ? 1 : p.files.length, bytes: p.bytes })
      manifest.files += p.reg ? 1 : p.files.length
      manifest.bytes += p.bytes
    }
    await writeFile(join(partial, MANIFEST), JSON.stringify(manifest, null, 2), 'utf8')
    await rename(partial, join(gameDir, id))
  } catch (e) {
    // Fichier verrouillé (jeu encore ouvert), disque plein… : pas de version à moitié copiée.
    await rm(partial, { recursive: true, force: true })
    throw e
  }
  if (o.prune !== false) await pruneVersions(gameDir, o.keep)
  return { status: 'saved', version: versionOf(id, manifest) }
}

const stripFingerprint = ({ fingerprint: _f, ...v }: SaveVersion & { fingerprint: string }): SaveVersion => v

/** Garde les `keep` versions les plus récentes ; retire aussi les copies inachevées. */
export async function pruneVersions(gameDir: string, keep: number): Promise<void> {
  const names = await readdir(gameDir).catch(() => [] as string[])
  for (const n of names) if (n.endsWith('.partiel')) await rm(join(gameDir, n), { recursive: true, force: true })
  const versions = names.filter((n) => VERSION_NAME.test(n)).sort().reverse()
  for (const old of versions.slice(Math.max(1, keep))) await rm(join(gameDir, old), { recursive: true, force: true })
}

/**
 * Remet une version en place : chaque fichier de la version remplace celui d'origine (les autres fichiers du jeu
 * ne sont pas touchés), les clés du registre sont réimportées. Renvoie le nombre de fichiers remis.
 */
export async function restoreVersion(gameDir: string, version: string, reg: RegistryOps): Promise<{ files: number }> {
  if (!VERSION_NAME.test(version)) throw new Error('Version inconnue')
  const dir = join(gameDir, version)
  const m = await readManifest(dir)
  if (!m) throw new Error('Version illisible')
  let files = 0
  for (const root of m.roots) {
    if (root.kind === 'registry') {
      await reg.import(join(dir, `${root.dir}.reg`))
      files++
      continue
    }
    const source = join(dir, root.dir)
    const list = await listSaveFiles(source, false)
    for (const f of list.files) {
      const target = resolve(root.path, f.rel)
      if (!isInside(target, root.path)) continue
      await mkdir(dirname(target), { recursive: true })
      await copyFile(join(source, f.rel), target)
      await utimes(target, new Date(), new Date(f.mtimeMs)).catch(() => undefined)
      files++
    }
  }
  return { files }
}

/* ---------------- Service ---------------- */

export interface SaveLibrary {
  readonly games: Game[]
  readonly settings: Settings
  readonly running: { gameId: string } | null
  game(id: string): Game
}

export interface SaveServiceDeps {
  library: SaveLibrary
  env: () => Promise<SaveEnv>
  /** Dossier par défaut des copies (dans le dossier de données). */
  defaultFolder: string
  reg: RegistryOps
  log?: (level: 'info' | 'warn', message: string, detail?: unknown) => void
}

export const DEFAULT_KEEP = 5

/** Sauvegarde des parties : une opération à la fois (copies et restaurations ne se croisent jamais). */
export class SaveService {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private deps: SaveServiceDeps) {}

  folder(): string {
    return this.deps.library.settings.savesFolder || this.deps.defaultFolder
  }

  private keep(): number {
    const k = this.deps.library.settings.savesKeep
    return k && k > 0 ? Math.min(50, Math.round(k)) : DEFAULT_KEEP
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn)
    this.queue = next.catch(() => undefined)
    return next
  }

  private async roots(g: Game, probe?: SaveProbe): Promise<SaveRoot[]> {
    return detectSaveRoots(g, await this.deps.env(), probe ?? diskProbe(this.deps.reg))
  }

  async info(id: string): Promise<GameSavesInfo> {
    const g = this.deps.library.game(id)
    const roots: SaveRootInfo[] = []
    for (const r of await this.roots(g)) {
      if (r.kind === 'registry') {
        const reg = await this.deps.reg.export(r.path)
        roots.push({ ...r, files: reg ? 1 : 0, bytes: reg?.length ?? 0 })
        continue
      }
      const list = await listSaveFiles(r.path)
      // Emplacement trouvé tout seul mais vide (dossier d'émulateur jamais utilisé…) : pas affiché.
      if (!list.files.length && !list.tooBig && r.how !== 'manual') continue
      roots.push({ ...r, files: list.files.length, bytes: list.bytes, ...(list.tooBig ? { tooBig: true } : {}) })
    }
    // Emplacements retirés : retrouvés sans le filtre de l'utilisateur, pour pouvoir les remettre.
    const ignored = g.saveIgnored?.length ? (await this.roots({ ...g, saveIgnored: [] })).filter((r) => g.saveIgnored!.some((i) => lower(i) === lower(r.path))) : []
    const versions = (await listVersions(await gameStoreDir(this.folder(), g, false))).map(stripFingerprint)
    return { roots, ignored, versions }
  }

  backup(id: string, reason: SaveReason, probe?: SaveProbe): Promise<SaveBackupResult> {
    return this.serial(() => this.backupNow(id, reason, probe))
  }

  private async backupNow(id: string, reason: SaveReason, probe?: SaveProbe, prune = true): Promise<SaveBackupResult> {
    const g = this.deps.library.game(id)
    // Jeu en cours : ses fichiers peuvent être à moitié écrits ou verrouillés.
    if (this.deps.library.running?.gameId === id) return { status: 'running' }
    const roots = await this.roots(g, probe)
    if (!roots.length) return { status: 'none' }
    const result = await backupSaves({ game: g, roots, store: this.folder(), keep: this.keep(), reason, reg: this.deps.reg, prune })
    if (result.status === 'saved') this.deps.log?.('info', `Sauvegarde des parties : ${titleOf(g)}`, result.version)
    return result
  }

  /** Tous les jeux (jeux en cours exceptés), les uns après les autres. */
  backupAll(reason: SaveReason): Promise<{ saved: number; unchanged: number; none: number; failed: number }> {
    return this.serial(async () => {
      const count = { saved: 0, unchanged: 0, none: 0, failed: 0 }
      const probe = diskProbe(this.deps.reg)
      for (const g of this.deps.library.games) {
        try {
          const r = await this.backupNow(g.id, reason, probe)
          if (r.status === 'saved') count.saved++
          else if (r.status === 'unchanged') count.unchanged++
          else if (r.status === 'none') count.none++
        } catch (e) {
          count.failed++
          this.deps.log?.('warn', `Sauvegarde des parties impossible : ${titleOf(g)}`, String(e))
        }
      }
      return count
    })
  }

  /** Copie d'abord l'état actuel (sans retirer de version), remet la version choisie, puis fait le tri. */
  restore(id: string, version: string): Promise<{ files: number }> {
    return this.serial(async () => {
      const g = this.deps.library.game(id)
      if (this.deps.library.running?.gameId === id) throw new Error('Ferme le jeu avant de restaurer une sauvegarde.')
      const gameDir = await gameStoreDir(this.folder(), g, false)
      if (!gameDir) throw new Error('Aucune sauvegarde pour ce jeu')
      await this.backupNow(id, 'before-restore', undefined, false)
      const result = await restoreVersion(gameDir, version, this.deps.reg)
      await pruneVersions(gameDir, this.keep() + 1)
      this.deps.log?.('info', `Sauvegarde restaurée : ${titleOf(g)}`, { version, files: result.files })
      return result
    })
  }

  /** Dossier d'un jeu (ou d'une de ses versions) dans le dossier des copies. */
  async dirOf(id: string, version?: string): Promise<string | null> {
    const dir = await gameStoreDir(this.folder(), this.deps.library.game(id), false)
    if (!dir || !version) return dir
    return VERSION_NAME.test(version) ? join(dir, version) : null
  }

  async summary(): Promise<SavesSummary> {
    const folder = this.folder()
    const out: SavesSummary = { folder, games: 0, versions: 0, bytes: 0 }
    for (const g of this.deps.library.games) {
      const versions = await listVersions(await gameStoreDir(folder, g, false))
      if (!versions.length) continue
      out.games++
      out.versions += versions.length
      for (const v of versions) out.bytes += v.bytes
      if (!out.lastAt || versions[0].at > out.lastAt) out.lastAt = versions[0].at
    }
    return out
  }
}
