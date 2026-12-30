// Vocabulaire : voir GLOSSARY.md (Jeu, Dossier de bibliothèque, Jeu candidat, Fiche…)
import type { FreeGamesState } from './freeGames'
import type { DebugExport, DebugImage, DebugQuery, DebugState } from './debug'
import type { CardsAlbum, CardsDebugAction, CardsSummary, DrawnCard, GameCards, Pack, TestPackOptions, WikiPreview } from './cards'

export interface RequirementRow {
  label: string
  value: string
}

export interface Requirements {
  minimum: RequirementRow[]
  recommended: RequirementRow[]
}

/** Manette : prise en charge complète, partielle, ou clavier et souris seulement. */
export type ControllerSupport = 'full' | 'partial' | 'none'

/* ---------- Compatibilité manette (DualSense) ---------- */

/**
 * Mode de compatibilité d'un jeu : automatique, DualSense native, traduction XInput par DS4Windows,
 * ou Steam Input (jeux lancés par Steam).
 */
export type ControllerMode = 'auto' | 'native' | 'xinput' | 'steam'
export const CONTROLLER_MODES: ControllerMode[] = ['auto', 'native', 'xinput', 'steam']
export const CONTROLLER_MODE_LABELS: Record<ControllerMode, string> = {
  auto: 'Automatique',
  native: 'DualSense native',
  xinput: 'Manette Xbox (DS4Windows)',
  steam: 'Steam Input'
}

/** Une DualSense physique branchée. */
export interface ControllerDevice {
  model: 'DualSense' | 'DualSense Edge'
  connection: 'usb' | 'bluetooth' | 'unknown'
  instanceId: string
}

/** Outils de compatibilité installés et leur état, lus sans rien modifier. */
export interface CompatTools {
  ds4windows: {
    /** DS4Windows.exe vérifié (nom de produit « DS4Windows » ou « DS4Windows Nexus »), ou null s'il est introuvable. */
    path: string | null
    version: string | null
    /** DS4Windows Nexus : sa manette virtuelle passe par VIIPER et USB/IP, plus par ViGEmBus. */
    nexus: boolean
    running: boolean
    /** Ouvert par AppJeux pour la partie en cours. */
    managed: boolean
    /** La version installée accepte `-command Start|Stop|Shutdown`. */
    commands: boolean
  }
  /** Pilote ViGEmBus actif : nécessaire au DS4Windows classique pour créer une manette Xbox virtuelle. */
  vigem: boolean
  /** Contrôleur USB/IP présent (installé par DS4Windows Nexus pour VIIPER) : nécessaire à sa manette virtuelle. */
  usbip: boolean
  hidhide: {
    installed: boolean
    running: boolean
    /** Masquage actif (lu avec HidHideCLI --cloak-state). */
    cloaking?: boolean
    /** La DualSense actuellement branchée est dans la liste des périphériques masqués. */
    dualSenseHidden?: boolean
    /** DS4Windows est autorisé à voir les périphériques masqués. */
    ds4windowsAllowed?: boolean
  }
  /** Manettes Xbox virtuelles présentes (créées par DS4Windows ou un autre émulateur). */
  virtualXbox: number
  /** Autres logiciels de remapping ouverts (DSX, reWASD, x360ce…). */
  remappers: string[]
  steamRunning: boolean
}

export interface CompatStatus {
  at: number
  devices: ControllerDevice[]
  tools: CompatTools
  error?: string
}

/** Ce que fera le lancement d'un jeu pour la manette. */
export interface CompatPlan {
  requested: ControllerMode
  /** Mode retenu après vérification (repli vers le mode natif si le mode demandé est impossible). */
  mode: Exclude<ControllerMode, 'auto'>
  /** Préparation avant le jeu : rien, ouvrir DS4Windows, ou utiliser celui déjà ouvert. */
  action: 'none' | 'start-ds4windows' | 'reuse-ds4windows'
  state: 'ready' | 'unavailable' | 'conflict'
  /** AUTO n'a pas d'information fiable pour ce jeu : à confirmer par un choix manuel. */
  ambiguous: boolean
  reasons: string[]
  warnings: string[]
}

/** Timbres des sons de navigation du mode manette. */
export type PadSoundTheme = 'doux' | 'clic' | 'retro' | 'cristal' | 'bulle' | 'ps5'

/** Présentation du mode manette : celle d'AppJeux, ou celle de l'écran d'accueil de la PS5. */
export type PadTheme = 'classique' | 'ps5'

/** Informations descriptives d'un Jeu, issues des sources en ligne ou saisies à la main. */
export interface Fiche {
  source: 'steam' | 'igdb' | 'manual'
  title: string
  steamAppId?: number
  igdbId?: number
  summary: string
  /** Présentation longue (texte brut), si la source en fournit une. */
  description?: string
  /** Présentation longue mise en forme (HTML nettoyé), pour les jeux Steam. */
  descriptionHtml?: string
  /**
   * Présentation qui ne vient pas de la source de la Fiche, parce que celle-ci ne l'avait qu'en anglais :
   * introduction de l'article de Wikipédia en français, ou texte écrit à la main. Elle n'est plus relue sur Steam.
   */
  descriptionSource?: 'wikipedia' | 'manual'
  /** Article de Wikipédia d'où vient la présentation (crédit et lien). */
  descriptionUrl?: string
  /** Présentation en français déjà cherchée sur Wikipédia (trouvée ou non) : pas de nouvelle recherche. */
  frenchCheckedAt?: number
  genres: string[]
  /** Modes de jeu (Solo, Coopération, Écran partagé…), d'après les catégories Steam ou IGDB. */
  modes?: string[]
  /** Thèmes (Horreur, Survie, Monde ouvert…), d'après IGDB. */
  themes?: string[]
  /** Modes et thèmes déjà recherchés pour cette Fiche. */
  categoriesAt?: number
  developers: string[]
  publishers: string[]
  releaseDate?: string
  /** URL d'image : `appjeux://img/...` une fois en cache, sinon https. */
  cover?: string
  /** Jaquette d'origine, gardée pendant qu'une teinte est appliquée. */
  coverOriginal?: string
  /** Jaquette déjà vérifiée (verticale, ou remplacée par une jaquette verticale de SteamGridDB) ; '' : jeu sans jaquette déjà cherché. */
  portraitCheckedFor?: string
  hero?: string
  logo?: string
  screenshots: string[]
  requirements?: Requirements
  /** Prise en charge des manettes annoncée par Steam (absente : inconnue, pas encore vérifiée). */
  controller?: ControllerSupport
  /** Steam annonce la prise en charge directe de la DualSense (catégories 57/58). */
  dualsense?: boolean
  /** Visuels animés choisis sur SteamGridDB (la bannière animée remplace alors la bande-annonce). */
  animated?: Partial<Record<VisualKind, boolean>>
  /** Aperçu fixe (première image, allégée) de chaque visuel animé, affiché quand il n'a pas à bouger. */
  posters?: Partial<Record<VisualKind, string>>
}

/** Une correspondance possible entre un nom de dossier et une Fiche. */
export interface MatchResult {
  source: 'steam' | 'igdb'
  id: number
  title: string
  year?: number
  coverUrl?: string
  steamAppId?: number
}

/** Une bande-annonce : flux Steam (HLS) ou vidéo YouTube (IGDB). */
export interface Trailer {
  name: string
  thumb: string
  hls?: string
  youtube?: string
  highlight?: boolean
}

export type VisualKind = 'cover' | 'hero' | 'logo'

/** Un visuel proposé par la communauté SteamGridDB. */
export interface SgdbImage {
  id: number
  url: string
  thumb: string
  style?: string
  width?: number
  height?: number
  author?: string
  /** Visuel animé (WebP, GIF ou PNG animé) ; sa vignette est alors une courte vidéo. */
  animated?: boolean
}

export interface SecondaryAction {
  id: string
  label: string
  exe: string
  args: string
}

export interface Session {
  start: number
  end: number
  /** Partie lancée hors d'AppJeux, retrouvée dans les journaux du jeu (Riot Client, VALORANT). */
  source?: 'riot'
}

export type Platform = 'steam' | 'epic' | 'gog' | 'ubisoft' | 'ea' | 'battlenet' | 'riot' | 'xbox'

export const PLATFORM_NAMES: Record<Platform, string> = {
  steam: 'Steam',
  epic: 'Epic Games',
  gog: 'GOG',
  ubisoft: 'Ubisoft Connect',
  ea: 'EA app',
  battlenet: 'Battle.net',
  riot: 'Riot Games',
  xbox: 'Xbox'
}

/* ---------- Émulation ---------- */

/** Système émulé (console). D'autres viendront : GameCube, PS2, Wii U… */
export type EmuSystem = 'switch'
export const SYSTEM_NAMES: Record<EmuSystem, string> = { switch: 'Nintendo Switch' }

/** Émulateurs pris en charge. */
export type EmulatorId = 'eden'
export const EMULATOR_NAMES: Record<EmulatorId, string> = { eden: 'Eden' }

/** Contenu d'un fichier de jeu : jeu de base, mise à jour ou contenu additionnel. */
export type RomContent = 'base' | 'update' | 'dlc' | 'unknown'

/** Jeu émulé : son Fichier de jeu (NSP, XCI…) lancé par un Émulateur. */
export interface EmulatedGame {
  system: EmuSystem
  emulatorId: EmulatorId
  /** Chemin absolu du Fichier de jeu ; jamais copié, déplacé ni modifié par AppJeux. */
  file: string
  format: 'nsp' | 'xci'
  /** Identifiant de titre Nintendo (16 chiffres hexadécimaux, ex. 0100000000010000), s'il a pu être lu. */
  titleId?: string
  /** Version du jeu (lue dans le fichier, son nom ou la fenêtre de l'émulateur). */
  version?: string
  /** Taille du fichier à l'import : sert à le reconnaître après un déplacement. */
  fileSize?: number
}

/** Un Dossier de jeux émulés, scanné à la recherche de Fichiers de jeu. */
export interface EmuFolder {
  path: string
  system: EmuSystem
  lastScanAt?: number
}

/** Bilan d'un Scan des dossiers de jeux émulés. */
export interface EmuScanReport {
  at: number
  /** Fichiers de jeu examinés (extensions reconnues). */
  files: number
  added: number
  /** Déjà dans la Bibliothèque. */
  known: number
  /** Jeux introuvables retrouvés à un nouvel emplacement. */
  relinked: number
  /** Mises à jour et contenus additionnels : à installer dans l'émulateur, pas des jeux à part. */
  extras: { file: string; content: RomContent }[]
  /** Fichiers refusés (corrompus, illisibles, doublons) et dossiers inaccessibles. */
  problems: { path: string; message: string }[]
}

export interface EmulationSettings {
  /** Chemin choisi ou détecté pour chaque émulateur. */
  emulators: Partial<Record<EmulatorId, string>>
  folders: EmuFolder[]
  /** Sous-dossiers parcourus aussi lors du Scan. */
  recursive: boolean
  scanOnStart: boolean
  /** Le jeu démarre directement en plein écran. */
  fullscreen: boolean
  /** L'émulateur ouvert par AppJeux est refermé (normalement, jamais de force) quand le jeu s'arrête. */
  closeAfterGame: boolean
  lastScan?: EmuScanReport
}

/** État d'un émulateur pour l'écran Paramètres › Émulation. */
export interface EmulatorStatus {
  id: EmulatorId
  name: string
  systems: EmuSystem[]
  path: string | null
  state: 'ok' | 'missing' | 'invalid' | 'not-configured'
  message?: string
}

/** Fichier de jeu choisi pour un ajout manuel, lu par le processus principal. */
export interface EmuFileInfo {
  file: string
  system: EmuSystem
  emulatorId: EmulatorId
  format: 'nsp' | 'xci'
  name: string
  titleId?: string
  version?: string
  content: RomContent
  sizeBytes: number
  /** Jeu de la Bibliothèque qui correspond déjà à ce fichier. */
  duplicateOf?: string
}

export interface Game {
  id: string
  /** Absent : jeu installé hors plateforme. */
  platform?: Platform
  /** Jeu émulé (Nintendo Switch…) ; absent : jeu PC. */
  emulation?: EmulatedGame
  platformId?: string
  /** Lancement via la Plateforme (steam://, com.epicgames.launcher://, uplay://). */
  launchUri?: string
  /** Nom affiché ; remplace le titre de la Fiche s'il est défini. */
  customName?: string
  folder: string
  exe: string
  args: string
  cwd: string
  runAsAdmin: boolean
  /** Secours : nom de processus à surveiller si la détection automatique échoue. */
  watchProcess: string
  actions: SecondaryAction[]
  favorite: boolean
  collectionIds?: string[]
  addedAt: number
  playtimeSec: number
  lastPlayedAt?: number
  lastSessionSec?: number
  sessions: Session[]
  sizeBytes?: number
  fiche?: Fiche
  /** Notes personnelles (progression, codes, mods…). */
  notes?: string
  /** Marqué comme terminé : sort de la rangée « À finir ». Suit le statut (terminé ou 100 %). */
  finished?: boolean
  /** Statut choisi par l'utilisateur ; absent : déduit du temps de jeu (voir statusOf). */
  status?: GameStatus
  /** Note personnelle, de 1 à 5. */
  rating?: number
  /** Date à laquelle le jeu a été marqué terminé (ms). */
  finishedAt?: number
  /** « J'y joue encore » répondu à la question de l'Accueil (ms) : elle ne revient pas avant un mois. */
  statusAskedAt?: number
  /** Parties de VALORANT relevées dans ses journaux, de la plus ancienne à la plus récente. */
  valorantMatches?: ValorantMatch[]
  /** Dernier calcul du Poids (ms) : recalculé au plus une fois par jour après une Session. */
  sizeAt?: number
  /** Temps de jeu relevé par Steam (calculé à l'envoi, jamais enregistré). */
  steamPlaytimeSec?: number
  /** Temps compté par AppJeux seul, quand celui de Steam est plus grand et sert de total (calculé à l'envoi). */
  appPlaytimeSec?: number
  /** Durée pour finir, en secondes, selon IGDB (absente si inconnue). */
  timeToBeat?: TimeToBeat
  /** Dernière recherche de la durée pour finir (ms). */
  ttbCheckedAt?: number
  /** Calculé au chargement : le Dossier d'installation n'existe plus. */
  missing?: boolean
  /** Compatibilité manette choisie pour ce jeu (absente : automatique). */
  controllerMode?: ControllerMode
  /** Dossiers de sauvegarde ajoutés à la main (Sauvegarde des parties). */
  saveFolders?: string[]
  /** Emplacements trouvés tout seuls que l'utilisateur a retirés de la Sauvegarde des parties. */
  saveIgnored?: string[]
  /** Suivi des succès choisi sur la fiche ; absent : automatique pour un jeu Steam, coupé sinon. */
  achievementsTracked?: boolean
}

/** Un succès d'un jeu ; `icon` : en couleur (débloqué), `iconLocked` : grisé. */
export interface Achievement {
  /** Nom interne (apiname Steam). */
  id: string
  name: string
  description?: string
  icon?: string
  iconLocked?: string
  unlocked: boolean
  unlockedAt?: number
}

/** Profil Steam (jeu Steam) ou sauvegarde d'un émulateur Steam (jeu installé hors Steam). */
export type AchievementSource = 'steam' | 'emulator'

export interface GameAchievements {
  list: Achievement[]
  /** 0 : liste du jeu injoignable, seuls les débloqués sont connus. */
  total: number
  unlocked: number
  at: number
}

/** `source` null : le jeu ne peut pas suivre ses succès. Sans suivi activé, pas de `data`. */
export interface AchievementsResult {
  source: AchievementSource | null
  data?: GameAchievements
  error?: string
}

/** Une partie de VALORANT terminée ; cartes, agents et modes sous leur nom interne (voir shared/valorant.ts). */
export interface ValorantMatch {
  id: string
  start: number
  end: number
  map: string
  mode: string
  agent?: string
  /** Absent : équipe du joueur ou gagnant inconnus (combat à mort chacun pour soi…). */
  won?: boolean
  /** Manches jouées, si le journal les a toutes. */
  rounds?: number
}

export type GameStatus = 'todo' | 'playing' | 'paused' | 'finished' | 'completed' | 'dropped'

export const STATUS_NAMES: Record<GameStatus, string> = {
  todo: 'À jouer',
  playing: 'En cours',
  paused: 'En pause',
  finished: 'Terminé',
  completed: '100 %',
  dropped: 'Abandonné'
}

/** Statut d'un jeu : celui choisi, sinon « Terminé » s'il est marqué fini, « En cours » s'il a été lancé, « À jouer » sinon. */
/** Suivi des succès actif : choix de la fiche, sinon automatique pour les jeux Steam. */
export const achievementsOn = (g: Pick<Game, 'achievementsTracked'>, source: AchievementSource | null) => !!source && (g.achievementsTracked ?? source === 'steam')

export function statusOf(g: Pick<Game, 'status' | 'finished' | 'playtimeSec'>): GameStatus {
  return g.status ?? (g.finished ? 'finished' : g.playtimeSec > 0 ? 'playing' : 'todo')
}

/** Temps moyens pour finir un jeu (IGDB) : en ligne droite, normalement, à 100 %. */
/** Comment un emplacement de sauvegarde a été trouvé. */
export type SaveRootHow = 'unreal' | 'unity' | 'crack' | 'steam' | 'name' | 'install' | 'switch' | 'manual'
export const SAVE_HOW_TEXT: Record<SaveRootHow, string> = {
  unreal: 'Unreal Engine',
  unity: 'Unity',
  crack: 'Émulateur Steam',
  steam: 'Steam',
  name: 'Dossier du jeu',
  install: "Dossier d'installation",
  switch: 'Eden',
  manual: 'Ajouté à la main'
}
/** Un emplacement de sauvegarde d'un jeu : dossier, ou clé du registre (HKCU\…) pour les jeux Unity qui y rangent leurs données. */
export interface SaveRoot {
  path: string
  kind: 'folder' | 'registry'
  how: SaveRootHow
}
export interface SaveRootInfo extends SaveRoot {
  files: number
  bytes: number
  /** Plus de 1 Go ou de 20 000 fichiers : pas sauvegardé (sans doute pas que des sauvegardes). */
  tooBig?: boolean
}
/** Pourquoi une version a été faite : fin de partie, passage automatique, bouton, ou juste avant une restauration. */
export type SaveReason = 'session' | 'auto' | 'manual' | 'before-restore'
export const SAVE_REASON_TEXT: Record<SaveReason, string> = { session: 'Fin de partie', auto: 'Automatique', manual: 'À la demande', 'before-restore': 'Avant restauration' }
/** Une copie des sauvegardes d'un jeu, à un moment donné. */
export interface SaveVersion {
  /** Nom du dossier de la version (date et heure). */
  id: string
  at: number
  reason: SaveReason
  files: number
  bytes: number
}
export interface GameSavesInfo {
  roots: SaveRootInfo[]
  /** Emplacements trouvés tout seuls mais retirés par l'utilisateur. */
  ignored: SaveRoot[]
  versions: SaveVersion[]
}
export interface SaveBackupResult {
  /** saved : nouvelle version ; unchanged : rien n'a changé depuis la dernière ; none : aucune sauvegarde trouvée ; running : jeu en cours. */
  status: 'saved' | 'unchanged' | 'none' | 'running'
  version?: SaveVersion
}
export interface SavesSummary {
  folder: string
  games: number
  versions: number
  bytes: number
  lastAt?: number
}

export interface TimeToBeat {
  hastily?: number
  normally?: number
  completely?: number
}

export interface ExeCandidate {
  path: string
  score: number
}

export interface Candidate {
  id: string
  folder: string
  folderName: string
  cleanedName: string
  exes: string[]
  sizeBytes?: number
  match?: MatchResult
  alternatives: MatchResult[]
  confidence: number
}

export interface LibraryFolder {
  path: string
  lastScanAt?: number
}

export interface Settings {
  libraryFolders: LibraryFolder[]
  ignored: string[]
  igdbClientId: string
  igdbClientSecret: string
  steamGridDbKey: string
  /** Clé Steam Web API : liste de tous les jeux Steam possédés, installés ou non. */
  steamApiKey: string
  /** Compte Steam (SteamID64) dont la bibliothèque est affichée ; vide = dernier compte connecté sur ce PC. */
  steamId: string
  accent: string
  coverSize: 'small' | 'medium' | 'large'
  minimizeToTray: boolean
  /** Écran plein écran pendant le démarrage du jeu, quittable sans arrêter le lancement. */
  launchTransition: boolean
  restoreAfterSession: boolean
  autoStart: boolean
  scanOnStart: boolean
  onboarded: boolean
  /** Dossier de publication des mises à jour ; vide = dossier par défaut. */
  updatesFolder: string
  /** Dossier mémorisé pour les téléchargements ; un sous-dossier est créé par jeu. */
  downloadFolder: string
  /** Consultation VirusTotal avant extraction, lorsqu'une clé est configurée. */
  virusTotalAutoCheck: boolean
  libraryView: 'grid' | 'list' | 'banners'
  sidebarCollapsed: boolean
  /** Taille de l'interface en mode bureau : 0 = automatique (grossit sur les très grands écrans), sinon un facteur (1 = 100 %). */
  uiScale: number
  /** Taille de l'interface en mode manette : 0 = automatique (écran ramené à 1080 de haut, comme une TV), sinon un facteur (1 = résolution réelle). */
  padUiScale: number
  /** Bande-annonce muette en fond de la bannière des pages de jeu. */
  heroVideo: boolean
  /** Ambiance aux couleurs du jeu : la couleur de la jaquette en voile derrière l'Accueil et les fiches. */
  ambiance: 'off' | 'light' | 'strong'
  /** Mode lampe torche : la fiche d'un jeu d'horreur est dans le noir et la souris l'éclaire. */
  horrorTorch: boolean
  /** Teinte appliquée aux jaquettes (couleur hexadécimale), ou null pour les jaquettes d'origine. */
  coverTheme: string | null
  /** Visuels enregistrés avant la réduction automatique des images : déjà réduits une fois pour toutes. */
  imagesShrunk?: boolean
  /** Sessions plus courtes ignorées (secondes) : lanceur refermé aussitôt, plantage au démarrage. */
  minSessionSec: number
  /** Temps de jeu non compté après autant de minutes sans clavier ni souris (0 = toujours compté). */
  idlePauseMin: number
  /** Temps de jeu Steam pris comme total quand il dépasse celui d'AppJeux (jeux Steam joués hors AppJeux). */
  countSteamPlaytime: boolean
  /** Liste de souhaits de Découvrir (numéros d'app Steam). */
  wishlist: number[]
  /** DS4Windows (classique ou Nexus) choisi à la main, quand il n'est pas dans un dossier habituel. */
  ds4windowsPath?: string
  /** Mode manette : sons de navigation et vibrations. */
  padSounds: boolean
  /** Timbre des sons de navigation. */
  padSoundTheme: PadSoundTheme
  /** Présentation du mode manette (Accueil, menu rapide, Bibliothèque). */
  padTheme: PadTheme
  padRumble: boolean
  /** Multiplicateur de l'intensité des vibrations (voir RUMBLE_LEVELS). */
  padRumbleStrength: number
  /** Icônes des boutons : selon la manette branchée, ou forcées Xbox / PlayStation. */
  padGlyphs: 'auto' | 'xbox' | 'ps'
  /** DualSense : barre lumineuse à la couleur de la jaquette sélectionnée. */
  padLightbar: boolean
  /** DualSense : résistance de la gâchette R2 au lancement d'un jeu. */
  padTriggers: boolean
  /** Ouvrir AppJeux au démarrage de Windows, directement en mode manette. */
  padStartup: boolean
  /** Économiseur d'écran du mode manette, en minutes d'inactivité (0 = désactivé). */
  padScreensaver: number
  /** Zone morte des sticks (0,1 à 0,8). */
  padDeadzone: number
  /** Plateformes dont les jeux installés sont importés à chaque Scan. */
  importPlatforms: Record<Platform, boolean>
  /** Raccourci global de l'overlay des statistiques (format Electron, ex. « Ctrl+Shift+O ») ; vide = désactivé. */
  overlayHotkey: string
  overlayPosition: OverlayPosition
  /** Overlay affiché tout seul au lancement d'un jeu. */
  overlayAutoShow: boolean
  /** Panneau (une ligne par élément) ou ligne unique de valeurs. */
  overlayLayout: 'panel' | 'line'
  /** Taille du texte et des graphiques (0,8 à 1,6). */
  overlayScale: number
  /** Opacité du fond (0 = transparent, 1 = opaque). */
  overlayOpacity: number
  /** Éléments affichés et leur forme (nombre ou graphique). */
  overlayItems: Record<OverlayItemKey, OverlayItemSetting>
  /** Émulateurs et dossiers de jeux émulés (modifiés par les appels emu…, pas par updateSettings). */
  emulation: EmulationSettings
  /** Cartes à collectionner (absent : activées). Désactivées, l'onglet disparaît mais la collection est gardée. */
  cardsEnabled?: boolean
  /** Boosters de test illimités (Debug) : panneau de test sur la page Cartes. */
  cardsTestMode?: boolean
  /** Sons de l'ouverture des Boosters (absent : activés). */
  cardsSounds?: boolean
  /** Sauvegarde des parties après chaque partie et au démarrage (absent : activée). */
  savesBackup?: boolean
  /** Dossier des copies des sauvegardes de parties ; vide = « sauvegardes-parties » dans le dossier de données. */
  savesFolder?: string
  /** Versions gardées par jeu (absent : 5). */
  savesKeep?: number
}

export type OverlayPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type OverlayItemKey = 'fps' | 'frametime' | 'fpsMinMax' | 'fpsAvg' | 'fpsLows' | 'cpu' | 'gpu' | 'vram' | 'ram' | 'gameRam' | 'session' | 'clock' | 'battery'
export interface OverlayItemSetting {
  show: boolean
  /** Nombre seul, ou graphique de l'historique avec sa valeur (éléments qui ont un historique). */
  mode: 'text' | 'graph'
}

/** Éléments de l'overlay dans leur ordre d'affichage : clé, libellé, graphique possible. */
export const OVERLAY_ITEMS: [OverlayItemKey, string, boolean][] = [
  ['fps', 'Images par seconde (FPS)', true],
  ['frametime', "Temps d'image (frametime)", true],
  ['fpsMinMax', 'FPS minimum et maximum', false],
  ['fpsAvg', 'FPS moyen', false],
  ['fpsLows', '1 % low et 0,1 % low', false],
  ['cpu', 'Processeur (total et jeu)', true],
  ['gpu', 'Carte graphique (total et jeu)', true],
  ['vram', 'Mémoire vidéo', false],
  ['ram', 'Mémoire vive', false],
  ['gameRam', 'Mémoire vive du jeu', false],
  ['session', 'Durée de la partie', false],
  ['clock', 'Heure', false],
  ['battery', 'Batterie de la manette', false]
]

/** Mesure des FPS (PresentMon) : téléchargé, autorisé à lire les événements d'affichage de Windows. */
export interface FpsStatus {
  installed: boolean
  /** Session Windows autorisée (administrateur, ou membre du groupe « Utilisateurs du journal de performances »). */
  allowed: boolean
  /** Compte ajouté au groupe, mais la session Windows doit être rouverte pour que ce soit pris en compte. */
  pendingLogon: boolean
}

export interface HardwareInfo {
  os: string
  /** Windows 64 bits ? */
  arch64?: boolean
  cpu: string
  cpuCores?: number
  cpuThreads?: number
  /** Fréquence de base, en GHz. */
  cpuGhz?: number
  gpu: string
  /** Mémoire vidéo réelle, en Go (lue dans le Registre : Win32 plafonne à 4 Go). */
  vramGb?: number
  ramGb: number
  disks: { mount: string; freeGb: number; totalGb: number; ssd?: boolean }[]
}

export interface UpdateStatus {
  current: string
  /** `source` : dossier de publication local ou release GitHub (installateur téléchargé à l'installation). */
  available?: { version: string; notes: string; date: string; file: string; source?: 'folder' | 'github' }
  checkedAt?: number
  error?: string
  /** Téléchargement de l'installateur depuis GitHub en cours : pourcentage (0 à 100). */
  downloading?: number
}

/** Un regroupement de Jeux choisi par l'utilisateur. */
export interface Collection {
  id: string
  name: string
  /** Collection automatique : ses jeux sont ceux qui passent ces filtres (familles de la Bibliothèque) et cette recherche. */
  rules?: CollectionRules
}

export interface CollectionRules {
  sel: Record<string, string[]>
  q?: string
}

/** Modification groupée de plusieurs jeux (sélection multiple de la Bibliothèque). */
export interface BatchOp {
  favorite?: boolean
  status?: GameStatus | null
  addCollection?: string
  removeCollection?: string
}

/** Question posée à l'utilisateur dans une fenêtre de l'appli (à la place d'une fenêtre de Windows). */
/** Événements du processus principal affichés en popup (la fin de partie passe par onSessionEnded). */
export type PopupEvent =
  /** Aucun programme du jeu vu après son lancement : pas de Session comptée. */
  | { kind: 'game-not-started'; gameId: string }
  /** Téléchargement extrait et ajouté à la Bibliothèque. */
  | { kind: 'download-ready'; gameId: string; title: string }
  /** Téléchargé mais pas ajouté (installateur, fichier seul) / transfert en erreur / extraction en erreur. */
  | { kind: 'download-done' | 'download-failed' | 'import-failed'; title: string; text?: string }
  /** Fin d'un Scan : jeux de Plateforme ajoutés et dossiers à valider. */
  | { kind: 'scan'; added: number; candidates: number }
  /** Fin d'un Scan des dossiers de jeux émulés qui a ajouté ou retrouvé des jeux. */
  | { kind: 'emu-scan'; added: number; relinked: number }
  | { kind: 'update'; version: string }
  /** Bibliothèque illisible au démarrage : la dernière copie de secours a été reprise. */
  | { kind: 'library-restored'; date: string }

export interface AskOptions {
  title: string
  message: string
  detail?: string
  /** Libellés des boutons ; la réponse est l'indice du bouton choisi. */
  buttons: string[]
  /** Bouton sélectionné à l'ouverture. */
  defaultId?: number
  /** Réponse quand la fenêtre est fermée (Échap, bouton B). */
  cancelId?: number
  tone?: 'info' | 'warning' | 'danger'
}

export interface AskRequest extends AskOptions {
  id: number
}

/** Jeu possédé sur Steam (installé ou non), d'après l'API Web Steam. */
export interface SteamOwnedGame {
  appId: number
  name: string
  /** Temps de jeu total relevé par Steam, en minutes. */
  playtimeMin: number
  /** Dernière partie, en millisecondes. */
  lastPlayed?: number
}

export interface SteamLibrary {
  games: SteamOwnedGame[]
  /** Date de la dernière lecture réussie. */
  at?: number
  error?: string
  loading?: boolean
}

export interface AppState {
  update: UpdateStatus
  /** Bibliothèque Steam complète (clé API renseignée), y compris les jeux non installés. */
  steam: SteamLibrary
  collections: Collection[]
  games: Game[]
  candidates: Candidate[]
  settings: Settings
  /** `starting` : émulateur ouvert, jeu pas encore confirmé (le Temps de jeu ne compte pas encore). */
  running: { gameId: string; startedAt: number; phase?: 'starting' | 'running' } | null
  scanning: boolean
  /** Scan des dossiers de jeux émulés en cours. */
  emuScanning?: boolean
  /** Recherche des jaquettes de la teinte choisie en cours. */
  themeProgress: { color: string; done: number; total: number } | null
  /** Cartes à collectionner (absent : désactivées). */
  cards?: CardsSummary
}

export type GamePatch = Partial<
  Pick<Game, 'customName' | 'exe' | 'args' | 'cwd' | 'runAsAdmin' | 'watchProcess' | 'actions' | 'favorite' | 'folder' | 'collectionIds' | 'notes' | 'finished' | 'controllerMode' | 'rating' | 'saveFolders' | 'saveIgnored' | 'statusAskedAt' | 'achievementsTracked'>
> & { fiche?: Partial<Fiche>; status?: GameStatus | null }

/** Un jeu de l'onglet Découvrir, rapproché de sa page Steam officielle. */
export interface DiscoverItem {
  system?: 'switch'
  /** Confirmé par IGDB : aucune autre plateforme que Nintendo Switch. */
  switchExclusive?: boolean
  title: string
  appId?: number
  name?: string
  free?: boolean
  comingSoon?: boolean
  /** Recherché sur Steam sans résultat suffisamment proche. */
  notFound?: boolean
  /** Présent sur Steam mais plus vendu (retiré de la boutique). */
  delisted?: boolean
  /** Jaquette à afficher : adresse Steam réelle, ou IGDB / SteamGridDB pour un jeu absent de Steam. */
  cover?: string
  /** Image horizontale de secours si le jeu n'a pas de jaquette verticale. */
  header?: string
  /** Les visuels Steam ont déjà été cherchés pour ce jeu. */
  artChecked?: boolean
  igdbId?: number
  /** Les autres sources ont déjà été consultées pour ce jeu absent de Steam. */
  otherChecked?: boolean
  /** Genres Steam (pour la rangée « Dans tes genres »). */
  genres?: string[]
  /** Façons de jouer tirées des fonctionnalités Steam : Solo, Multijoueur, Coop (filtres du mode manette). */
  modes?: string[]
  /** Config requise PC (pour le verdict de compatibilité). */
  requirements?: Requirements
  /** Genres et config requise déjà cherchés. */
  detailsChecked?: boolean
  vr?: boolean
  vrOnly?: boolean
  addedAt?: number
  version?: string
  /** Metascore (0 à 100) : celui de la fiche Steam, sinon lu sur Metacritic ; absent si le jeu n'est pas noté. */
  metascore?: number
  /** Metacritic déjà consulté pour ce jeu (noté ou non). */
  metascoreChecked?: boolean
}

export type RichRun = [text: string, format: string, link: string]
export interface RichBlock { k: string; n: number; a: string; r: RichRun[] }
export interface CatalogueInfo {
  title: string
  addedAt?: number
  version?: string
  vr?: boolean
  vrOnly?: boolean
  launch?: string
  instructions?: RichBlock[]
}

export interface DiscoverState {
  items: DiscoverItem[]
  resolved: number
  /** Jeux Steam dont les genres et la config requise sont connus, sur `withSteam`. */
  detailed: number
  withSteam: number
  total: number
  busy: boolean
  /** Jeux PC dont Metacritic a déjà été consulté (pour le tri par score), sur `scorable` (jeux identifiés). */
  scored: number
  scorable: number
}

export interface DiscoverDetails {
  system?: 'switch'
  igdbId?: number
  downloadBytes?: number
  storyline?: string
  presentationSource?: 'steam' | 'igdb'
  /** Absent pour un jeu qui n'est pas sur Steam. */
  appId?: number
  onSteam: boolean
  delisted?: boolean
  /** Origine des informations quand le jeu n'est pas sur Steam. */
  source: 'steam' | 'igdb' | 'none' | 'nxarchive' | 'offer'
  igdbSlug?: string
  rating?: number
  platforms?: string[]
  name: string
  summary: string
  /** Présentation longue (texte brut). */
  description?: string
  /** Présentation longue mise en forme (HTML nettoyé). */
  descriptionHtml?: string
  genres: string[]
  /** Fonctionnalités Steam : Solo, Multijoueur, Succès, Manettes… */
  categories: string[]
  developers: string[]
  publishers: string[]
  releaseDate?: string
  header?: string
  cover?: string
  hero?: string
  logo?: string
  screenshots: string[]
  trailers: Trailer[]
  requirements?: Requirements
  metacritic?: { score: number; url?: string }
  /** Nombre d'évaluations sur Steam. */
  reviews?: number
  languages?: string
  website?: string
  requiredAge?: number
  free: boolean
  comingSoon: boolean
}

export interface Api {
  debugState(refreshImages?: boolean): Promise<DebugState>
  debugImages(): Promise<DebugImage[]>
  debugQuery(sql: string): Promise<DebugQuery>
  debugCapture(enabled: boolean): Promise<void>
  debugClear(kind: 'network' | 'events' | 'all'): Promise<void>
  debugExport(options: DebugExport): Promise<string | null>
  debugOpen(location: 'data' | 'images' | 'image', imageId?: string): Promise<void>
  chooseDownloadFolder(): Promise<void>
  downloadsFolder(): Promise<string>
  downloadSources(): Promise<DownloadSource[]>
  downloadList(): Promise<DownloadTask[]>
  downloadStart(sourceId: string): Promise<void>
  downloadAction(id: string, action: DownloadAction): Promise<void>
  /** Efface uniquement les lignes inactives de l'historique, jamais les fichiers ni les jeux. */
  downloadClearHistory(): Promise<number>
  virusTotalConfigured(): Promise<boolean>
  virusTotalSetKey(key: string): Promise<void>

  getState(): Promise<AppState>
  onState(cb: (s: AppState) => void): () => void
  updateSettings(patch: Partial<Settings>): Promise<void>
  addLibraryFolder(): Promise<void>
  removeLibraryFolder(path: string): Promise<void>
  scan(): Promise<void>
  acceptCandidate(id: string, exe: string, match?: MatchResult): Promise<void>
  ignoreCandidate(id: string): Promise<void>
  unignore(path: string): Promise<void>
  /** `gameId` : recherche pour ce jeu (jeu émulé : seulement les jeux de sa console). */
  search(query: string, gameId?: string): Promise<MatchResult[]>
  addGameManually(): Promise<string | null>
  updateGame(id: string, patch: GamePatch): Promise<void>
  rematch(id: string, match: MatchResult): Promise<void>
  removeGame(id: string): Promise<void>
  /** Retire plusieurs jeux d'un coup (annulable comme removeGame). */
  removeGames(ids: string[]): Promise<void>
  /** Remet les jeux retirés en dernier (quelques secondes après) ; renvoie leur nombre. */
  restoreRemoved(): Promise<number>
  batchGames(ids: string[], op: BatchOp): Promise<void>
  /** Jeu de Plateforme désinstallé : relance son installation par la Plateforme. */
  reinstallGame(id: string): Promise<void>
  /** Enregistre toute la bibliothèque dans un fichier choisi ; renvoie son chemin. */
  exportLibrary(): Promise<string | null>
  /** Remplace la bibliothèque par un fichier exporté (après confirmation) ; renvoie vrai si c'est fait. */
  importLibrary(): Promise<boolean>
  relocateGame(id: string): Promise<void>
  recomputeSize(id: string): Promise<void>
  launch(id: string, actionId?: string): Promise<void>
  openFolder(path: string): Promise<void>
  pickFile(kind: 'exe' | 'image', defaultPath?: string): Promise<string | null>
  setCustomImage(id: string, kind: VisualKind, filePath: string): Promise<void>
  sgdbAssets(id: string, kind: VisualKind, animated?: boolean): Promise<SgdbImage[]>
  setRemoteImage(id: string, kind: VisualKind, url: string, animated?: boolean): Promise<void>
  /** Enregistre l'aperçu fixe d'un visuel animé (image WebP fabriquée par l'interface). */
  savePoster(id: string, kind: VisualKind, data: Uint8Array): Promise<void>
  /** `freshDisks` : relit l'espace libre des disques (rapide) au lieu de le reprendre du cache. */
  hardware(freshDisks?: boolean): Promise<HardwareInfo>
  openExternal(url: string): Promise<void>
  testKeys(): Promise<{ igdb: boolean | null; steamGridDb: boolean | null; steam: boolean | null }>
  /** Relit la liste des jeux Steam possédés ; renvoie leur nombre. */
  refreshSteamLibrary(): Promise<number>
  discoverState(): Promise<DiscoverState>
  onDiscover(cb: (s: DiscoverState) => void): () => void
  /** Jeux payants offerts en ce moment ; relance une vérification si la dernière date de plus de 5 minutes. */
  freeGames(): Promise<FreeGamesState>
  freeGamesRefresh(): Promise<void>
  /** Fiche d'un jeu offert : Steam, sinon IGDB, sinon ce que dit l'offre. */
  freeGameDetails(id: string): Promise<DiscoverDetails>
  /** Les offres ont été montrées : elles ne comptent plus comme nouvelles. */
  freeGamesSeen(): Promise<void>
  onFreeGames(cb: (s: FreeGamesState) => void): () => void
  discoverDetails(appId: number): Promise<DiscoverDetails>
  /** Page d'un jeu de Découvrir absent de la boutique Steam (IGDB + SteamGridDB). */
  discoverOther(title: string): Promise<DiscoverDetails>
  /** Metascore lu sur Metacritic quand la fiche Steam n'en donne pas ; null sans note. */
  discoverMetacritic(name: string): Promise<{ score: number; url: string } | null>
  catalogueInfo(title: string): Promise<CatalogueInfo | null>
  openSteam(appId: number, action: 'store' | 'install' | 'reviews'): Promise<void>
  importPlatforms(): Promise<number>
  /** Bandes-annonces d'un Jeu de la Bibliothèque (Steam, sinon IGDB). */
  gameTrailers(id: string): Promise<Trailer[]>
  /** Succès d'un jeu (relus si `force`). */
  gameAchievements(id: string, force?: boolean): Promise<AchievementsResult>
  /** Présentation mise en forme d'un Jeu (récupérée sur Steam une fois, puis gardée). */
  gameDescription(id: string): Promise<{ html?: string; text?: string }>
  /** Choisit pour chaque jeu la jaquette la plus proche de la couleur ; null rétablit les jaquettes d'origine. */
  setCoverTheme(color: string | null): Promise<void>
  /** Mode manette : fenêtre en plein écran. */
  setFullScreen(on: boolean): Promise<void>
  /** Vibration native (XInput) : nombre de manettes qui ont vibré. */
  xinputRumble(ms: number, strength: number): Promise<number>
  /** AppJeux a été ouvert au démarrage de Windows en mode manette. */
  startupPadMode(): Promise<boolean>
  /** Ramène AppJeux au premier plan. */
  focusApp(): Promise<void>
  /** Cache AppJeux pour revenir au jeu en cours. */
  backToGame(): Promise<void>
  /** Ferme de force le jeu en cours ; renvoie le nombre de programmes fermés. */
  stopGame(): Promise<number>
  /** Batterie de la manette Xbox : type (1 filaire, 2 piles, 3 batterie), niveau 0–3. */
  padBattery(): Promise<{ type: number; level: number } | null>
  /** Volume principal de Windows (0–100). */
  volume(cmd: 'get' | 'set' | 'mute', value?: number): Promise<{ level: number; muted: boolean } | null>
  /** Couleur vive dominante de la jaquette d'un jeu (RVB). */
  coverColor(id: string): Promise<[number, number, number] | null>
  /** Clarté de quelques images (OKLab L moyen de 0 à 1, part des pixels sombres) ; null si illisible. */
  imageLight(urls: string[]): Promise<({ light: number; dark: number } | null)[]>
  power(kind: 'sleep' | 'restart' | 'shutdown'): Promise<void>
  /** Cherche (ou relit) la durée pour finir d'un jeu sur IGDB. */
  gameTimeToBeat(id: string): Promise<TimeToBeat | null>
  /** Sauvegarde des parties d'un jeu : emplacements trouvés (avec leur taille) et versions gardées. */
  gameSaves(id: string): Promise<GameSavesInfo>
  /** Copie tout de suite les sauvegardes d'un jeu (rien si elles n'ont pas changé). */
  gameSavesBackup(id: string): Promise<SaveBackupResult>
  /** Remet une version en place, après avoir copié les sauvegardes actuelles. */
  gameSavesRestore(id: string, version: string): Promise<{ files: number }>
  /** Choisit un dossier de sauvegarde à ajouter à un jeu ; faux si annulé. */
  gameSavesAddFolder(id: string): Promise<boolean>
  /** Ouvre dans l'Explorateur le dossier des copies d'un jeu (ou d'une de ses versions), ou un emplacement d'origine. */
  gameSavesOpen(id: string, target?: { version?: string; path?: string }): Promise<void>
  savesSummary(): Promise<SavesSummary>
  /** Sauvegarde tous les jeux maintenant ; renvoie le nombre de nouvelles versions. */
  savesBackupAll(): Promise<{ saved: number; unchanged: number; none: number; failed: number }>
  /** Choisit le dossier des copies ; faux si annulé. */
  savesChooseFolder(): Promise<boolean>
  savesOpenFolder(): Promise<void>
  /** Prise en charge des manettes d'un jeu (lue sur Steam au besoin), ou null si inconnue. */
  gameController(id: string): Promise<ControllerSupport | null>
  /** Manettes et outils de compatibilité détectés (`force` : relecture immédiate). */
  controllerStatus(force?: boolean): Promise<CompatStatus>
  controllerChooseDs4windows(reset?: boolean): Promise<CompatStatus>
  /** Compatibilité manette prévue au lancement d'un jeu, avec l'état détecté. */
  controllerPlan(gameId: string, force?: boolean): Promise<{ plan: CompatPlan; status: CompatStatus }>
  /** Zoom de toute l'interface (1 = 100 %), appliqué sans passer par le processus principal. */
  setZoom(factor: number): void
  getZoom(): number
  /** Sorties audio de Windows, et choix de la sortie par défaut. */
  audioOutputs(): Promise<{ id: string; name: string; isDefault: boolean }[]>
  setAudioOutput(id: string): Promise<boolean>
  /** Message à afficher (ex. préparation de la manette au lancement d'un jeu). */
  onNotice(cb: (n: { text: string; error?: boolean }) => void): () => void
  /** Question du processus principal, affichée dans une fenêtre de l'appli ; la réponse part avec answerAsk. */
  onAsk(cb: (r: AskRequest) => void): () => void
  answerAsk(id: number, response: number): Promise<void>
  /** Lance la désinstallation d'un jeu (Plateforme ou désinstalleur du jeu) ; renvoie la méthode utilisée. */
  uninstallGame(id: string): Promise<'platform' | 'uninstaller' | 'folder'>
  /** Bouton Xbox pressé (même pendant une partie). */
  onPadGuide(cb: () => void): () => void
  /** Fin d'une Session de jeu. */
  onSessionEnded(cb: (e: { gameId: string; sec: number }) => void): () => void
  /** Événement à présenter en popup (téléchargement fini, nouveaux jeux, mise à jour…). */
  onPopup(cb: (e: PopupEvent) => void): () => void
  /** Fenêtre affichée (true) ou masquée / réduite (false) : l'interface suspend alors ses mises à jour. */
  onVisibility(cb: (visible: boolean) => void): () => void
  createCollection(name: string, rules?: CollectionRules): Promise<string>
  setCollectionRules(id: string, rules: CollectionRules): Promise<void>
  renameCollection(id: string, name: string): Promise<void>
  deleteCollection(id: string): Promise<void>
  checkUpdates(): Promise<UpdateStatus>
  installUpdate(): Promise<void>
  updatesFolder(): Promise<string>
  /** Affiche ou masque l'overlay des statistiques en jeu ; renvoie son état. */
  overlayToggle(): Promise<boolean>
  fpsStatus(): Promise<FpsStatus>
  /** Télécharge PresentMon (version officielle, empreinte vérifiée). */
  fpsInstall(): Promise<FpsStatus>
  /** Ajoute le compte Windows au groupe « Utilisateurs du journal de performances » (demande d'autorisation Windows). */
  fpsAllow(): Promise<FpsStatus>

  /* Émulation : seuls des appels contrôlés, aucun chemin d'exécutable ni commande ne vient de l'interface. */
  /** Émulateurs pris en charge et état de leur installation. */
  emulators(): Promise<EmulatorStatus[]>
  /** Cherche l'émulateur dans les emplacements courants (sans parcourir tout le disque). */
  emulatorDetect(id: EmulatorId): Promise<EmulatorStatus>
  /** Choix manuel de l'exécutable de l'émulateur (fenêtre de Windows), vérifié avant d'être enregistré. */
  emulatorPick(id: EmulatorId): Promise<EmulatorStatus | null>
  /** Ouvre l'émulateur seul, sans jeu, pour vérifier qu'il démarre. */
  emulatorTest(id: EmulatorId): Promise<void>
  /** Réglages d'émulation modifiables par l'interface (pas les chemins). */
  emuOptions(patch: Partial<Pick<EmulationSettings, 'recursive' | 'scanOnStart' | 'fullscreen' | 'closeAfterGame'>>): Promise<void>
  emuAddFolder(system: EmuSystem): Promise<void>
  emuRemoveFolder(path: string): Promise<void>
  emuScan(): Promise<EmuScanReport>
  /** Choisit un Fichier de jeu à ajouter et le lit (rien n'est encore ajouté). */
  emuPickGame(system: EmuSystem): Promise<EmuFileInfo | null>
  /** Ajoute le fichier lu par emuPickGame ; renvoie l'identifiant du jeu (existant s'il est déjà là). */
  emuAddGame(file: string, name: string): Promise<string>

  /* Cartes à collectionner */
  /** Album complet ; les Séries manquantes sont créées en arrière-plan (`building`). */
  cardsAlbum(): Promise<CardsAlbum>
  /** Série d'un jeu (Fiche) et temps compté vers son prochain Booster. */
  cardsGame(gameId: string): Promise<GameCards>
  /** Ouvre un Booster en attente (le premier si `packId` est absent). */
  cardsOpen(packId?: string): Promise<{ pack: Pack; cards: DrawnCard[] }>
  /** Récupère le Booster du jour ; faux s'il l'a déjà été. */
  cardsClaimDaily(): Promise<boolean>
  /** Recycle tous les doublons ; renvoie la Poussière gagnée. */
  cardsRecycle(): Promise<number>
  cardsCraft(cardId: string): Promise<void>
  cardsDebug(action: CardsDebugAction, arg?: string | number): Promise<void>
  /** Booster de test (mode test illimité, voir Debug) : rien n'est consommé. */
  cardsTestOpen(options: TestPackOptions): Promise<{ pack: Pack; cards: DrawnCard[] }>
  /** Aperçu d'un wiki Fandom tapé à la main (« hades », « zelda/fr », adresse complète). */
  cardsWikiPreview(input: string): Promise<WikiPreview>
  /** Wiki d'un jeu : choisi à la main, `null` aucun, `undefined` recherche automatique ; la Série est refaite. */
  cardsSetWiki(gameId: string, wiki: string | null | undefined): Promise<void>
}

export interface DownloadSource { id: string; title: string; name: string; bytes: number; direct: boolean }
export type DownloadAction = 'pause' | 'resume' | 'cancel' | 'restart' | 'remove' | 'show' | 'host' | 'import' | 'check' | 'upload-scan' | 'security-report' | 'import-unverified'
export interface VirusTotalResult {
  status: 'hashing' | 'checking' | 'uploading' | 'pending' | 'no-detections' | 'flagged' | 'unknown' | 'error' | 'not-configured'
  message: string
  sha256?: string
  hashedBytes?: number
  fileSize?: number
  fileMtime?: number
  checkedAt?: number
  analysisAt?: number
  analysisId?: string
  malicious?: number
  suspicious?: number
  engines?: number
  incomplete?: number
  detections?: { engine: string; result: string }[]
}
export interface DownloadTask {
  id: string
  sourceId: string
  title: string
  name: string
  path: string
  /** Sous-dossier dédié au jeu, créé à partir du dossier de téléchargement choisi. */
  gameFolder?: string
  received: number
  total: number
  speed: number
  status: 'downloading' | 'paused' | 'completed' | 'cancelled' | 'error'
  error?: string
  resumable?: boolean
  /** Préparation ou étape GoFile en cours, distincte d'une erreur de transfert. */
  notice?: string
  importStatus?: 'waiting' | 'checking' | 'blocked' | 'extracting' | 'scanning' | 'added' | 'manual' | 'error'
  importMessage?: string
  gameId?: string
  virusTotal?: VirusTotalResult
  archiveIntegrity?: 'checking' | 'passed' | 'error'
  archiveDeleted?: boolean
  archiveCleanupError?: string
}
