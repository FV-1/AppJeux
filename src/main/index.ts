import { Downloads } from './downloads'
import { GoFileBrowser } from './gofile'
import { importCompletedDownload, stopExtractions } from './downloadImport'
import { VirusTotal } from './virusTotal'
import { virusTotalKey, virusTotalConfigured, setVirusTotalKey } from './virusTotalKey'
import { DebugService, debugCsv } from './debugService'
import { captureConsole, captureNodeNetwork, debugLog } from './debugLog'
import { captureChromiumNetwork } from './debugElectron'
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, Notification, powerMonitor, protocol, session, shell, Tray } from 'electron'
import { basename, join, normalize, sep } from 'node:path'
import { Overlay } from './overlay'
import { allowFps, cleanPresentMon, FpsMeter, fpsStatus, installPresentMon, presentMonPath } from './fps'
import { pathToFileURL } from 'node:url'
import type { Api, AppState, AskOptions, BatchOp, CollectionRules, DownloadTask, Game, GamePatch, MatchResult, PopupEvent, Settings, Trailer, VisualKind } from '@shared/types'
import { Discover } from './discover'
import { SteamLibrary } from './steamLibrary'
import { Updater } from './updater'
import { audioOutputs, focusProcesses, helperProcesses, muteProcesses, unmuteProcesses, onGuideButton, setAudioOutput, startPadHelper, stopXInput, systemVolume, xinputBattery, xinputRumble } from './xinput'
import { fetchBuffer, vividColor } from './coverTheme'
import { localPathOf } from './images'
import { readFileSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { imagesRoot } from './images'
import { launchExe, SessionTracker } from './launcher'
import { Library } from './library'
import { backupDir, restoredFrom } from './store'
import { igdbTrailers, searchMatches, steamTrailers, testKeys } from './sources'
import { ControllerCompat, systemDeps, type CompatLease } from './controllerCompat'
import { hardware, listProcesses, powershell, setFastProcessList } from './windows'
import { execFile, spawn } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'

protocol.registerSchemesAsPrivileged([
  { scheme: 'appjeux', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])

// Dossier de données séparé (tests, essais) : APPJEUX_DATA=chemin
if (process.env['APPJEUX_DATA']) app.setPath('userData', process.env['APPJEUX_DATA'])

// Seconde ouverture : la première fenêtre est ramenée devant (second-instance) et celle-ci s'arrête aussitôt,
// avant de charger la bibliothèque (sinon deux processus pourraient écrire le même fichier).
if (!app.requestSingleInstanceLock()) app.exit(0)

let win: BrowserWindow | null = null
let tray: Tray | null = null
let library: Library
let tracker: SessionTracker | null = null
let discover: Discover
let steamLibrary: SteamLibrary
let downloads: Downloads
let updater: Updater
let debug: DebugService
let compat: ControllerCompat
/** Préparation de la manette pour la partie en cours (DS4Windows ouvert par AppJeux, à refermer). */
let compatLease: CompatLease | null = null
let overlay: Overlay
/** Raccourci global de l'overlay actuellement enregistré auprès de Windows. */
let overlayKey = ''

/** (Ré)enregistre le raccourci global de l'overlay d'après les réglages. */
function applyOverlayHotkey(): void {
  if (overlayKey) globalShortcut.unregister(overlayKey)
  overlayKey = ''
  const key = library.settings.overlayHotkey.trim()
  if (!key) return
  try {
    if (globalShortcut.register(key, () => overlay.toggle())) overlayKey = key
    else notice(`Le raccourci ${key} de l'overlay est déjà pris par un autre programme : choisis-en un autre dans Paramètres › Général.`, true)
  } catch {
    notice(`Raccourci de l'overlay invalide : ${key}`, true)
  }
}
const stopNodeDebug = captureNodeNetwork()
const stopConsoleDebug = captureConsole()
let stopChromiumDebug = () => {}
let quitting = false
/** Le mode manette est ouvert (plein écran) : AppJeux revient au premier plan à la fin d'une partie. */
let padMode = false
/** Lancé au démarrage de Windows directement en mode manette. */
const startInPadMode = process.argv.includes('--manette')

/**
 * Jeux de la liste de souhaits passés en promo (ou mieux soldés qu'à la dernière alerte) : popup et notification
 * Windows, une seule fois par promo.
 */
function checkWishlist(): void {
  const s = library.settings
  if (!s.wishlist?.length) return
  const items = discover.state().items
  const seen = { ...s.wishlistSeen }
  let changed = false
  for (const appId of s.wishlist) {
    const item = items.find((i) => i.appId === appId)
    if (!item) continue
    const discount = item.price?.discount ?? 0
    const before = seen[appId] ?? 0
    if (discount > before) popup({ kind: 'wishlist-sale', appId, title: item.name ?? item.title, discount, price: item.price?.final })
    if (discount !== before) {
      seen[appId] = discount
      changed = true
    }
  }
  if (changed) library.updateSettings({ wishlistSeen: seen })
}

/** Prix de Découvrir relus s'ils datent de plus d'un jour, puis alertes de la liste de souhaits. */
async function refreshPricesIfOld(): Promise<void> {
  const at = discover.state().pricesAt ?? 0
  if (Date.now() - at < 86_400_000) return
  await discover.refreshPrices().catch(() => undefined)
  checkWishlist()
}

const iconPath = () => join(app.getAppPath(), 'resources', 'icon.png')

/** Programmes du jeu en cours (ceux que suit la Session). */
async function gamePids(): Promise<number[]> {
  const t = tracker
  if (!t) return []
  return (await listProcesses().catch(() => [])).filter((p) => t.matches(p)).map((p) => p.ProcessId)
}

/** Programmes du jeu dont AppJeux a coupé le son (retour au menu du mode manette pendant une partie). */
let mutedGame: number[] | null = null

async function muteGame(): Promise<void> {
  if (!tracker || mutedGame) return
  const pids = await gamePids()
  if (pids.length && (await muteProcesses(pids, true)) > 0) mutedGame = pids
}

/** Rétablit le son du jeu coupé par AppJeux (retour au jeu, sortie du mode manette, fin de partie). */
async function unmuteGame(): Promise<boolean> {
  const pids = mutedGame
  mutedGame = null
  return !!pids && (await muteProcesses(pids, false)) > 0
}

/**
 * Jeux terminés pendant que leur son était coupé (fermeture depuis le menu, plantage) : Windows retient la
 * coupure pour ce programme. Leur son est rétabli au lancement suivant.
 */
const soundFile = () => join(app.getPath('userData'), 'son-a-retablir.json')
function soundToRestore(): string[] {
  try {
    const v = JSON.parse(readFileSync(soundFile(), 'utf8'))
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function setSoundToRestore(ids: string[]): void {
  try {
    writeFileSync(soundFile(), JSON.stringify([...new Set(ids)]))
  } catch {
    /* au pire, le son reste à rétablir à la main dans le mélangeur de volume */
  }
}
/** Après le lancement d'un jeu resté muet, rétablit son son dès que ses flux audio apparaissent. */
function restoreSoundLater(gameId: string): void {
  if (!soundToRestore().includes(gameId)) return
  for (const delay of [8_000, 20_000, 45_000])
    setTimeout(async () => {
      if (!soundToRestore().includes(gameId) || library.running?.gameId !== gameId) return
      if ((await unmuteProcesses(await gamePids())) > 0) setSoundToRestore(soundToRestore().filter((id) => id !== gameId))
    }, delay)
}

function showWindow(): void {
  if (!win) return createWindow()
  // Mode manette pendant une partie : le jeu passe en arrière-plan, son son est coupé le temps du menu.
  if (padMode && tracker) void muteGame()
  if (win.isMinimized()) win.restore()
  win.show()
  if (padMode) win.setFullScreen(true)
  // Windows refuse souvent de passer devant un jeu : un court « toujours au premier plan » force le passage.
  win.setAlwaysOnTop(true)
  win.focus()
  setTimeout(() => win?.setAlwaysOnTop(false), 400)
  // Windows peut refuser de passer devant un jeu : le programme d'assistance force le passage au premier plan.
  void focusProcesses([process.pid])
}

/** Ouverture / fermeture de Windows au démarrage (normal ou directement en mode manette). */
function applyLoginItem(s: Settings): void {
  app.setLoginItemSettings({ openAtLogin: s.autoStart || s.padStartup, args: s.padStartup ? ['--manette'] : [] })
}

/** Ferme les programmes du jeu en cours (ceux que suit la Session). */
async function stopGame(): Promise<number> {
  if (!tracker) throw new Error('Aucun jeu en cours')
  // Son rétabli avant la fermeture : sinon Windows garderait le jeu muet pour la prochaine partie. Windows
  // n'enregistre ce changement qu'après un court délai : le jeu est fermé ensuite.
  if (await unmuteGame()) await new Promise((r) => setTimeout(r, 3000))
  const t = tracker
  const running = async () => (await listProcesses()).filter((p) => t.matches(p)).map((p) => p.ProcessId)
  const pids = await running()
  if (!pids.length) throw new Error('Programme du jeu introuvable')
  const kill = (list: number[], force: boolean) =>
    Promise.all(list.map((pid) => new Promise((r) => execFile('taskkill.exe', ['/PID', String(pid), '/T', ...(force ? ['/F'] : [])], { windowsHide: true }, r))))
  // D'abord une demande de fermeture normale (le jeu peut finir d'écrire sa sauvegarde), puis de force après 8 s.
  await kill(pids, false)
  for (let waited = 0; waited < 8000; waited += 1000) {
    await new Promise((r) => setTimeout(r, 1000))
    if (!(await running().catch(() => [])).length) return pids.length
  }
  const left = await running().catch(() => pids)
  if (left.length) await kill(left, true)
  return pids.length
}

/** Bandes-annonces déjà lues, par Fiche (numéro Steam et titre). */
const trailerCache = new Map<string, { trailers: Trailer[]; at: number }>()

const colorCache = new Map<string, [number, number, number] | null>()
async function coverColor(id: string): Promise<[number, number, number] | null> {
  const url = library.game(id).fiche?.cover
  if (!url) return null
  if (colorCache.has(url)) return colorCache.get(url)!
  const local = localPathOf(url)
  const buf = local ? await readFile(local).catch(() => null) : await fetchBuffer(url)
  const c = buf ? vividColor(buf) : null
  colorCache.set(url, c)
  return c
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#0B0D12',
    title: 'AppJeux',
    icon: iconPath(),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0B0D12', symbolColor: '#9AA3B5', height: 44 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      // Le bouton PS / Xbox doit être entendu pendant qu'un jeu est au premier plan.
      backgroundThrottling: false
    }
  })
  win.once('ready-to-show', () => win?.show())
  // L'arrière-plan n'est pas ralenti (bouton PS / Xbox) : l'interface est prévenue pour suspendre ses mises à jour.
  const visibility = (visible: boolean) => () => win?.webContents.send('visibility', visible)
  win.on('show', visibility(true))
  win.on('restore', visibility(true))
  win.on('hide', visibility(false))
  win.on('minimize', visibility(false))
  win.webContents.on('console-message', details => {
    const level = details.level === 'error' ? 'error' : details.level === 'warning' ? 'warn' : 'info'
    debugLog.event(level, 'Interface', details.message, { fichier: details.sourceId, ligne: details.lineNumber })
  })
  win.webContents.on('render-process-gone', (_event, details) => {
    debugLog.event('error', 'Interface', 'Processus de rendu arrêté', details)
    cancelAsks()
  })
  win.webContents.on('did-navigate', cancelAsks)
  win.on('close', (e) => {
    // Pendant une Session de jeu, la fermeture garde le launcher dans la zone de notification.
    if (!quitting && (library.running || downloads?.hasActive())) {
      e.preventDefault()
      win?.hide()
    }
  })
  win.on('closed', () => {
    win = null
    cancelAsks()
    // La fenêtre de l'overlay, même cachée, empêcherait « toutes les fenêtres fermées » et donc la fermeture d'AppJeux.
    if (!library?.running) overlay?.destroy()
  })
  // L'utilisateur revient au jeu par lui-même (Alt+Tab, clic) : le son du jeu est rétabli.
  win.on('blur', () => void unmuteGame())
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function createTray(): void {
  tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16 }))
  tray.setToolTip('AppJeux')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Ouvrir AppJeux', click: showWindow },
      { type: 'separator' },
      {
        label: 'Quitter',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', showWindow)
}

/**
 * Temps de jeu relevé par Steam ajouté aux jeux Steam de la Bibliothèque. S'il dépasse celui d'AppJeux (jeu joué
 * hors AppJeux), il sert de total et de date de dernière partie ; le temps d'AppJeux reste dans appPlaytimeSec.
 */
function withSteamPlaytime(games: Game[]): Game[] {
  const owned = steamLibrary.state.games
  if (!owned.length) return games
  const byId = new Map(owned.map((o) => [String(o.appId), o]))
  const count = library.settings.countSteamPlaytime !== false
  return games.map((g) => {
    const o = g.platform === 'steam' && g.platformId ? byId.get(g.platformId) : undefined
    if (!o?.playtimeMin) return g
    const steamSec = o.playtimeMin * 60
    if (!count || steamSec <= g.playtimeSec) return { ...g, steamPlaytimeSec: steamSec }
    return { ...g, steamPlaytimeSec: steamSec, appPlaytimeSec: g.playtimeSec, playtimeSec: steamSec, lastPlayedAt: Math.max(g.lastPlayedAt ?? 0, o.lastPlayed ?? 0) || undefined }
  })
}

const fullState = (): AppState => {
  const snap = library.snapshot()
  return { ...snap, games: withSteamPlaytime(snap.games), update: updater.status, steam: steamLibrary.state }
}

let broadcastQueued = false
/**
 * Envoie l'état complet à l'interface. Les changements faits d'un même élan (Scan, Fiches…) partent en
 * un seul envoi, avant la réponse de l'appel IPC en cours : l'interface n'est redessinée qu'une fois.
 */
function broadcast(): void {
  if (broadcastQueued) return
  broadcastQueued = true
  queueMicrotask(() => {
    broadcastQueued = false
    if (win && !win.isDestroyed()) win.webContents.send('state', fullState())
  })
}

const notice = (text: string, error = false) => win?.webContents.send('notice', { text, error })

/** Texte de la notification Windows d'un popup (seulement ceux qui valent d'interrompre l'utilisateur). */
function systemNotice(e: PopupEvent): { title: string; body: string } | null {
  if (e.kind === 'download-ready') return { title: 'Prêt à jouer', body: `${e.title} est téléchargé et ajouté à ta bibliothèque.` }
  if (e.kind === 'download-done') return { title: 'Téléchargement terminé', body: e.title }
  if (e.kind === 'download-failed') return { title: 'Téléchargement interrompu', body: `${e.title}${e.text ? ` : ${e.text}` : ''}` }
  if (e.kind === 'import-failed') return { title: 'Extraction impossible', body: e.title }
  if (e.kind === 'update') return { title: 'Mise à jour disponible', body: `AppJeux ${e.version} est prêt à être installé.` }
  if (e.kind === 'wishlist-sale') return { title: `${e.title} : -${e.discount} %`, body: e.price != null ? `En promo sur Steam à ${(e.price / 100).toFixed(2).replace('.', ',')} €` : 'En promo sur Steam' }
  return null
}

/**
 * Popup dans l'appli (mode bureau et mode manette). Si AppJeux est caché (partie en cours, zone de notification),
 * Windows affiche aussi une notification ; un clic ramène AppJeux.
 */
function popup(e: PopupEvent): void {
  if (quitting || !win || win.isDestroyed()) return
  const w = win
  const send = () => w.webContents.send('popup', e)
  // Page encore en chargement (Scan du démarrage) : envoyé dès qu'elle est prête.
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', send)
  else send()
  const sys = systemNotice(e)
  if (sys && (!w.isVisible() || w.isMinimized()) && Notification.isSupported()) {
    const n = new Notification({ ...sys, icon: iconPath() })
    n.on('click', showWindow)
    n.show()
  }
}

/** Téléchargement fini : popup selon son issue. */
function downloadPopup(task: DownloadTask): void {
  if (task.status === 'error') popup({ kind: 'download-failed', title: task.title, text: task.error })
  else if (task.importStatus === 'added' && task.gameId) popup({ kind: 'download-ready', gameId: task.gameId, title: task.title })
  else if (task.importStatus === 'manual') popup({ kind: 'download-done', title: task.title, text: task.importMessage })
  else if (task.importStatus === 'error') popup({ kind: 'import-failed', title: task.title, text: task.importMessage })
}

/** Scan suivi d'un popup s'il a trouvé quelque chose (jeux de Plateforme ajoutés, dossiers à valider). */
async function scan(): Promise<void> {
  const known = new Set(library.snapshot().candidates.map((c) => c.id))
  const games = library.games.length
  await library.scan()
  const candidates = library.snapshot().candidates.filter((c) => !known.has(c.id)).length
  const added = Math.max(0, library.games.length - games)
  if (candidates || added) popup({ kind: 'scan', added, candidates })
}

/** Dernière version annoncée en popup : une seule fois par version. */
let announcedVersion = ''

/** Questions en attente de réponse de l'interface, par numéro. */
const asks = new Map<number, { resolve: (response: number) => void; cancelId: number }>()
let askId = 0

/**
 * Pose une question dans une fenêtre de l'appli (stylée, utilisable à la manette) plutôt qu'avec une fenêtre de
 * Windows. Si l'appli est fermée en arrière-plan, la question attend sa réouverture.
 */
function askUser(o: AskOptions): Promise<number> {
  const cancelId = o.cancelId ?? 0
  if (!win || win.isDestroyed()) return dialog.showMessageBox({ type: o.tone === 'danger' ? 'warning' : o.tone ?? 'question', title: o.title, message: o.message, detail: o.detail, buttons: o.buttons, defaultId: o.defaultId, cancelId }).then((r) => r.response)
  const id = ++askId
  return new Promise((resolve) => {
    asks.set(id, { resolve, cancelId })
    win!.webContents.send('ask', { ...o, id })
  })
}

/** Interface rechargée ou arrêtée : les questions restées ouvertes sont annulées. */
function cancelAsks(): void {
  for (const { resolve, cancelId } of asks.values()) resolve(cancelId)
  asks.clear()
}

/** Lancement en préparation (manette, Plateforme) : un double appui ne lance pas le jeu deux fois. */
let launching = false

async function launch(gameId: string, actionId?: string): Promise<void> {
  const game = library.game(gameId)
  if (library.running) throw new Error('Un jeu est déjà en cours')
  const action = actionId ? game.actions.find((a) => a.id === actionId) : undefined
  if (action) return startGame(game, action)
  if (launching) throw new Error('Lancement déjà en cours')
  launching = true
  try {
    await startGame(game, undefined)
  } finally {
    launching = false
  }
}

async function startGame(game: Game, action: Game['actions'][number] | undefined): Promise<void> {
  // Compatibilité manette : préparée avant le jeu (sauf pour les Actions secondaires), jamais bloquante.
  if (!action) {
    await compat.release(compatLease)
    const prepared = await compat.prepare(game, (text) => notice(text))
    compatLease = prepared.lease
    for (const n of prepared.notices) notice(n.text, n.error)
  }
  // Jeux de Plateforme : c'est la Plateforme qui lance le jeu (DRM, mises à jour, connexion).
  const viaPlatform = !action && !!game.launchUri
  try {
    if (viaPlatform) await shell.openExternal(game.launchUri!)
    else await launchExe(game, action?.exe ?? game.exe, action?.args ?? game.args, action ? '' : game.cwd)
  } catch (e) {
    if (!action) await releaseCompat()
    throw e
  }
  // Les Actions secondaires (« Configurer »…) ne comptent pas comme du temps de jeu.
  if (action) return
  const startedAt = Date.now()
  library.sessionStarted(game.id, startedAt)
  if (library.settings.minimizeToTray) win?.hide()
  // Une Plateforme peut mettre du temps à démarrer ou à mettre le jeu à jour : on patiente plus longtemps.
  const graceMs = viaPlatform ? 180_000 : 30_000
  tracker = new SessionTracker(
    game,
    startedAt,
    (endedAt, seen) => {
      tracker = null
      // Partie finie son coupé : Windows le retiendrait pour ce jeu, il sera rétabli au prochain lancement.
      if (mutedGame) setSoundToRestore([...soundToRestore(), game.id])
      mutedGame = null
      // Chronomètre affiché : décalé des pauses (veille, inactivité), il donne le temps réellement joué.
      const shownStart = library.running?.startedAt ?? startedAt
      // Aucun programme du jeu vu (plantage au démarrage, UAC refusé…) : pas de Session ni de temps de jeu.
      // Partie plus courte que la durée minimale : pas comptée non plus, et pas de bilan.
      const counted = library.sessionEnded(game.id, startedAt, seen ? endedAt : startedAt)
      overlay.hide()
      void releaseCompat()
      if (library.settings.restoreAfterSession || padMode) showWindow()
      if (seen && counted) win?.webContents.send('session-ended', { gameId: game.id, sec: Math.round((endedAt - shownStart) / 1000) })
      else if (!seen) popup({ kind: 'game-not-started', gameId: game.id })
    },
    graceMs
  )
  tracker.onAlive = (at) => library.sessionAlive(at)
  // Veille du PC ou inactivité (réglage) : la pause n'est pas comptée.
  tracker.onPause = (end, resumedAt) => library.sessionPaused(end, resumedAt)
  tracker.idleLimitSec = Math.max(0, library.settings.idlePauseMin) * 60
  tracker.idleSeconds = () => powerMonitor.getSystemIdleTime()
  tracker.start()
  restoreSoundLater(game.id)
  if (library.settings.overlayAutoShow) overlay.show()
}

/** Referme ce qu'AppJeux a ouvert pour la manette (rien si DS4Windows était déjà ouvert). */
async function releaseCompat(): Promise<void> {
  const lease = compatLease
  compatLease = null
  await compat.release(lease)
}

type Handlers = { [K in keyof Api]: Api[K] extends (...a: infer A) => infer R ? (...a: A) => R | Awaited<R> : never }

function registerIpc(): void {
  const pickFolder = async (title: string): Promise<string | null> => {
    const r = await dialog.showOpenDialog(win!, { title, properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  }
  const chooseDownloadFolder = async (): Promise<boolean> => {
    const result = await dialog.showOpenDialog(win!, { title: 'Choisir le dossier des téléchargements et des jeux extraits', defaultPath: library.settings.downloadFolder || app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled || !result.filePaths[0]) return false
    library.updateSettings({ downloadFolder: result.filePaths[0] })
    library.addLibraryFolder(result.filePaths[0])
    return true
  }

  const handlers: Omit<Handlers, 'onState' | 'onDiscover' | 'onPadGuide' | 'onSessionEnded' | 'onPopup' | 'onVisibility' | 'onNotice' | 'onAsk' | 'setZoom' | 'getZoom'> = {
    debugState: force => debug.state(!!force),
    debugImages: () => debug.imageList(),
    debugQuery: sql => debug.query(sql),
    debugCapture: enabled => { debugLog.capturing = !!enabled },
    debugClear: kind => { if (!['network', 'events', 'all'].includes(kind)) throw new Error('Journal inconnu'); debugLog.clear(kind) },
    debugOpen: async (location, imageId) => {
      if (location === 'image') {
        const image = (await debug.imageList()).find(i => i.id === imageId)
        if (!image?.path || !image.path.startsWith(imagesRoot() + sep)) throw new Error('Image locale introuvable')
        shell.showItemInFolder(image.path); return
      }
      if (location !== 'data' && location !== 'images') throw new Error('Emplacement inconnu')
      const error = await shell.openPath(location === 'images' ? imagesRoot() : app.getPath('userData'))
      if (error) throw new Error(error)
    },
    debugExport: async options => {
      if (!['snapshot', 'network', 'events', 'images', 'query'].includes(options.kind)) throw new Error('Export inconnu')
      const value = options.kind === 'query' ? await debug.query(options.sql || '') : options.kind === 'images' ? await debug.imageList() : options.kind === 'snapshot' ? { ...await debug.state(), images: await debug.imageList() } : debugLog.snapshot()[options.kind]
      const csv = options.format === 'csv' && options.kind !== 'snapshot'
      const rows = options.kind === 'query' ? (value as Awaited<ReturnType<DebugService['query']>>).rows : value
      const text = csv ? debugCsv(rows as Record<string, unknown>[], options.kind === 'query' ? (value as Awaited<ReturnType<DebugService['query']>>).columns : undefined) : JSON.stringify(debugLog.redact(value), null, 2)
      const result = await dialog.showSaveDialog(win!, { title: 'Exporter le diagnostic', defaultPath: join(app.getPath('documents'), `AppJeux-debug-${options.kind}-${new Date().toISOString().slice(0, 10)}.${csv ? 'csv' : 'json'}`), filters: [{ name: csv ? 'CSV' : 'JSON', extensions: [csv ? 'csv' : 'json'] }] })
      if (result.canceled || !result.filePath) return null
      await writeFile(result.filePath, text, 'utf8')
      return result.filePath
    },
    chooseDownloadFolder: async () => { await chooseDownloadFolder() },
    downloadsFolder: () => library.settings.downloadFolder,
    downloadSources: () => downloads.listSources(),
    downloadList: () => downloads.list(),
    downloadStart: async (id) => {
      if (!library.settings.downloadFolder && !await chooseDownloadFolder()) return
      await downloads.start(id)
    },
    downloadAction: (id, action) => downloads.action(id, action),
    virusTotalConfigured: () => virusTotalConfigured(),
    virusTotalSetKey: (key) => { debugLog.protect(key); setVirusTotalKey(key) },
    getState: () => fullState(),
    importPlatforms: () => library.importPlatforms(),
    gameDescription: (id: string) => library.description(id),
    gameTrailers: async (id: string) => {
      const g = library.game(id)
      // Même Fiche revue dans les 6 h : pas de nouvel appel à Steam ou IGDB.
      const key = `${g.fiche?.steamAppId ?? ''}|${g.fiche?.title ?? g.customName ?? ''}`
      const hit = trailerCache.get(key)
      if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.trailers
      let trailers: Trailer[] = []
      if (g.fiche?.steamAppId) trailers = await steamTrailers(g.fiche.steamAppId)
      if (!trailers.length) trailers = await igdbTrailers(library.settings, g.fiche?.title ?? g.customName ?? '')
      trailerCache.set(key, { trailers, at: Date.now() })
      return trailers
    },
    setCoverTheme: (color: string | null) => library.setCoverTheme(color),
    xinputRumble: (ms: number, strength: number) => xinputRumble(ms, strength),
    setFullScreen: (on: boolean) => {
      padMode = !!on
      if (!on) void unmuteGame()
      win?.setFullScreen(!!on)
    },
    startupPadMode: () => startInPadMode,
    focusApp: () => showWindow(),
    backToGame: async () => {
      if (!win) return
      const pids = await gamePids()
      await unmuteGame()
      if (library.settings.minimizeToTray) win.hide()
      else win.minimize()
      // Le jeu repasse devant, même si d'autres fenêtres s'étaient ouvertes entre-temps.
      if (pids.length) await focusProcesses(pids)
    },
    answerAsk: (id: number, response: number) => {
      const pending = asks.get(id)
      if (!pending) return
      asks.delete(id)
      pending.resolve(Number.isInteger(response) ? response : pending.cancelId)
    },
    audioOutputs: () => audioOutputs(),
    setAudioOutput: (id: string) => {
      if (typeof id !== 'string') throw new Error('Sortie audio inconnue')
      return setAudioOutput(id)
    },
    stopGame: () => stopGame(),
    padBattery: () => xinputBattery(),
    volume: (cmd: 'get' | 'set' | 'mute', value?: number) => systemVolume(cmd, value),
    coverColor: (id: string) => coverColor(id),
    gameTimeToBeat: (id: string) => library.timeToBeat(id),
    gameController: (id: string) => library.controller(id),
    controllerStatus: (force?: boolean) => compat.status(force === true),
    controllerPlan: (gameId: string, force?: boolean) => {
      if (typeof gameId !== 'string') throw new Error('Jeu inconnu')
      return compat.plan(library.game(gameId), force === true)
    },
    uninstallGame: async (id: string) => {
      const g = library.game(id)
      // Jeux de Plateforme : c'est elle qui désinstalle proprement.
      const uri =
        g.platform === 'steam' && g.platformId
          ? `steam://uninstall/${g.platformId}`
          : g.platform === 'gog' && g.platformId
            ? `goggalaxy://openGameView/${g.platformId}`
            : g.platform === 'epic'
              ? 'com.epicgames.launcher://store/library'
              : g.platform === 'ubisoft'
                ? 'uplay://'
                : g.platform === 'battlenet'
                  ? 'battlenet://'
                  // EA app et Xbox : désinstallation depuis les applications installées de Windows.
                  : g.platform === 'ea' || g.platform === 'xbox'
                    ? 'ms-settings:appsfeatures'
                    : null
      if (uri) {
        await shell.openExternal(uri)
        return 'platform' as const
      }
      // Jeu hors plateforme : son propre désinstalleur s'il en a un.
      const unins = (await readdir(g.folder).catch(() => [] as string[])).find((f) => /^(unins\d*|uninstall[^\/]*)\.exe$/i.test(f))
      if (unins) {
        // Désinstalleur qui exige les droits administrateur : spawn échoue (événement « error »), Windows
        // demande alors l'élévation via le Shell.
        const started = await new Promise<boolean>((resolve) => {
          const child = spawn(join(g.folder, unins), [], { cwd: g.folder, detached: true, stdio: 'ignore' })
          child.once('error', () => resolve(false))
          child.once('spawn', () => {
            child.unref()
            resolve(true)
          })
        })
        if (!started) {
          const err = await shell.openPath(join(g.folder, unins))
          if (err) throw new Error(`Désinstalleur impossible à lancer : ${err}`)
        }
        return 'uninstaller' as const
      }
      await shell.openPath(g.folder)
      return 'folder' as const
    },
    power: async (kind: 'sleep' | 'restart' | 'shutdown') => {
      if (kind === 'sleep') {
        await library.flush()
        await powershell("Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)")
        return
      }
      await library.flush()
      execFile('shutdown.exe', [kind === 'restart' ? '/r' : '/s', '/t', '0'], { windowsHide: true })
    },
    createCollection: (name: string, rules?: CollectionRules) => library.createCollection(name, rules),
    setCollectionRules: (id: string, rules: CollectionRules) => library.setCollectionRules(id, rules),
    renameCollection: (id: string, name: string) => library.renameCollection(id, name),
    deleteCollection: (id: string) => library.deleteCollection(id),
    checkUpdates: () => updater.check(),
    installUpdate: async () => {
      // Quitter arrête les transferts (ceux de MEGA ne reprennent pas) et les extractions en cours.
      if (downloads.hasActive()) {
        const answer = await askUser({
          tone: 'warning',
          title: 'Mise à jour',
          message: 'Des téléchargements ou extractions sont en cours. Installer la mise à jour maintenant ?',
          detail: 'AppJeux va se fermer : les transferts en cours seront arrêtés et devront être relancés.',
          buttons: ['Annuler', 'Installer quand même'],
          defaultId: 0,
          cancelId: 0
        })
        if (answer !== 1) return
      }
      await updater.install(() => {
        quitting = true
        app.quit()
      })
    },
    updatesFolder: () => updater.resolvedFolder(),
    updateSettings: (patch: Partial<Settings>) => {
      debugLog.protect(patch.igdbClientSecret || '', patch.steamGridDbKey || '', patch.igdbClientId || '', patch.steamApiKey || '')
      const steamChanged = (patch.steamApiKey !== undefined && patch.steamApiKey !== library.settings.steamApiKey) || (patch.steamId !== undefined && patch.steamId !== library.settings.steamId)
      library.updateSettings(patch)
      if (steamChanged) void steamLibrary.refresh(true).catch(() => undefined)
      if (patch.autoStart !== undefined || patch.padStartup !== undefined) applyLoginItem(library.settings)
      if (patch.overlayHotkey !== undefined) applyOverlayHotkey()
      if (Object.keys(patch).some((k) => k.startsWith('overlay') && k !== 'overlayHotkey')) overlay.refresh()
    },
    overlayToggle: () => overlay.toggle(),
    fpsStatus: () => fpsStatus(app.getPath('userData')),
    fpsInstall: async () => {
      await installPresentMon(app.getPath('userData'), (input, init) => net.fetch(String(input), init))
      overlay.refresh()
      return fpsStatus(app.getPath('userData'))
    },
    fpsAllow: async () => {
      await allowFps()
      overlay.refresh()
      return fpsStatus(app.getPath('userData'))
    },
    addLibraryFolder: async () => {
      const path = await pickFolder('Ajouter un Dossier de bibliothèque')
      if (!path) return
      library.addLibraryFolder(path)
      void scan()
    },
    removeLibraryFolder: (path: string) => library.removeLibraryFolder(path),
    scan: () => scan(),
    acceptCandidate: (id: string, exe: string, match?: MatchResult) => library.acceptCandidate(id, exe, match),
    ignoreCandidate: (id: string) => library.ignoreCandidate(id),
    unignore: (path: string) => library.unignore(path),
    search: (q: string) => searchMatches(library.settings, q),
    addGameManually: async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: "Choisir l'exécutable du jeu",
        properties: ['openFile'],
        filters: [{ name: 'Programmes', extensions: ['exe', 'bat', 'lnk'] }]
      })
      return r.canceled ? null : library.addManual(r.filePaths[0])
    },
    updateGame: (id: string, patch: GamePatch) => library.updateGame(id, patch),
    rematch: (id: string, match: MatchResult) => library.applyMatch(id, match),
    removeGame: (id: string) => library.removeGame(id),
    removeGames: (ids: string[]) => {
      if (!Array.isArray(ids)) throw new Error('Jeux inconnus')
      library.removeGames(ids)
    },
    restoreRemoved: () => library.restoreRemoved(),
    batchGames: (ids: string[], op: BatchOp) => {
      if (!Array.isArray(ids)) throw new Error('Jeux inconnus')
      library.batchGames(ids, op)
    },
    reinstallGame: async (id: string) => {
      const g = library.game(id)
      const uri =
        g.platform === 'steam' && g.platformId
          ? `steam://install/${g.platformId}`
          : g.platform === 'gog' && g.platformId
            ? `goggalaxy://openGameView/${g.platformId}`
            : g.platform === 'epic'
              ? 'com.epicgames.launcher://store/library'
              : g.platform === 'ubisoft'
                ? 'uplay://'
                : g.platform === 'battlenet'
                  ? 'battlenet://'
                  : g.platform === 'riot'
                    ? 'riotclient://'
                    : g.platform === 'ea'
                      ? 'origin2://library/open'
                      : g.platform === 'xbox'
                        ? 'msxbox://'
                        : null
      if (!uri) throw new Error('Ce jeu ne vient pas d’une Plateforme')
      await shell.openExternal(uri)
    },
    exportLibrary: async () => {
      const d = new Date()
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const r = await dialog.showSaveDialog(win!, { title: 'Exporter ma bibliothèque', defaultPath: join(app.getPath('documents'), `AppJeux-bibliotheque-${day}.json`), filters: [{ name: 'Bibliothèque AppJeux', extensions: ['json'] }] })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, library.exportData(), 'utf8')
      return r.filePath
    },
    importLibrary: async () => {
      const r = await dialog.showOpenDialog(win!, { title: 'Importer une bibliothèque', properties: ['openFile'], filters: [{ name: 'Bibliothèque AppJeux', extensions: ['json'] }] })
      if (r.canceled || !r.filePaths[0]) return false
      const text = await readFile(r.filePaths[0], 'utf8')
      let count = 0
      try {
        const parsed = JSON.parse(text) as { games?: unknown[] }
        if (!Array.isArray(parsed.games)) throw new Error()
        count = parsed.games.length
      } catch {
        throw new Error("Ce fichier n'est pas une bibliothèque AppJeux")
      }
      if (library.running) throw new Error('Termine la partie en cours avant d’importer une bibliothèque')
      const answer = await askUser({
        tone: 'danger',
        title: 'Importer une bibliothèque',
        message: `Remplacer ta bibliothèque actuelle (${library.games.length} jeux) par celle du fichier (${count} jeux) ?`,
        detail: 'Ta bibliothèque actuelle est d’abord copiée dans le dossier des sauvegardes.',
        buttons: ['Annuler', 'Remplacer'],
        defaultId: 0,
        cancelId: 0
      })
      if (answer !== 1) return false
      await library.flush()
      await mkdir(backupDir(), { recursive: true })
      await writeFile(join(backupDir(), `bibliotheque-avant-import-${Date.now()}.json`), library.exportData(), 'utf8')
      library.importData(text)
      return true
    },
    relocateGame: async (id: string) => {
      const path = await pickFolder("Nouvel emplacement du Dossier d'installation")
      if (path) library.relocate(id, path)
    },
    recomputeSize: (id: string) => library.recomputeSize(id),
    launch: (id: string, actionId?: string) => launch(id, actionId),
    openFolder: async (path: string) => {
      // Dossiers seulement : shell.openPath lancerait un programme s'il recevait un fichier.
      const info = typeof path === 'string' ? await stat(path).catch(() => null) : null
      if (!info?.isDirectory()) throw new Error('Dossier introuvable')
      const err = await shell.openPath(path)
      if (err) throw new Error(err)
    },
    pickFile: async (kind: 'exe' | 'image', defaultPath?: string) => {
      const r = await dialog.showOpenDialog(win!, {
        defaultPath,
        properties: ['openFile'],
        filters:
          kind === 'exe'
            ? [{ name: 'Programmes', extensions: ['exe', 'bat', 'lnk'] }]
            : [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
      })
      return r.canceled ? null : r.filePaths[0]
    },
    setCustomImage: (id: string, kind: VisualKind, file: string) => library.setCustomImage(id, kind, file),
    savePoster: (id: string, kind: VisualKind, data: Uint8Array) => library.savePoster(id, kind, data),
    sgdbAssets: (id: string, kind: VisualKind, animated?: boolean) => library.sgdbAssets(id, kind, !!animated),
    setRemoteImage: (id: string, kind: VisualKind, url: string, animated?: boolean) => {
      if (!/^https:\/\//.test(url)) throw new Error('Lien refusé')
      return library.setRemoteImage(id, kind, url, !!animated)
    },
    hardware: (freshDisks?: boolean) => hardware(freshDisks === true),
    openExternal: (url: string) => {
      if (!/^https:\/\//.test(url)) throw new Error('Lien refusé')
      return shell.openExternal(url)
    },
    testKeys: async () => {
      const [keys, steam] = await Promise.all([
        testKeys(library.settings),
        library.settings.steamApiKey ? steamLibrary.refresh(true).then(() => true, () => false) : Promise.resolve(null)
      ])
      return { ...keys, steam }
    },
    refreshSteamLibrary: () => steamLibrary.refresh(true),
    discoverState: () => {
      void discover.resolveAll() // ne fait rien si tout est déjà en cache
      return discover.state()
    },
    discoverRefreshPrices: async () => {
      await discover.refreshPrices()
      checkWishlist()
    },
    discoverDetails: async (appId: number) => {
      const d = await discover.fetchDetails(appId)
      if (!d) throw new Error('Fiche Steam indisponible pour ce jeu')
      return d
    },
    discoverOther: (title: string) => discover.fetchOther(title),
    openSteam: (appId: number, action: 'store' | 'install' | 'reviews') => {
      if (!Number.isInteger(appId)) throw new Error('Jeu inconnu')
      const url = {
        store: `https://store.steampowered.com/app/${appId}`,
        install: `steam://install/${appId}`,
        reviews: `https://steamcommunity.com/app/${appId}/reviews/`
      }[action]
      return shell.openExternal(url)
    }
  }

  // Seule la page d'AppJeux peut appeler l'API (pas une page externe, ex. la fenêtre GoFile).
  const trusted = (url: string) => {
    const dev = process.env['ELECTRON_RENDERER_URL']
    if (dev && url.startsWith(dev)) return true
    return url.split('#')[0].split('?')[0].toLowerCase() === pathToFileURL(join(__dirname, '../renderer/index.html')).href.toLowerCase()
  }
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(name, async (e, ...args: unknown[]) => {
      if (!trusted(e.senderFrame?.url ?? '')) {
        debugLog.event('warn', 'IPC', `Appel refusé : ${name}`, { url: e.senderFrame?.url })
        throw new Error('Appel refusé')
      }
      const started = Date.now()
      const record = !name.startsWith('debug') && !['getState', 'downloadList', 'downloadSources', 'discoverState', 'startupPadMode', 'downloadsFolder', 'padBattery', 'coverColor', 'controllerStatus', 'controllerPlan', 'gameController'].includes(name) && !(name === 'volume' && args[0] === 'get')
      try {
        const result = await (fn as (...a: unknown[]) => unknown)(...args)
        if (record) debugLog.event('info', 'IPC', name, undefined, Date.now() - started)
        return result
      } catch (error) {
        if (record) debugLog.event('error', 'IPC', name, error, Date.now() - started)
        throw error
      }
    })
  }
}

app.on('second-instance', showWindow)

app.whenReady().then(() => {
  // Images en cache servies depuis le dossier de données, sans exposer le reste du disque.
  protocol.handle('appjeux', async (req) => {
    const url = new URL(req.url)
    const root = imagesRoot()
    const file = normalize(join(root, decodeURIComponent(url.pathname)))
    if (url.host !== 'img' || !file.startsWith(root + sep)) return new Response('Interdit', { status: 403 })
    // Lisible par fetch depuis l'interface : sert à fabriquer l'aperçu fixe des visuels animés.
    const res = await net.fetch(pathToFileURL(file).toString())
    const headers = new Headers(res.headers)
    headers.set('Access-Control-Allow-Origin', '*')
    // Un visuel n'est jamais réécrit sous le même nom (noms datés, « -o » une fois réduit) : il peut rester en cache.
    if (res.ok) headers.set('Cache-Control', 'public, max-age=31536000, immutable')
    return new Response(res.body, { status: res.status, headers })
  })

  // Accès HID réservé aux manettes Sony (vibration de la DualSense, voir lib/dualsense.ts).
  session.defaultSession.setDevicePermissionHandler((d) => d.deviceType === 'hid' && (d.device as { vendorId?: number }).vendorId === 0x054c)
  session.defaultSession.on('select-hid-device', (event, details, callback) => {
    event.preventDefault()
    callback(details.deviceList.find((d) => d.vendorId === 0x054c)?.deviceId ?? '')
  })

  library = new Library()
  debugLog.protect(library.settings.igdbClientSecret, library.settings.steamGridDbKey, library.settings.igdbClientId, library.settings.steamApiKey)
  steamLibrary = new SteamLibrary(() => library.settings, broadcast)
  // Jeux Steam possédés : affichés depuis le fichier, puis relus en arrière-plan s'ils datent.
  void steamLibrary.load().then(() => steamLibrary.refresh()).catch(() => undefined)
  stopChromiumDebug = captureChromiumNetwork(session.defaultSession)
  library.onChange(broadcast)
  discover = new Discover(() => library.settings)
  discover.onChange((s) => win?.webContents.send('discover', s))
  const virusTotal = new VirusTotal(virusTotalKey)
  downloads = new Downloads(session.defaultSession, {
    gofile: new GoFileBrowser(session.defaultSession),
    folder: () => library.settings.downloadFolder,
    ask: (o) => askUser(o),
    onSecurityCheck: (task, upload, changed) => virusTotal.check(task, upload, changed),
    onFinished: downloadPopup,
    stopSecurity: () => virusTotal.stop(),
    onComplete: (task, tasks, sources, allowUnverified, changed) => importCompletedDownload(task, tasks, sources, library, {
      allowUnverified, changed,
      verify: async file => {
        if (!(library.settings.virusTotalAutoCheck && virusTotalConfigured()) && !file.virusTotal) return true
        await virusTotal.check(file, false, changed)
        return file.virusTotal?.status === 'no-detections'
      }
    })
  })
  compat = new ControllerCompat(systemDeps(join(app.getPath('userData'), 'manette-session.json'), (level, message, detail) => debugLog.event(level, 'Manette', message, detail)))
  // DS4Windows laissé ouvert par AppJeux avant un plantage ou une coupure : refermé.
  void compat.recover()
  const dataDir = app.getPath('userData')
  void cleanPresentMon(dataDir)
  overlay = new Overlay({
    settings: () => library.settings,
    session: () => {
      const r = library.running
      if (!r) return null
      const g = library.games.find((x) => x.id === r.gameId)
      return { name: g ? g.customName || g.fiche?.title || basename(g.folder) : 'Jeu', startedAt: r.startedAt }
    },
    processes: async () => {
      const t = tracker
      if (!t) return []
      return (await listProcesses()).filter((p) => t.matches(p)).map((p) => ({ pid: p.ProcessId, name: p.Name }))
    },
    battery: xinputBattery,
    fps: new FpsMeter(() => presentMonPath(dataDir)),
    fpsReady: () => fpsStatus(dataDir)
  })
  applyOverlayHotkey()
  debug = new DebugService(() => ({ library: { ...library.snapshot(), steam: steamLibrary.state }, discover: discover.state().items, downloads: downloads.list() }), { data: app.getPath('userData'), images: imagesRoot(), version: app.getVersion() })
  registerIpc()
  createWindow()
  // Bouton Xbox : ramène AppJeux devant le jeu et ouvre le menu rapide.
  startPadHelper()
  setFastProcessList(helperProcesses)
  onGuideButton(() => {
    showWindow()
    win?.webContents.send('pad-guide')
  })
  createTray()
  updater = new Updater(() => library.settings.updatesFolder, () => {
    broadcast()
    const version = updater.status.available?.version
    if (version && version !== announcedVersion) {
      announcedVersion = version
      popup({ kind: 'update', version })
    }
  })
  updater.start()
  if (library.settings.scanOnStart && library.settings.libraryFolders.length) void scan()
  // Durées pour finir manquantes, en arrière-plan.
  setTimeout(() => void library.fillTimeToBeat().catch(() => undefined), 20_000)
  // Modes de jeu et thèmes des Fiches qui ne les ont pas (filtres de la Bibliothèque).
  setTimeout(() => void library.fillCategories().catch(() => undefined), 40_000)
  // Images remplacées laissées par les anciennes versions, une fois le démarrage passé.
  setTimeout(() => void library.pruneAllImages().catch(() => undefined), 60_000)
  // Une seule fois : réduction des visuels enregistrés avant la réduction automatique (rien ensuite).
  setTimeout(() => void library.shrinkAllImages().catch((err) => console.error('Réduction des images', err)), 90_000)
  // Prix de Découvrir et alertes de la liste de souhaits : au démarrage puis toutes les 6 h, si plus vieux d'un jour.
  setTimeout(() => void refreshPricesIfOld(), 120_000)
  setInterval(() => void refreshPricesIfOld(), 6 * 3600_000)
  // Veille du PC : la partie en cours s'arrête là (le temps de veille n'est pas compté) et la bibliothèque est enregistrée.
  powerMonitor.on('suspend', () => {
    tracker?.suspend()
    void library.flush().catch(() => undefined)
  })
  // Bibliothèque illisible au démarrage : la copie de secours reprise est signalée.
  if (restoredFrom) popup({ kind: 'library-restored', date: restoredFrom })
})

app.on('before-quit', () => {
  debug?.stop(); stopNodeDebug(); stopConsoleDebug(); stopChromiumDebug()
  quitting = true
  globalShortcut.unregisterAll()
  overlay?.destroy()
  downloads?.stop()
  stopExtractions()
  tracker?.stop()
  if (library?.running) library.sessionEnded(library.running.gameId, library.running.startedAt, Date.now())
})

app.on('will-quit', (e) => {
  if (!library) return
  e.preventDefault()
  // Quitter referme aussi le DS4Windows ouvert par AppJeux (au plus quelques secondes).
  const lease = compatLease
  compatLease = null
  const closing = lease ? Promise.race([compat.release(lease), new Promise((r) => setTimeout(r, 12_000))]) : Promise.resolve()
  // Le son du jeu est rétabli avant l'arrêt du programme d'assistance qui l'avait coupé.
  void Promise.all([library.flush(), closing, unmuteGame().catch(() => undefined)]).finally(() => {
    stopXInput()
    app.exit(0)
  })
})

app.on('window-all-closed', () => {
  if (!library?.running) app.quit()
})
