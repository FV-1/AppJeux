import { app, dialog, type BrowserWindow } from 'electron'
import type { Api, AppState, AskOptions, EmuScanReport, Settings } from '@shared/types'
import type { CardsService } from '../cardsService'
import type { ControllerCompat } from '../controllerCompat'
import type { DebugService } from '../debugService'
import type { EmulationManager } from '../emulation/manager'
import type { Discover } from '../discover'
import type { Downloads } from '../downloads'
import type { FreeGames } from '../freeGames'
import type { Library } from '../library'
import type { SaveService } from '../gameSaves'
import type { Overlay } from '../overlay'
import type { SteamLibrary } from '../steamLibrary'
import type { Updater } from '../updater'

type AllHandlers = { [K in keyof Api]: Api[K] extends (...a: infer A) => infer R ? (...a: A) => R | Awaited<R> : never }

/** Appels de l'interface traités par le processus principal (les abonnements et le zoom restent dans le preload). */
export type Handlers = Omit<AllHandlers, 'onState' | 'onDiscover' | 'onFreeGames' | 'onPadGuide' | 'onSessionEnded' | 'onPopup' | 'onVisibility' | 'onNotice' | 'onAsk' | 'setZoom' | 'getZoom'>

/**
 * Ce dont les gestionnaires IPC ont besoin du processus principal. Les services sont créés au démarrage
 * (app.whenReady) : ils sont lus au moment de l'appel, jamais gardés à part.
 */
export interface MainContext {
  readonly win: BrowserWindow | null
  readonly library: Library
  readonly cards: CardsService
  readonly downloads: Downloads
  readonly debug: DebugService
  readonly discover: Discover
  readonly freeGames: FreeGames
  readonly steamLibrary: SteamLibrary
  readonly updater: Updater
  readonly overlay: Overlay
  readonly compat: ControllerCompat
  readonly emulation: EmulationManager
  readonly saves: SaveService
  readonly startInPadMode: boolean
  fullState(): AppState
  askUser(o: AskOptions): Promise<number>
  answerAsk(id: number, response: number): void
  scan(): Promise<void>
  /** Scan des dossiers de jeux émulés, suivi d'un popup s'il a ajouté ou retrouvé des jeux. */
  emuScan(): Promise<EmuScanReport>
  launch(gameId: string, actionId?: string): Promise<void>
  stopGame(): Promise<number>
  showWindow(): void
  setPadMode(on: boolean): void
  gamePids(): Promise<number[]>
  unmuteGame(): Promise<boolean>
  coverColor(id: string): Promise<[number, number, number] | null>
  imageLight(urls: string[]): Promise<({ light: number; dark: number } | null)[]>
  applyLoginItem(s: Settings): void
  applyOverlayHotkey(): void
  /** Quitte AppJeux pour de bon (pas de repli dans la zone de notification). */
  quit(): void
}

export async function pickFolder(ctx: MainContext, title: string): Promise<string | null> {
  const r = await dialog.showOpenDialog(ctx.win!, { title, properties: ['openDirectory'] })
  return r.canceled ? null : r.filePaths[0]
}

/** Choix du dossier des téléchargements, aussi enregistré comme Dossier de bibliothèque. */
export async function chooseDownloadFolder(ctx: MainContext): Promise<boolean> {
  const { library } = ctx
  const result = await dialog.showOpenDialog(ctx.win!, { title: 'Choisir le dossier des téléchargements et des jeux extraits', defaultPath: library.settings.downloadFolder || app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] })
  if (result.canceled || !result.filePaths[0]) return false
  library.updateSettings({ downloadFolder: result.filePaths[0] })
  library.addLibraryFolder(result.filePaths[0])
  return true
}

/** Date du jour au format aaaa-mm-jj (noms de fichiers exportés). */
export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
