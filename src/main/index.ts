import { pruneThumbs, serveThumb } from './thumbs'
import { installYoutubeIdentity } from './youtube'
import { downloadFolderFor } from '@shared/downloadFolders'
import { nxEntries } from './nxCatalogue'
import { findGameFiles } from './emulation/scanner'
import { app, BrowserWindow, dialog, globalShortcut, Menu, nativeImage, net, Notification, powerMonitor, protocol, session, shell, Tray } from 'electron'
import { execFile } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AppState, AskOptions, DownloadTask, Game, PopupEvent, Settings } from '@shared/types'
import { ControllerCompat, systemDeps, type CompatLease } from './controllerCompat'
import { fetchBuffer, imageLightOf, vividColor, type ImageLight } from './coverTheme'
import { captureChromiumNetwork } from './debugElectron'
import { captureConsole, captureNodeNetwork, debugFetch, debugLog } from './debugLog'
import { takeInstallerChoices } from './installerChoices'
import { DebugService } from './debugService'
import { Discover } from './discover'
import { FreeGames } from './freeGames'
import { importCompletedDownload, stopExtractions } from './downloadImport'
import { Downloads } from './downloads'
import { cleanPresentMon, FpsMeter, fpsStatus, presentMonPath } from './fps'
import { GoFileBrowser } from './gofile'
import { imagesRoot, localPathOf } from './images'
import { registerIpc, type MainContext } from './ipc'
import { launchExe, SessionTracker } from './launcher'
import { LaunchTransition } from './launchTransition'
import { Library } from './library'
import { SaveService, windowsRegistry, type SaveEnv } from './gameSaves'
import { steamInstallPath } from './platforms'
import { CardsService } from './cardsService'
import { Overlay } from './overlay'
import { downloadPopupEvent, systemNotice } from './popups'
import { EmulationManager, EmuError, EmuSession, missingFileMessage } from './emulation/manager'
import { SteamLibrary } from './steamLibrary'
import { withSteamPlaytime } from './steamPlaytime'
import { readRiotSessions } from './riotPlaytime'
import { readValorantMatches } from './valorantMatches'
import { launchRiotGame, riotClientPath, riotLaunchTarget, systemRiotDeps, type RiotTarget } from './riotLaunch'
import { restoredFrom } from './store'
import { Updater } from './updater'
import { GITHUB_REPO } from './updates'
import { VirusTotal } from './virusTotal'
import { virusTotalConfigured, virusTotalKey } from './virusTotalKey'
import { listProcesses, setFastProcessList } from './windows'
import { closeMainWindow, focusProcesses, helperProcesses, launchGameWindow, muteProcesses, onGuideButton, startPadHelper, stopXInput, unmuteProcesses, windowTitle, xinputBattery } from './xinput'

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
let cards: CardsService
let tracker: SessionTracker | null = null
let discover: Discover
let freeGames: FreeGames
let steamLibrary: SteamLibrary
let downloads: Downloads
let updater: Updater
let debug: DebugService
let compat: ControllerCompat
/** Préparation de la manette pour la partie en cours (DS4Windows ouvert par AppJeux, à refermer). */
let compatLease: CompatLease | null = null
let overlay: Overlay
let launchTransition: LaunchTransition
let emulation: EmulationManager
let saves: SaveService
/** Session du jeu émulé en cours (émulateur lancé par AppJeux), null pour un jeu PC. */
let emuSession: EmuSession | null = null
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
  launchTransition?.dismiss()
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
  launchTransition?.dismiss()
  if (!tracker) throw new Error('Aucun jeu en cours')
  if (emuSession) return stopEmulated(emuSession)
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

/**
 * Fermeture d'un jeu émulé : l'émulateur lancé par AppJeux est prié de fermer sa fenêtre (il peut demander de
 * confirmer l'arrêt du jeu : il passe alors devant). Jamais de fermeture forcée, qui ferait perdre la partie.
 */
async function stopEmulated(session: EmuSession): Promise<number> {
  const pid = session.pid
  if (!pid || session.exited) throw new Error('Programme du jeu introuvable')
  session.to('stopping')
  await unmuteGame()
  await closeMainWindow(pid)
  for (let waited = 0; waited < 6000; waited += 1000) {
    await new Promise((r) => setTimeout(r, 1000))
    if (session.exited) return 1
  }
  // Toujours ouvert : une question de l'émulateur attend sûrement une réponse.
  await focusProcesses([pid])
  notice(`${session.adapter.name} demande de confirmer l'arrêt du jeu dans sa fenêtre.`)
  return 1
}

const colorCache = new Map<string, [number, number, number] | null>()
/** Couleur vive d'un jeu (barre lumineuse de la DualSense, ambiance aux couleurs du jeu) : celle de la jaquette, ou de
 * son image fixe si elle est animée ; à défaut (image presque grise, format non lu comme le WebP), celle de la bannière. */
async function coverColor(id: string): Promise<[number, number, number] | null> {
  const f = library.game(id).fiche
  const urls = [f?.animated?.cover ? f.posters?.cover : f?.cover, f?.animated?.hero ? f.posters?.hero : f?.hero]
  for (const url of urls) {
    if (!url) continue
    if (!colorCache.has(url)) {
      const local = localPathOf(url)
      const buf = local ? await readFile(local).catch(() => null) : await fetchBuffer(url)
      colorCache.set(url, buf ? vividColor(buf) : null)
    }
    const c = colorCache.get(url)
    if (c) return c
  }
  return null
}

/** Clarté des images (logos sombres, visuels presque noirs), gardée pendant la session. Images locales ou https seulement ;
 * au-delà de 8 Mo (visuel animé), pas de mesure : le décodage bloquerait le processus principal. */
const lightCache = new Map<string, Promise<ImageLight | null>>()
function imageLight(urls: string[]): Promise<(ImageLight | null)[]> {
  return Promise.all(
    urls.slice(0, 16).map((url) => {
      let p = lightCache.get(url)
      if (!p) {
        const local = localPathOf(url)
        p = (local ? readFile(local).catch(() => null) : url.startsWith('https://') ? fetchBuffer(url) : Promise.resolve(null)).then((buf) => (buf && buf.length <= 8_000_000 ? imageLightOf(buf) : null), () => null)
        lightCache.set(url, p)
      }
      return p
    })
  )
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
      // Le preload n'utilise que contextBridge, ipcRenderer et webFrame : il tourne dans le bac à sable.
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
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
  // Liens d'une Fiche ou du catalogue : ouverts dans le navigateur, seulement en https (pas file:, ms-…, etc.).
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    else debugLog.event('warn', 'Interface', 'Lien refusé', { url })
    return { action: 'deny' }
  })
  // La fenêtre ne quitte jamais l'interface d'AppJeux (lien sans target, glisser-déposer d'une URL…).
  win.webContents.on('will-navigate', (event, url) => {
    if (trustedPage(url)) return
    event.preventDefault()
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
  })
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Vrai pour la page de l'interface d'AppJeux (fichier compilé ou serveur de développement). */
function trustedPage(url: string): boolean {
  const dev = process.env['ELECTRON_RENDERER_URL']
  if (dev && url.startsWith(dev)) return true
  return url.split('#')[0].split('?')[0].toLowerCase() === pathToFileURL(join(__dirname, '../renderer/index.html')).href.toLowerCase()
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

const fullState = (): AppState => {
  const snap = library.snapshot()
  return { ...snap, games: withSteamPlaytime(snap.games, steamLibrary.state.games, library.settings.countSteamPlaytime !== false), update: updater.status, steam: steamLibrary.state, emuScanning: emulation?.scanning ?? false }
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
  const e = downloadPopupEvent(task)
  if (e) popup(e)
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

/** Peint la transition avant de masquer AppJeux ; un problème visuel ne bloque jamais le lancement. */
async function showLaunchTransition(game: Game): Promise<boolean> {
  if (library.settings.launchTransition === false) return false
  try {
    const f = game.fiche
    const shown = await launchTransition.show({
      title: game.customName || f?.title || basename(game.folder),
      hero: f?.posters?.hero || f?.hero, cover: f?.posters?.cover || f?.cover,
      logo: f?.posters?.logo || f?.logo, accent: library.settings.accent
    }, win)
    if (shown && (library.settings.minimizeToTray || padMode)) win?.hide()
    return shown
  } catch (error) {
    launchTransition.dismiss()
    debugLog.event('warn', 'Lancement', 'Transition indisponible ; lancement du jeu conservé', String(error))
    return false
  }
}

function watchLaunchTransition(game: Game): void {
  const sessionTracker = tracker
  const emulated = emuSession
  launchTransition.watch(async () => {
    if (!sessionTracker || tracker !== sessionTracker || library.running?.gameId !== game.id) return null
    // Pas de nouveau PowerShell à chaque sonde si le helper est momentanément indisponible.
    const processes = await helperProcesses()
    if (tracker !== sessionTracker) return null
    const pids = (processes ?? []).filter(p => sessionTracker.matches(p) && !/^(?:crashreport|crashpad|unins|setup|steamwebhelper)/i.test(p.Name)).map(p => p.ProcessId)
    const window = await launchGameWindow(pids)
    if (game.emulation && window && !emulated?.adapter.gameFromWindowTitle(window.title)) return null
    return window
  })
}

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
  // Jeu émulé : l'émulateur gère lui-même la manette (pas de DS4Windows), AppJeux suit la Session.
  if (game.emulation) return startEmulated(game)
  // Compatibilité manette : préparée avant le jeu (sauf pour les Actions secondaires), jamais bloquante.
  if (!action) {
    await compat.release(compatLease)
    const prepared = await compat.prepare(game, (text) => notice(text))
    compatLease = prepared.lease
    for (const n of prepared.notices) notice(n.text, n.error)
  }
  // Jeux de Plateforme : c'est la Plateforme qui lance le jeu (DRM, mises à jour, connexion).
  const viaPlatform = !action && !!game.launchUri
  // Jeux Riot : seul le Riot Client peut les démarrer, même ajoutés à la main (voir riotLaunch.ts).
  const riot = action ? null : riotLaunchTarget(game)
  const animated = !action && await showLaunchTransition(game)
  try {
    if (riot) await startRiotGame(riot)
    else if (viaPlatform) await shell.openExternal(game.launchUri!)
    else await launchExe(game, action?.exe ?? game.exe, action?.args ?? game.args, action ? '' : game.cwd)
  } catch (e) {
    if (animated) { launchTransition.dismiss(); showWindow() }
    if (!action) await releaseCompat()
    throw e
  }
  // Les Actions secondaires (« Configurer »…) ne comptent pas comme du temps de jeu.
  if (action) return
  const startedAt = Date.now()
  library.sessionStarted(game.id, startedAt)
  if (library.settings.minimizeToTray) win?.hide()
  // Une Plateforme peut mettre du temps à démarrer ou à mettre le jeu à jour : on patiente plus longtemps.
  const graceMs = viaPlatform || riot ? 180_000 : 30_000
  tracker = new SessionTracker(
    game,
    startedAt,
    (endedAt, seen) => {
      finishSession(game, startedAt, endedAt, seen)
      void releaseCompat()
    },
    graceMs
  )
  tracker.onAlive = (at) => library.sessionAlive(at)
  // Veille du PC ou inactivité (réglage) : la pause n'est pas comptée.
  tracker.onPause = (end, resumedAt) => library.sessionPaused(end, resumedAt)
  tracker.idleLimitSec = Math.max(0, library.settings.idlePauseMin) * 60
  tracker.idleSeconds = () => powerMonitor.getSystemIdleTime()
  tracker.start()
  watchLaunchTransition(game)
  restoreSoundLater(game.id)
  if (library.settings.overlayAutoShow) overlay.show()
}

/**
 * Jeu Riot : vérifie que le Riot Client est installé, puis lui fait lancer le jeu sans bloquer (il peut attendre la
 * connexion du joueur ou une mise à jour). Sans lancement dans le délai, le suivi de la Session prévient le joueur.
 */
async function startRiotGame(target: RiotTarget): Promise<void> {
  if (!(await riotClientPath())) throw new Error('Riot Client introuvable : réinstalle-le ou lance le jeu depuis le Riot Client')
  void launchRiotGame(target, systemRiotDeps(), 170_000)
    .then((r) => {
      if (r === 'timeout') debugLog.event('warn', 'Lancement', 'Le Riot Client n’a pas lancé le jeu dans le délai', `${target.product}.${target.patchline}`)
    })
    .catch((e) => {
      debugLog.event('warn', 'Lancement', 'Riot Client', String(e))
      notice(e instanceof Error ? e.message : String(e), true)
    })
}

/** Fin d'une Session (jeu PC ou émulé) : Temps de jeu enregistré, AppJeux revient, bilan ou avertissement. */
function finishSession(game: Game, startedAt: number, endedAt: number, seen: boolean): void {
  launchTransition.dismiss()
  tracker = null
  // Partie finie son coupé : Windows le retiendrait pour ce jeu, il sera rétabli au prochain lancement.
  if (mutedGame) setSoundToRestore([...soundToRestore(), game.id])
  mutedGame = null
  // Chronomètre affiché : décalé des pauses (veille, inactivité), il donne le temps réellement joué.
  const shownStart = library.running?.startedAt ?? startedAt
  // Aucun programme du jeu vu (plantage au démarrage, UAC refusé…) : pas de Session ni de temps de jeu.
  // Partie plus courte que la durée minimale : pas comptée non plus, et pas de bilan.
  const counted = library.sessionEnded(game.id, startedAt, seen ? endedAt : startedAt)
  // Sauvegarde des parties : quelques secondes après la fermeture, le temps que le jeu finisse d'écrire.
  if (seen && library.settings.savesBackup !== false) setTimeout(() => void saves.backup(game.id, 'session').catch((err) => debugLog.event('warn', 'Sauvegardes', `Sauvegarde de fin de partie impossible`, String(err))), 8000)
  // Résultats de VALORANT : relus dès la fermeture du jeu, sans attendre la prochaine relecture.
  if (seen && game.platform === 'riot') {
    riotSyncAt = 0
    setTimeout(() => void syncRiotSessions().catch(() => undefined), 5000)
  }
  overlay.hide()
  if (!seen || library.settings.restoreAfterSession || padMode) showWindow()
  if (seen && counted) win?.webContents.send('session-ended', { gameId: game.id, sec: Math.round((endedAt - shownStart) / 1000) })
  else if (!seen) popup({ kind: 'game-not-started', gameId: game.id })
}

/** Dossier d'installation de Steam, lu une fois dans le registre (sauvegardes Steam Cloud). */
let steamPathRead: Promise<string | undefined> | null = null

/** Emplacements où les jeux rangent leurs sauvegardes sur ce PC. */
async function saveEnv(): Promise<SaveEnv> {
  const home = app.getPath('home')
  steamPathRead ??= steamInstallPath().catch(() => undefined)
  const eden = library.settings.emulation.emulators.eden
  return {
    documents: app.getPath('documents'),
    savedGames: join(home, 'Saved Games'),
    appData: app.getPath('appData'),
    localAppData: process.env['LOCALAPPDATA'] || join(home, 'AppData', 'Local'),
    localLow: join(home, 'AppData', 'LocalLow'),
    publicDocuments: join(process.env['PUBLIC'] || 'C:\\Users\\Public', 'Documents'),
    steamPath: await steamPathRead,
    // Eden installé normalement, ou portable (dossier « user » à côté de son exécutable).
    edenDirs: [join(app.getPath('appData'), 'eden'), ...(eden ? [join(dirname(eden), 'user')] : [])]
  }
}

/** Dernière relecture des journaux Riot : au plus une toutes les 5 minutes. */
let riotSyncAt = 0

/**
 * Parties des jeux Riot (VALORANT…) lancées hors d'AppJeux, depuis le Riot Client : retrouvées dans leurs journaux
 * et ajoutées à leur Temps de jeu. Les journaux tournent, d'où une relecture régulière.
 */
async function syncRiotSessions(): Promise<void> {
  const games = library.games.filter((g) => g.platform === 'riot' && g.platformId)
  if (!games.length || Date.now() - riotSyncAt < 300_000) return
  riotSyncAt = Date.now()
  const found = await readRiotSessions()
  for (const g of games) {
    const added = library.addOutsideSessions(g.id, found.get(g.platformId!.toLowerCase()) ?? [], 'riot')
    if (added) debugLog.event('info', 'Temps de jeu', `${added} partie${added > 1 ? 's' : ''} lancée${added > 1 ? 's' : ''} hors d’AppJeux ajoutée${added > 1 ? 's' : ''}`, { jeu: g.id, produit: g.platformId })
  }
  const valorant = games.find((g) => g.platformId!.toLowerCase() === 'valorant.live')
  if (valorant) library.addValorantMatches(valorant.id, await readValorantMatches())
}

/**
 * Lancement d'un jeu émulé : émulateur et fichier vérifiés, instance déjà ouverte signalée, démarrage sans shell,
 * puis Session suivie par la fenêtre de l'émulateur (le Temps de jeu commence quand le jeu y est affiché).
 */
async function startEmulated(game: Game): Promise<void> {
  let prepared
  try {
    prepared = await emulation.prepare(game)
  } catch (e) {
    if (e instanceof EmuError && e.code === 'missing-file') {
      library.refreshMissing()
      library.changed(false)
      const answer = await askUser({ tone: 'warning', title: 'Jeu introuvable', message: missingFileMessage, detail: game.emulation!.file, buttons: ['Annuler', 'Rechercher'], defaultId: 1, cancelId: 0 })
      if (answer === 1) await relocateEmulated(game)
      return
    }
    debugLog.event('warn', 'Émulation', e instanceof Error ? e.message : String(e), { jeu: game.id })
    throw e
  }
  const { adapter, command } = prepared
  // Une fenêtre de l'émulateur déjà ouverte n'est jamais fermée ni réutilisée : l'utilisateur choisit.
  const already = await emulation.runningInstances(command.executable)
  if (already.length) {
    const answer = await askUser({
      tone: 'warning',
      title: `${adapter.name} est déjà ouvert`,
      message: `${adapter.name} est déjà ouvert. Lancer le jeu dans une nouvelle fenêtre de ${adapter.name} ?`,
      detail: `Deux fenêtres de ${adapter.name} partagent les mêmes sauvegardes : si une partie est en cours dans la première, ferme-la d'abord. AppJeux ne la fermera pas.`,
      buttons: ['Annuler', 'Lancer quand même'],
      defaultId: 0,
      cancelId: 0
    })
    if (answer !== 1) return
    if (library.running) throw new Error('Un jeu est déjà en cours')
  }
  const session = new EmuSession(game.id, adapter)
  debugLog.event('info', 'Émulation', `Lancement avec ${adapter.name}`, { jeu: game.id, format: game.emulation!.format, pleinEcran: command.args.includes('-f') })
  const animated = await showLaunchTransition(game)
  try { await emulation.start(session, command) }
  catch (error) {
    if (animated) { launchTransition.dismiss(); showWindow() }
    throw error
  }
  emuSession = session
  const startedAt = Date.now()
  library.sessionStarted(game.id, startedAt, 'starting')
  // Fenêtre cachée : la manette n'est plus lue par AppJeux pendant la partie (pas de double action).
  if (library.settings.minimizeToTray || padMode) win?.hide()
  tracker = new SessionTracker(
    game,
    startedAt,
    (endedAt, seen) => {
      emuSession = null
      session.to('stopping')
      // Le jeu est arrêté mais l'émulateur reste sur sa liste de jeux : AppJeux referme celui qu'il a ouvert.
      // S'il n'a jamais affiché le jeu, il reste ouvert (son message d'erreur doit rester lisible).
      if (seen && !session.exited && session.pid && library.settings.emulation.closeAfterGame) void closeMainWindow(session.pid)
      session.to(seen ? 'completed' : 'failed')
      debugLog.event(seen ? 'info' : 'warn', 'Émulation', seen ? 'Fin de la partie' : 'Jeu jamais affiché par l’émulateur', { jeu: game.id, codeSortie: session.exitCode })
      finishSession(game, startedAt, endedAt, seen)
    },
    // Premier lancement d'un jeu : l'émulateur peut compiler ses shaders un moment avant de l'afficher.
    90_000
  )
  tracker.probe = emulation.probe(session, windowTitle, (v) => library.setEmulatedVersion(game.id, v))
  tracker.matcher = (p) => p.ProcessId === session.pid
  tracker.onSeen = (at) => {
    session.to('running')
    session.confirmedAt = at
    library.sessionStarted(game.id, at)
  }
  tracker.onAlive = (at) => library.sessionAlive(at)
  tracker.onPause = (end, resumedAt) => library.sessionPaused(end, resumedAt)
  // Pas de pause pour inactivité : Windows ne voit pas les appuis de la manette, seule entrée d'un jeu émulé.
  tracker.idleLimitSec = 0
  tracker.start()
  watchLaunchTransition(game)
  if (library.settings.overlayAutoShow) overlay.show()
}

/** Choix du nouvel emplacement du Fichier d'un jeu émulé introuvable. */
async function relocateEmulated(game: Game): Promise<void> {
  const r = await dialog.showOpenDialog(win!, {
    title: 'Nouvel emplacement du fichier du jeu',
    properties: ['openFile'],
    filters: [{ name: 'Jeux', extensions: ['nsp', 'xci'] }]
  })
  if (!r.canceled && r.filePaths[0]) await emulation.relocate(game.id, r.filePaths[0])
}

/** Scan des dossiers de jeux émulés, suivi d'un popup s'il a ajouté ou retrouvé des jeux. */
async function emuScan() {
  const report = await emulation.scan()
  if (report.added || report.relinked) popup({ kind: 'emu-scan', added: report.added, relinked: report.relinked })
  return report
}

/** Referme ce qu'AppJeux a ouvert pour la manette (rien si DS4Windows était déjà ouvert). */
async function releaseCompat(): Promise<void> {
  const lease = compatLease
  compatLease = null
  await compat.release(lease)
}

/** Ce que les appels de l'interface (ipc/) utilisent du processus principal. */
const ctx: MainContext = {
  get win() { return win },
  get library() { return library },
  get cards() { return cards },
  get downloads() { return downloads },
  get debug() { return debug },
  get discover() { return discover },
  get freeGames() { return freeGames },
  get steamLibrary() { return steamLibrary },
  get updater() { return updater },
  get overlay() { return overlay },
  get compat() { return compat },
  get emulation() { return emulation },
  get saves() { return saves },
  startInPadMode,
  fullState,
  askUser,
  answerAsk: (id, response) => {
    const pending = asks.get(id)
    if (!pending) return
    asks.delete(id)
    pending.resolve(Number.isInteger(response) ? response : pending.cancelId)
  },
  scan,
  emuScan,
  launch,
  stopGame,
  showWindow,
  setPadMode: (on) => {
    padMode = on
    if (!on) void unmuteGame()
    win?.setFullScreen(on)
    // Ouvert au démarrage de Windows : sans passer au premier plan, AppJeux n'écouterait pas la manette.
    if (on && !tracker && !win?.isFocused()) showWindow()
  },
  gamePids,
  unmuteGame,
  coverColor,
  imageLight,
  applyLoginItem,
  applyOverlayHotkey,
  quit: () => {
    quitting = true
    app.quit()
  }
}

app.on('second-instance', showWindow)

app.whenReady().then(() => {
  // Images en cache servies depuis le dossier de données, sans exposer le reste du disque.
  protocol.handle('appjeux', async (req) => {
    const url = new URL(req.url)
    // Jaquette réduite à sa taille d'affichage (voir shared/thumbs.ts).
    if (url.host === 'vignette') return serveThumb(req.url)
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

  void pruneThumbs()
  library = new Library()
  if (takeInstallerChoices(join(app.getPath('userData'), 'installation.json'))?.padStartup) {
    library.updateSettings({ padStartup: true })
    applyLoginItem(library.settings)
  }
  cards = new CardsService(library)
  saves = new SaveService({
    library,
    env: saveEnv,
    defaultFolder: join(app.getPath('userData'), 'sauvegardes-parties'),
    reg: windowsRegistry,
    log: (level, message, detail) => debugLog.event(level, 'Sauvegardes', message, detail)
  })
  debugLog.protect(library.settings.igdbClientSecret, library.settings.steamGridDbKey, library.settings.igdbClientId, library.settings.steamApiKey)
  steamLibrary = new SteamLibrary(() => library.settings, broadcast)
  // Jeux Steam possédés : affichés depuis le fichier, puis relus en arrière-plan s'ils datent.
  void steamLibrary.load().then(() => steamLibrary.refresh()).catch(() => undefined)
  stopChromiumDebug = captureChromiumNetwork(session.defaultSession)
  installYoutubeIdentity(session.defaultSession, id => id === win?.webContents.id)
  library.onChange(broadcast)
  discover = new Discover(() => library.settings)
  discover.onChange((s) => win?.webContents.send('discover', s))
  freeGames = new FreeGames(join(app.getPath('userData'), 'jeux-gratuits.json'), (s) => win?.webContents.send('free-games', s))
  const virusTotal = new VirusTotal(virusTotalKey)
  downloads = new Downloads(session.defaultSession, {
    gofile: new GoFileBrowser(session.defaultSession),
    folder: sourceId => downloadFolderFor(library.settings, sourceId),
    ask: (o) => askUser(o),
    onSecurityCheck: (task, upload, changed) => virusTotal.check(task, upload, changed),
    onFinished: downloadPopup,
    stopSecurity: () => virusTotal.stop(),
    onComplete: (task, tasks, sources, allowUnverified, changed) => importCompletedDownload(task, tasks, sources, library, {
      allowUnverified, changed,
      importSwitch: async (content, task) => {
        const entry = nxEntries.find(e => task.sourceId.startsWith(`nx:${e.id}:`))
        const paths = /\.(nsp|xci)$/i.test(task.path) ? [task.path] : (await findGameFiles(content, ['nsp', 'xci'], true)).files
        let gameId: string | undefined
        for (const path of paths) {
          const info = await emulation.inspect(path, 'switch')
          if (info.content === 'update' || info.content === 'dlc') continue
          gameId ??= await emulation.addManual(path, 'switch', entry?.title ?? task.title)
        }
        return { gameId, message: gameId ? 'Jeu Nintendo Switch ajouté à la bibliothèque.' : 'Aucun jeu de base trouvé. Les mises à jour et DLC doivent être installés dans Eden (Fichier > Installer des fichiers).' }
      },
      verify: async file => {
        if (!(library.settings.virusTotalAutoCheck && virusTotalConfigured()) && !file.virusTotal) return true
        await virusTotal.check(file, false, changed)
        return file.virusTotal?.status === 'no-detections'
      }
    })
  })
  emulation = new EmulationManager({ library, log: (level, message, detail) => debugLog.event(level, 'Émulation', message, detail) })
  compat = new ControllerCompat({
    ...systemDeps(join(app.getPath('userData'), 'manette-session.json'), (level, message, detail) => debugLog.event(level, 'Manette', message, detail)),
    chosenPath: () => library.settings.ds4windowsPath
  })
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
  launchTransition = new LaunchTransition(() => {
    showWindow()
    notice('Le jeu met du temps à démarrer. Son lancement continue ; vérifie ses éventuelles fenêtres.')
  }, async () => {
    const pids = await gamePids()
    if (pids.length) await focusProcesses(pids)
  })
  debug = new DebugService(() => ({ library: { ...library.snapshot(), steam: steamLibrary.state }, discover: discover.state().items, downloads: downloads.list() }), { data: app.getPath('userData'), images: imagesRoot(), version: app.getVersion() })
  registerIpc(ctx, trustedPage)
  createWindow()
  // Bouton Xbox : ramène AppJeux devant le jeu et ouvre le menu rapide.
  startPadHelper()
  setFastProcessList(helperProcesses)
  onGuideButton(() => {
    showWindow()
    win?.webContents.send('pad-guide')
  })
  createTray()
  updater = new Updater(
    () => library.settings.updatesFolder,
    () => {
      broadcast()
      const version = updater.status.available?.version
      if (version && version !== announcedVersion) {
        announcedVersion = version
        popup({ kind: 'update', version })
      }
    },
    { repo: GITHUB_REPO, fetch: (url, init) => debugFetch(url, init, 'Mises à jour') }
  )
  updater.start()
  // Retour sur AppJeux : la fiche de version est relue (au plus une fois par minute).
  // Parties Riot jouées hors d'AppJeux : au démarrage, au retour sur AppJeux et toutes les 10 minutes (il reste
  // souvent caché pendant qu'on joue).
  const riotSync = () => void syncRiotSessions().catch((err) => debugLog.event('warn', 'Temps de jeu', 'Journaux Riot illisibles', String(err)))
  app.on('browser-window-focus', () => {
    updater.checkSoon()
    riotSync()
    void freeGames.refresh()
  })
  setTimeout(riotSync, 5_000)
  // Jeux offerts par les boutiques : relevés ensuite toutes les 15 min.
  setTimeout(() => freeGames.start(), 8_000)
  setInterval(riotSync, 600_000)
  if (library.settings.scanOnStart && library.settings.libraryFolders.length) void scan()
  // Émulateurs : détectés s'ils ne sont pas encore configurés (ou déplacés), puis Scan des dossiers de jeux émulés.
  void emulation
    .detectMissing()
    .then(() => (library.settings.emulation.scanOnStart && library.settings.emulation.folders.length ? emuScan() : undefined))
    .catch((err) => debugLog.event('warn', 'Émulation', 'Détection ou Scan au démarrage impossible', String(err)))
  // Sauvegarde des parties : 2 min après le démarrage (jeux joués hors d'AppJeux), puis toutes les 6 h.
  const backupAll = () => {
    if (library.settings.savesBackup === false) return
    void saves.backupAll('auto').catch((err) => debugLog.event('warn', 'Sauvegardes', 'Passage automatique impossible', String(err)))
  }
  setTimeout(backupAll, 120_000)
  setInterval(backupAll, 6 * 3600_000)
  // Durées pour finir manquantes, en arrière-plan.
  setTimeout(() => void library.fillTimeToBeat().catch(() => undefined), 20_000)
  // Modes de jeu et thèmes des Fiches qui ne les ont pas (filtres de la Bibliothèque).
  setTimeout(() => void library.fillCategories().catch(() => undefined), 40_000)
  // Présentations en anglais : remplacées par celles de Wikipédia en français, une fois.
  setTimeout(() => void library.fillFrench().catch(() => undefined), 70_000)
  // Jaquettes absentes ou horizontales : remplacées par une jaquette verticale de SteamGridDB, une fois par jaquette.
  setTimeout(() => void library.fillPortraitCovers().catch(() => undefined), 50_000)
  // Images remplacées laissées par les anciennes versions, une fois le démarrage passé.
  setTimeout(() => void library.pruneAllImages().catch(() => undefined), 60_000)
  // Images de cartes d'avant le format commun : retraitées une fois, en arrière-plan.
  setTimeout(() => void cards.normalizeCached().then(() => cards.pruneImages()).catch(() => undefined), 45_000)
  // Une seule fois : réduction des visuels enregistrés avant la réduction automatique (rien ensuite).
  setTimeout(() => void library.shrinkAllImages().catch((err) => console.error('Réduction des images', err)), 90_000)
  // Prix de Découvrir et alertes de la liste de souhaits : au démarrage puis toutes les 6 h, si plus vieux d'un jour.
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
  launchTransition?.destroy()
  overlay?.destroy()
  downloads?.stop()
  stopExtractions()
  tracker?.stop()
  // Jeu émulé pas encore affiché : rien n'a été joué, rien n'est compté.
  const r = library?.running
  if (r) library.sessionEnded(r.gameId, r.startedAt, r.phase === 'starting' ? r.startedAt : Date.now())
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
