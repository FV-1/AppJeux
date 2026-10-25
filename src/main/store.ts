import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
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

/** Réglages d'anciennes versions : accents remplacés par une teinte plus contrastée. */
function migrateSettings(s: Settings): Settings {
  const accent = ACCENT_MIGRATIONS[s.accent.toLowerCase()]
  return accent ? { ...s, accent } : s
}

export function loadData(): PersistedData {
  const path = file()
  if (existsSync(path)) {
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<PersistedData>
      return {
        version: 1,
        collections: raw.collections ?? [],
        games: raw.games ?? [],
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
    } catch (err) {
      console.error('Bibliothèque illisible, une copie est conservée', err)
      void rename(path, path + '.corrompu-' + Date.now())
    }
  }
  return { version: 1, collections: [], games: [], candidates: [], settings: { ...DEFAULT_SETTINGS } }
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
  const clean = { ...data, games: data.games.map(({ missing: _missing, ...g }) => g) }
  try {
    await writeFile(tmp, JSON.stringify(clean, null, 2), 'utf8')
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
