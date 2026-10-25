import { app } from 'electron'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdir, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Candidate, Collection, Game, Settings } from '@shared/types'
import { ACCENT_MIGRATIONS } from '@shared/color'

export interface PersistedData {
  version: 1
  collections: Collection[]
  games: Game[]
  candidates: Candidate[]
  settings: Settings
  /**
   * Partie en cours, enregistrée au lancement puis environ chaque minute : si le PC s'éteint ou si AppJeux
   * plante en pleine partie, elle est comptée au démarrage suivant jusqu'au dernier passage.
   */
  activeSession?: { gameId: string; startedAt: number; lastSeenAt: number }
}

export const DEFAULT_SETTINGS: Settings = {
  libraryFolders: [],
  ignored: [],
  igdbClientId: '',
  igdbClientSecret: '',
  steamGridDbKey: '',
  steamApiKey: '',
  steamId: '',
  accent: '#6B4EFF',
  coverSize: 'medium',
  minimizeToTray: true,
  restoreAfterSession: true,
  autoStart: false,
  scanOnStart: true,
  onboarded: false,
  updatesFolder: '',
  downloadFolder: '',
  virusTotalAutoCheck: true,
  libraryView: 'grid',
  sidebarCollapsed: false,
  uiScale: 0,
  padUiScale: 0,
  heroVideo: true,
  coverTheme: null,
  minSessionSec: 60,
  idlePauseMin: 0,
  countSteamPlaytime: true,
  wishlist: [],
  wishlistSeen: {},
  padSounds: true,
  padSoundTheme: 'doux',
  padRumble: true,
  padRumbleStrength: 1,
  padGlyphs: 'auto',
  padLightbar: true,
  padTriggers: true,
  padStartup: false,
  padScreensaver: 5,
  padDeadzone: 0.5,
  importPlatforms: { steam: true, epic: true, gog: true, ubisoft: true, ea: true, battlenet: true, riot: true, xbox: true },
  overlayHotkey: 'Ctrl+Shift+O',
  overlayPosition: 'top-left',
  overlayAutoShow: false,
  overlayLayout: 'panel',
  overlayScale: 1,
  overlayOpacity: 0.74,
  overlayItems: {
    fps: { show: true, mode: 'graph' },
    frametime: { show: true, mode: 'graph' },
    fpsMinMax: { show: true, mode: 'text' },
    fpsAvg: { show: false, mode: 'text' },
    fpsLows: { show: true, mode: 'text' },
    cpu: { show: true, mode: 'graph' },
    gpu: { show: true, mode: 'graph' },
    vram: { show: true, mode: 'text' },
    ram: { show: true, mode: 'text' },
    gameRam: { show: false, mode: 'text' },
    session: { show: true, mode: 'text' },
    clock: { show: true, mode: 'text' },
    battery: { show: true, mode: 'text' }
  }
}

const file = () => join(app.getPath('userData'), 'bibliotheque.json')
/** Version d'avant le dernier enregistrement : la copie la plus récente, reprise en premier si le fichier est illisible. */
const previousFile = () => join(app.getPath('userData'), 'bibliotheque.precedente.json')

/** Réglages d'anciennes versions : accents remplacés par une teinte plus contrastée. */
function migrateSettings(s: Settings): Settings {
  const accent = ACCENT_MIGRATIONS[s.accent.toLowerCase()]
  return accent ? { ...s, accent } : s
}

/** Copies de secours : une par jour, les 7 dernières sont gardées. */
export const backupDir = () => join(app.getPath('userData'), 'sauvegardes')
const BACKUPS_KEPT = 7

/** Données lues d'un fichier (bibliothèque, copie de secours ou export) ; erreur si ce n'est pas une bibliothèque. */
export function fromRaw(raw: Partial<PersistedData>): PersistedData {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.games)) throw new Error("Ce fichier n'est pas une bibliothèque AppJeux")
  return {
    version: 1,
    collections: raw.collections ?? [],
    games: raw.games,
    candidates: raw.candidates ?? [],
    activeSession: raw.activeSession,
    // Plateformes ajoutées depuis : activées par défaut, les choix déjà faits sont gardés.
    // Éléments d'overlay ajoutés depuis : valeurs par défaut, les choix déjà faits sont gardés.
    settings: migrateSettings({
      ...DEFAULT_SETTINGS,
      ...raw.settings,
      importPlatforms: { ...DEFAULT_SETTINGS.importPlatforms, ...raw.settings?.importPlatforms },
      overlayItems: { ...DEFAULT_SETTINGS.overlayItems, ...raw.settings?.overlayItems }
    })
  }
}

/** Date de la copie de secours reprise au démarrage (bibliothèque illisible), sinon null. */
export let restoredFrom: string | null = null

export function loadData(): PersistedData {
  const path = file()
  if (existsSync(path)) {
    try {
      return fromRaw(JSON.parse(readFileSync(path, 'utf8')))
    } catch (err) {
      console.error('Bibliothèque illisible, une copie est conservée', err)
      void rename(path, path + '.corrompu-' + Date.now())
      // La copie lisible la plus récente prend le relais : la version précédente, puis les copies du jour.
      const candidates: [string, string][] = [[previousFile(), new Date(statMtime(previousFile())).toISOString()], ...backupNames().reverse().map((n): [string, string] => [join(backupDir(), n), n.slice('bibliotheque-'.length, -'.json'.length)])]
      for (const [path, date] of candidates) {
        try {
          const data = fromRaw(JSON.parse(readFileSync(path, 'utf8')))
          restoredFrom = date
          saveData(data)
          return data
        } catch {
          /* copie illisible aussi : la suivante */
        }
      }
    }
  }
  return { version: 1, collections: [], games: [], candidates: [], settings: { ...DEFAULT_SETTINGS } }
}

const statMtime = (path: string) => {
  try {
    return statSync(path).mtimeMs
  } catch {
    return Date.now()
  }
}

/** Noms des copies de secours, de la plus ancienne à la plus récente. */
function backupNames(): string[] {
  try {
    return readdirSync(backupDir()).filter((n) => /^bibliotheque-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()
  } catch {
    return []
  }
}

let backupDay = ''

/** Avant la première sauvegarde du jour, le fichier actuel (état de la veille) est copié dans les sauvegardes. */
async function dailyBackup(path: string): Promise<void> {
  const d = new Date()
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (day === backupDay || !existsSync(path)) return
  backupDay = day
  try {
    const target = join(backupDir(), `bibliotheque-${day}.json`)
    if (existsSync(target)) return
    await mkdir(backupDir(), { recursive: true })
    await copyFile(path, target)
    const names = (await readdir(backupDir())).filter((n) => /^bibliotheque-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()
    for (const old of names.slice(0, Math.max(0, names.length - BACKUPS_KEPT))) await unlink(join(backupDir(), old)).catch(() => undefined)
  } catch (err) {
    console.warn('Copie de secours impossible', err)
  }
}

let pending: PersistedData | null = null
let timer: NodeJS.Timeout | null = null
let writing: Promise<void> = Promise.resolve()

async function flush(): Promise<void> {
  if (!pending) return
  const data = pending
  pending = null
  const path = file()
  const tmp = path + '.tmp'
  await dailyBackup(path)
  try {
    await writeFile(tmp, serialize(data), 'utf8')
    // L'ancienne version est gardée à part avant d'être remplacée (le fichier actuel est lisible : il vient d'être écrit par nous).
    if (existsSync(path)) await copyFile(path, previousFile()).catch(() => undefined)
    // Un antivirus ou l'indexation de Windows peut tenir le fichier un instant : quelques nouvelles tentatives.
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, path)
        break
      } catch (err) {
        if (attempt >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err
        await new Promise((r) => setTimeout(r, 100 * (attempt + 1)))
      }
    }
  } catch (err) {
    // Données gardées pour la sauvegarde suivante, sauf si une plus récente attend déjà.
    pending ??= data
    throw err
  }
}

/** Contenu enregistrable (sans les champs calculés au chargement). */
export const serialize = (data: PersistedData) => JSON.stringify({ ...data, games: data.games.map(({ missing: _missing, ...g }) => g) }, null, 2)

/** Sauvegarde différée et atomique (fichier temporaire puis renommage). */
export function saveData(data: PersistedData): void {
  pending = data
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    writing = writing.catch(() => undefined).then(flush).catch((err) => console.error('Sauvegarde impossible', err))
  }, 300)
}

export async function saveNow(): Promise<void> {
  if (timer) clearTimeout(timer)
  timer = null
  // Un échec précédent ne doit pas empêcher cette sauvegarde.
  const job = writing.catch(() => undefined).then(flush)
  writing = job.catch(() => undefined)
  await job
}
