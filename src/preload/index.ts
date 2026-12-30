import { contextBridge, ipcRenderer, webFrame } from 'electron'
import type { FreeGamesState } from '@shared/freeGames'
import type { Api, AppState, AskRequest, DiscoverState, PopupEvent } from '@shared/types'

const call =
  <K extends keyof Api>(name: K) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(name, ...args)

const api: Api = {
  debugState: call('debugState'),
  debugImages: call('debugImages'),
  debugQuery: call('debugQuery'),
  debugCapture: call('debugCapture'),
  debugClear: call('debugClear'),
  debugExport: call('debugExport'),
  debugOpen: call('debugOpen'),
  chooseDownloadFolder: call('chooseDownloadFolder'),
  downloadsFolder: call('downloadsFolder'),
  downloadSources: call('downloadSources'),
  downloadList: call('downloadList'),
  downloadStart: call('downloadStart'),
  downloadAction: call('downloadAction'),
  downloadClearHistory: call('downloadClearHistory'),
  virusTotalConfigured: call('virusTotalConfigured'),
  virusTotalSetKey: call('virusTotalSetKey'),
  emulators: call('emulators'),
  emulatorDetect: call('emulatorDetect'),
  emulatorPick: call('emulatorPick'),
  emulatorTest: call('emulatorTest'),
  emuOptions: call('emuOptions'),
  emuAddFolder: call('emuAddFolder'),
  emuRemoveFolder: call('emuRemoveFolder'),
  emuScan: call('emuScan'),
  emuPickGame: call('emuPickGame'),
  emuAddGame: call('emuAddGame'),
  getState: call('getState'),
  onState: (cb) => {
    const listener = (_e: unknown, s: AppState) => cb(s)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  updateSettings: call('updateSettings'),
  addLibraryFolder: call('addLibraryFolder'),
  removeLibraryFolder: call('removeLibraryFolder'),
  scan: call('scan'),
  acceptCandidate: call('acceptCandidate'),
  ignoreCandidate: call('ignoreCandidate'),
  unignore: call('unignore'),
  search: call('search'),
  addGameManually: call('addGameManually'),
  updateGame: call('updateGame'),
  rematch: call('rematch'),
  removeGame: call('removeGame'),
  removeGames: call('removeGames'),
  restoreRemoved: call('restoreRemoved'),
  batchGames: call('batchGames'),
  reinstallGame: call('reinstallGame'),
  exportLibrary: call('exportLibrary'),
  importLibrary: call('importLibrary'),
  relocateGame: call('relocateGame'),
  recomputeSize: call('recomputeSize'),
  launch: call('launch'),
  openFolder: call('openFolder'),
  pickFile: call('pickFile'),
  setCustomImage: call('setCustomImage'),
  sgdbAssets: call('sgdbAssets'),
  setRemoteImage: call('setRemoteImage'),
  savePoster: call('savePoster'),
  hardware: call('hardware'),
  openExternal: call('openExternal'),
  testKeys: call('testKeys'),
  discoverState: call('discoverState'),
  onDiscover: (cb) => {
    const listener = (_e: unknown, s: DiscoverState) => cb(s)
    ipcRenderer.on('discover', listener)
    return () => ipcRenderer.removeListener('discover', listener)
  },
  freeGames: call('freeGames'),
  freeGamesRefresh: call('freeGamesRefresh'),
  freeGameDetails: call('freeGameDetails'),
  freeGamesSeen: call('freeGamesSeen'),
  onFreeGames: (cb) => {
    const listener = (_e: unknown, s: FreeGamesState) => cb(s)
    ipcRenderer.on('free-games', listener)
    return () => ipcRenderer.removeListener('free-games', listener)
  },
  discoverDetails: call('discoverDetails'),
  discoverOther: call('discoverOther'),
  discoverMetacritic: call('discoverMetacritic'),
  catalogueInfo: call('catalogueInfo'),
  openSteam: call('openSteam'),
  refreshSteamLibrary: call('refreshSteamLibrary'),
  importPlatforms: call('importPlatforms'),
  gameTrailers: call('gameTrailers'),
  gameAchievements: call('gameAchievements'),
  gameDescription: call('gameDescription'),
  setCoverTheme: call('setCoverTheme'),
  setFullScreen: call('setFullScreen'),
  xinputRumble: call('xinputRumble'),
  startupPadMode: call('startupPadMode'),
  focusApp: call('focusApp'),
  backToGame: call('backToGame'),
  stopGame: call('stopGame'),
  padBattery: call('padBattery'),
  volume: call('volume'),
  coverColor: call('coverColor'),
  imageLight: call('imageLight'),
  power: call('power'),
  gameTimeToBeat: call('gameTimeToBeat'),
  gameSaves: call('gameSaves'),
  gameSavesBackup: call('gameSavesBackup'),
  gameSavesRestore: call('gameSavesRestore'),
  gameSavesAddFolder: call('gameSavesAddFolder'),
  gameSavesOpen: call('gameSavesOpen'),
  savesSummary: call('savesSummary'),
  savesBackupAll: call('savesBackupAll'),
  savesChooseFolder: call('savesChooseFolder'),
  savesOpenFolder: call('savesOpenFolder'),
  gameController: call('gameController'),
  controllerStatus: call('controllerStatus'),
  controllerChooseDs4windows: call('controllerChooseDs4windows'),
  audioOutputs: call('audioOutputs'),
  setAudioOutput: call('setAudioOutput'),
  controllerPlan: call('controllerPlan'),
  setZoom: (factor) => {
    // Bornes de sécurité : l'interface reste utilisable même avec une valeur aberrante.
    if (Number.isFinite(factor)) webFrame.setZoomFactor(Math.min(4, Math.max(0.5, factor)))
  },
  getZoom: () => webFrame.getZoomFactor(),
  onNotice: (cb) => {
    const listener = (_e: unknown, n: { text: string; error?: boolean }) => cb(n)
    ipcRenderer.on('notice', listener)
    return () => ipcRenderer.removeListener('notice', listener)
  },
  onAsk: (cb) => {
    const listener = (_e: unknown, r: AskRequest) => cb(r)
    ipcRenderer.on('ask', listener)
    return () => ipcRenderer.removeListener('ask', listener)
  },
  answerAsk: call('answerAsk'),
  uninstallGame: call('uninstallGame'),
  onPadGuide: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('pad-guide', listener)
    return () => ipcRenderer.removeListener('pad-guide', listener)
  },
  onSessionEnded: (cb) => {
    const listener = (_e: unknown, x: { gameId: string; sec: number }) => cb(x)
    ipcRenderer.on('session-ended', listener)
    return () => ipcRenderer.removeListener('session-ended', listener)
  },
  onPopup: (cb) => {
    const listener = (_e: unknown, x: PopupEvent) => cb(x)
    ipcRenderer.on('popup', listener)
    return () => ipcRenderer.removeListener('popup', listener)
  },
  onVisibility: (cb) => {
    const listener = (_e: unknown, visible: boolean) => cb(visible)
    ipcRenderer.on('visibility', listener)
    return () => ipcRenderer.removeListener('visibility', listener)
  },
  createCollection: call('createCollection'),
  renameCollection: call('renameCollection'),
  deleteCollection: call('deleteCollection'),
  setCollectionRules: call('setCollectionRules'),
  checkUpdates: call('checkUpdates'),
  installUpdate: call('installUpdate'),
  updatesFolder: call('updatesFolder'),
  overlayToggle: call('overlayToggle'),
  fpsStatus: call('fpsStatus'),
  fpsInstall: call('fpsInstall'),
  fpsAllow: call('fpsAllow'),
  cardsAlbum: call('cardsAlbum'),
  cardsGame: call('cardsGame'),
  cardsOpen: call('cardsOpen'),
  cardsClaimDaily: call('cardsClaimDaily'),
  cardsRecycle: call('cardsRecycle'),
  cardsCraft: call('cardsCraft'),
  cardsDebug: call('cardsDebug'),
  cardsTestOpen: call('cardsTestOpen'),
  cardsWikiPreview: call('cardsWikiPreview'),
  cardsSetWiki: call('cardsSetWiki')
} as Api

contextBridge.exposeInMainWorld('api', api)
