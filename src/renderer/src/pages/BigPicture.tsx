// Mode manette : interface plein écran pensée pour le canapé (façon Big Picture).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CONTROLLER_MODE_LABELS, CONTROLLER_MODES, PLATFORM_NAMES, SYSTEM_NAMES, type ControllerMode, type EmuSystem, type Game, type Platform } from '@shared/types'
import { useApp } from '../lib/app'
import { heroOf, useHero, useSettled } from '../lib/visual'
import { displayName } from '../lib/format'
import { smartFilter } from '../lib/search'
import { glyph, haptic, keyToAction, takeGuide, useGamepad, usePadStyle, type PadAction } from '../lib/gamepad'
import { dualSenseLight, dualSenseStop, dualSenseTrigger } from '../lib/dualsense'
import { sfx, type Sfx } from '../lib/sfx'
import { HeroVideo } from '../components/Media'
import { useAppVisible } from '../lib/visibility'
import { uninstallGame, uninstallHow } from '../lib/uninstall'
import { Icon } from '../components/Icon'
import logo from '../assets/logo.svg'
import { BatteryBadge, KB_ROWS, kbMove, PadBtn, PadTest, QuickMenu, Screensaver, StatsView, topGames, usePadBattery, VirtualKeyboard } from '../components/PadExtras'
import { PadDiscoverGrid, PadDownloads, useDiscoverSources, usePadDiscover, type PadDiscoverFilter } from '../components/PadTabs'
import { Ps5StoreScreen } from '../components/Ps5StoreScreen'
import { PadLottery, type PadLotteryCommand } from '../components/PadLottery'
import { collectionGames } from '../lib/libraryFacets'
import { GRID_W, GRID_ROW, letterOf, LibraryGrid, ActionPanel, FicheView, type PanelItem, type Chip } from '../components/PadViews'
import { PadHome, type PadRow } from '../components/PadHome'
import { padSettings, PadSettingsView } from '../components/PadOptions'
import { SETTINGS_START, settingRow, settingsAction, settingsInput, type SettingsPos } from '../lib/padSettings'
import { PadGameStats } from '../components/PadGameStats'
import { useDownloads } from '../lib/downloads'
import { canClearDownloadHistory, canStopDownload, downloadPrimary } from '@shared/downloadControls'
import type { DiscoverItem, DownloadAction } from '@shared/types'
import { toggleWish } from '../lib/wishlist'
import { cycle, hexRgb, wait } from '../lib/padNav'
import { useCols, useFocusTrailer, useGameTrailers } from '../lib/padHooks'
import { padLegend, type LegendItem } from '../lib/padLegend'
import { PadCards, type PadCardsCommand } from '../components/PadCards'
import { powerIndex, useAudioControls, usePadQuickMenu, type QuickMenuState } from '../lib/padQuickMenu'
import { PS5_HOME, ps5RowGames, ps5Step, type Ps5Focus } from '../lib/ps5Home'
import { ps5Cards, Ps5ControlCenter, Ps5Home, Ps5OptionsMenu } from '../components/PadPs5'
import { Ps5CardScreen, type CollectionChoice, type Ps5CardCommand, type Ps5CardKind } from '../components/Ps5CardScreen'
import { useCardsAlbum } from '../lib/cards'
import type { MenuItem } from '../components/PadExtras'

type Tab = 'home' | 'library' | 'discover' | 'cards' | 'downloads' | 'stats' | 'options'
const TABS: [Tab, string][] = [
  ['home', 'Accueil'],
  ['library', 'Bibliothèque'],
  ['discover', 'Découvrir'],
  ['cards', 'Cartes'],
  ['downloads', 'Téléchargements'],
  ['stats', 'Statistiques'],
  ['options', 'Paramètres']
]
/** Place de « Collections » dans le menu d'actions (après « Ajouter aux favoris ») : B y revient depuis la liste. */
const PANEL_COLLECTIONS = 1
type LibSort = 'az' | 'recent' | 'time' | 'size'
const SORTS: [LibSort, string][] = [
  ['az', 'Nom'],
  ['recent', 'Joués récemment'],
  ['time', 'Temps de jeu'],
  ['size', 'Poids']
]


interface Keyboard {
  purpose: 'search' | 'newColl' | 'renameColl'
  id?: string
  value: string
  r: number
  c: number
}

const byName = (a: Game, b: Game) => displayName(a).localeCompare(displayName(b), 'fr')

export function BigPicture({ onExit }: { onExit: () => void }) {
  const { state, run, toast } = useApp()
  const s = state.settings
  const style = usePadStyle(s.padGlyphs)
  /** Thème PS5 : Accueil en rangée de tuiles, centre de contrôle en bas de l'écran, tuiles carrées. */
  const ps5 = s.padTheme === 'ps5'
  // Chaque son d'interface s'accompagne de son retour haptique (si les vibrations sont activées).
  const play = useCallback(
    (k: Sfx) => {
      sfx(k, s.padSounds, s.padSoundTheme)
      if (s.padRumble) void haptic(k, s.padRumbleStrength)
    },
    [s.padSounds, s.padSoundTheme, s.padRumble, s.padRumbleStrength]
  )

  /* ---------- Données ---------- */
  const rows = useMemo<PadRow[]>(() => {
    const played = state.games.filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    const list: PadRow[] = [
      { id: 'recents', title: 'Reprendre', games: played.slice(0, 15) },
      { id: 'switch', title: 'Nintendo Switch', games: state.games.filter(g => g.emulation?.system === 'switch').sort(byName) },
      { id: 'favoris', title: 'Favoris', games: state.games.filter((g) => g.favorite).sort(byName) },
      ...state.collections.map((c) => ({ id: c.id, title: c.name, games: collectionGames(c, state.games, state.collections).sort(byName) })),
      { id: 'jamais', title: 'Jamais lancés', games: state.games.filter((g) => !g.playtimeSec && !g.missing).sort((a, b) => b.addedAt - a.addedAt) },
      { id: 'tous', title: 'Tous les jeux', games: [...state.games].sort(byName) }
    ]
    return list.filter((r) => r.games.length)
  }, [state.games, state.collections])

  /* ---------- Bibliothèque : recherche, filtres, tri ---------- */
  const [libSort, setLibSort] = useState<LibSort>('az')
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [kb, setKb] = useState<Keyboard | null>(null)
  const liveQuery = kb?.purpose === 'search' ? kb.value : query
  const chips = useMemo<Chip[]>(() => {
    const platforms = [...new Set(state.games.map((g) => g.platform).filter(Boolean))] as Platform[]
    // Consoles émulées présentes : filtres PC / Nintendo Switch…
    const systems = [...new Set(state.games.map((g) => g.emulation?.system).filter(Boolean))] as EmuSystem[]
    return [
      { key: 'search', label: query ? `« ${query} »` : 'Rechercher' },
      { key: 'all', label: 'Tous' },
      { key: 'fav', label: 'Favoris' },
      { key: 'never', label: 'Jamais joués' },
      ...(systems.length ? [{ key: 'pc', label: 'PC' }, ...systems.map((s) => ({ key: 's:' + s, label: SYSTEM_NAMES[s] }))] : []),
      ...platforms.map((p) => ({ key: 'p:' + p, label: PLATFORM_NAMES[p] })),
      ...(state.games.some((g) => !g.platform && !g.emulation) ? [{ key: 'local', label: 'Hors plateforme' }] : []),
      ...state.collections.map((c) => ({ key: 'c:' + c.id, label: c.name }))
    ]
  }, [state.games, state.collections, query])
  // Jeux de chaque collection (une collection automatique se calcule d'après ses règles).
  const inCollection = useMemo(() => new Map(state.collections.map((c) => [c.id, new Set(collectionGames(c, state.games, state.collections).map((g) => g.id))])), [state.collections, state.games])
  const library = useMemo(() => {
    const by: Record<LibSort, (a: Game, b: Game) => number> = {
      az: byName,
      recent: (a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || byName(a, b),
      time: (a, b) => b.playtimeSec - a.playtimeSec,
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0)
    }
    const keep = (g: Game): boolean => {
      if (filter === 'fav') return g.favorite
      if (filter === 'never') return !g.playtimeSec
      if (filter === 'local') return !g.platform && !g.emulation
      if (filter === 'pc') return !g.emulation
      if (filter.startsWith('s:')) return g.emulation?.system === filter.slice(2)
      if (filter.startsWith('p:')) return g.platform === filter.slice(2)
      if (filter.startsWith('c:')) return !!inCollection.get(filter.slice(2))?.has(g.id)
      return true
    }
    return smartFilter(state.games, liveQuery, (g) => [displayName(g), g.fiche?.title]).filter(keep).sort(by[libSort])
  }, [state.games, libSort, filter, liveQuery, inCollection])

  /* ---------- Découvrir et Téléchargements ---------- */
  const [discFilter, setDiscFilter] = useState<PadDiscoverFilter>('all')
  const [discIndex, setDiscIndex] = useState(0)
  /** Position dans la barre des filtres de Découvrir (null = dans la grille). */
  const [discBar, setDiscBar] = useState<number | null>(null)
  /** Thème PS5 : fiche d'un jeu de Découvrir (comme une page de la boutique), qui reçoit toutes les touches. */
  const [store, setStore] = useState<DiscoverItem | null>(null)
  const [storeCmd, setStoreCmd] = useState<Ps5CardCommand | null>(null)
  const [storeLegend, setStoreLegend] = useState<LegendItem[]>([])
  const sendStore = (key: PadAction) => setStoreCmd((c) => ({ key, n: (c?.n ?? 0) + 1 }))
  const [dlIndex, setDlIndex] = useState(0)
  const [dlConfirm, setDlConfirm] = useState<string | null>(null)
  /** Y appuyé une fois dans les Téléchargements : le prochain Y efface l'historique. */
  const [dlClearArmed, setDlClearArmed] = useState(false)
  /** Thème classique de Découvrir : A appuyé une fois sur ce jeu, le prochain A lance le téléchargement. */
  const [discArmed, setDiscArmed] = useState<number | null>(null)
  const [dlBusy, setDlBusy] = useState(false)
  const dlLock = useRef(false)
  const dlFocusId = useRef<string | undefined>(undefined)
  const { tasks: dlTasks, refresh: refreshDownloads } = useDownloads()
  const sourcesOf = useDiscoverSources()
  /** Loterie ouverte depuis le menu rapide, et dernière commande envoyée par la manette. */
  const [lottery, setLottery] = useState<{ command: PadLotteryCommand | null } | null>(null)
  const [lotteryLegend, setLotteryLegend] = useState<LegendItem[]>([])
  const lotteryGames = useMemo(() => state.games.filter((g) => !g.missing), [state.games])
  // Onglet Cartes : touches envoyées à PadCards, qui tient sa sélection et annonce sa légende.
  const [cardsCmd, setCardsCmd] = useState<PadCardsCommand | null>(null)
  const [cardsModal, setCardsModal] = useState(false)
  const [cardsLegend, setCardsLegend] = useState<LegendItem[]>([])
  const sendCards = (key: PadAction) => setCardsCmd((c) => ({ key, n: (c?.n ?? 0) + 1 }))
  const cardsOff = s.cardsEnabled === false
  const tabs = useMemo(() => (cardsOff ? TABS.filter(([t]) => t !== 'cards') : TABS), [cardsOff])
  const sendLottery = (key: PadAction) => setLottery((l) => l && { command: { key, n: (l.command?.n ?? 0) + 1 } })

  /* ---------- Navigation ---------- */
  const [tab, setTab] = useState<Tab>('home')
  const { items: discItems, chips: discChips } = usePadDiscover(discFilter, s.wishlist ?? [], tab === 'discover')
  const storeOpen = !!store && ps5 && tab === 'discover'
  useEffect(() => {
    if (store && !(ps5 && tab === 'discover')) setStore(null)
  }, [store, ps5, tab])
  const [row, setRow] = useState(0)
  const [rowCols, setRowCols] = useState<Record<string, number>>({})
  const [libIndex, setLibIndex] = useState(0)
  /** Lettre atteinte avec LT / RT, montrée un instant par-dessus la grille. */
  const [letterFlash, setLetterFlash] = useState<{ l: string; n: number } | null>(null)
  useEffect(() => {
    if (!letterFlash) return
    const t = setTimeout(() => setLetterFlash(null), 750)
    return () => clearTimeout(t)
  }, [letterFlash])
  /** Position dans la barre de filtres de la Bibliothèque (null = dans la grille). */
  const [libBar, setLibBar] = useState<number | null>(null)
  const [statIndex, setStatIndex] = useState(0)
  const [statsGameId, setStatsGameId] = useState<string | null>(null)
  const statsGame = state.games.find(g => g.id === statsGameId)
  const statsBody = useRef<HTMLDivElement>(null)
  /** Paramètres : catégorie, rubrique, réglage et liste de choix ouverte. */
  const [settingsPos, setSettingsPos] = useState<SettingsPos>(SETTINGS_START)
  // confirm : action à confirmer par un second appui (désinstallation).
  const [panel, setPanel] = useState<{ index: number; collections: boolean; confirm?: string } | null>(null)
  const [menu, setMenu] = useState<QuickMenuState | null>(() => (takeGuide() ? { index: 0, sub: 'main' } : null))
  /** Fiche complète ouverte dans le mode manette : onglet et capture affichée. */
  const [fiche, setFiche] = useState<{ tab: number; shot: number } | null>(null)
  /** Thème PS5 : écran plein d'une carte d'activité du jeu, quitté seulement par Retour. */
  const [cardView, setCardView] = useState<Ps5CardKind | null>(null)
  const [cardViewCmd, setCardViewCmd] = useState<Ps5CardCommand | null>(null)
  const [cardViewLegend, setCardViewLegend] = useState<LegendItem[]>([])
  const sendCardView = (key: PadAction) => setCardViewCmd((c) => ({ key, n: (c?.n ?? 0) + 1 }))
  const [test, setTest] = useState(false)
  const [saver, setSaver] = useState(false)
  const ficheBody = useRef<HTMLDivElement>(null)
  const lastInput = useRef(Date.now())
  const cols = useCols()

  const tops = useMemo(() => topGames(state.games), [state.games])
  /* ---------- Thème PS5 : rangée de l'Accueil (jeux puis tuile Bibliothèque) ---------- */
  const ps5Row = useMemo(() => ps5RowGames(state.games), [state.games])
  const [ps5Focus, setPs5Focus] = useState<Ps5Focus>(PS5_HOME)
  const ps5Tile = Math.min(ps5Focus.tile, ps5Row.length)
  // Jeu qui change de place dans la rangée (il vient d'être joué) : la sélection le suit.
  const ps5Id = useRef<string | undefined>(undefined)
  useEffect(() => {
    const i = ps5Row.findIndex((g) => g.id === ps5Id.current)
    if (i >= 0 && i !== ps5Focus.tile) setPs5Focus((f) => ({ ...f, tile: i }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ps5Row])
  useEffect(() => {
    ps5Id.current = ps5Row[ps5Tile]?.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ps5Tile])
  const current = rows[Math.min(row, rows.length - 1)]
  const homeCol = current ? Math.min(rowCols[current.id] ?? 0, current.games.length - 1) : 0
  // Rangée apparue ou disparue au-dessus (premier favori, nouvelle collection) : la sélection reste sur la même rangée.
  const rowId = useRef<string | undefined>(undefined)
  useEffect(() => {
    const i = rows.findIndex((r) => r.id === rowId.current)
    if (i >= 0 && i !== row) setRow(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])
  useEffect(() => {
    rowId.current = rows[row]?.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row])
  const positional: Game | undefined =
    tab === 'home'
      ? ps5
        ? ps5Row[ps5Tile]
        : current?.games[homeCol]
      : tab === 'library'
        ? library[Math.min(libIndex, library.length - 1)]
        : tab === 'stats'
          ? tops[Math.min(statIndex, tops.length - 1)]
          : undefined
  // Fiche complète ou panneau d'actions ouverts : ils restent sur leur jeu, même s'il quitte la liste
  // (retiré des favoris, premier lancement depuis « Jamais lancés »).
  const pinnedOpen = !!fiche || !!panel || !!cardView
  const [pinnedId, setPinnedId] = useState<string | null>(null)
  /** Jeu à ouvrir à la place du jeu sélectionné (jeu tiré par la loterie). */
  const pinNext = useRef<string | null>(null)
  useEffect(() => {
    setPinnedId(pinnedOpen ? (pinNext.current ?? positional?.id ?? null) : null)
    pinNext.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedOpen])
  const game: Game | undefined = (pinnedOpen && pinnedId && state.games.find((g) => g.id === pinnedId)) || positional
  // Fond du jeu choisi (image puis bande-annonce) : à l'Accueil et dans la Fiche seulement. Dans la Bibliothèque il restait
  // caché sous le voile sombre, mais se rechargeait (image plein écran, vidéo) à chaque déplacement.
  const backgroundAllowed = !saver && (tab === 'home' || !!fiche)
  // Écran d'une carte ouvert : il cache le fond, la bande-annonce s'arrête.
  const trailer = useFocusTrailer(backgroundAllowed && s.heroVideo && !cardView ? game : undefined)
  const runningGame = state.running ? state.games.find((g) => g.id === state.running!.gameId) : undefined
  // Thème PS5 : cartes d'activité du jeu choisi, sous ses boutons. L'avancement des Séries de cartes (la « progression »)
  // vient de l'album, lu une fois pour tous les jeux et relu quand les cartes changent : il est là dès l'arrivée sur une
  // tuile. Tant que l'album n'est pas lu (ouverture du mode manette), ni cartes ni pastilles : rien ne change sous les
  // yeux (le temps de jeu remplacé par la progression, la coupe qui apparaît après coup).
  const cardsOn = s.cardsEnabled !== false
  const { album: ps5Album } = useCardsAlbum(ps5 && cardsOn)
  const ps5Ready = !cardsOn || !!ps5Album
  const ps5Serie = cardsOn ? ps5Album?.series.find((x) => x.gameId === game?.id) : undefined
  const ps5Collection = ps5Serie?.total ? { owned: ps5Serie.owned, total: ps5Serie.total } : null
  // Vidéos du jeu (bande-annonce, gameplay) : leur nombre s'affiche sur la carte Captures une fois connu.
  const ps5Videos = useGameTrailers(ps5 && tab === 'home' ? game?.id : undefined, 500)?.length
  const ps5CardItems = useMemo(
    () =>
      ps5 && ps5Ready && tab === 'home' && game
        ? ps5Cards(
            game,
            setCardView,
            ps5Collection,
            ps5Videos
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ps5, ps5Ready, tab, game, ps5Collection?.owned, ps5Collection?.total, ps5Videos]
  )
  // L'écran d'une carte s'ouvre depuis l'Accueil (cartes du jeu) ou depuis « Voir la fiche complète » du menu « … »
  // (Accueil et Bibliothèque) ; il se ferme si l'on quitte ces onglets (menu rapide, changement de thème).
  const cardTab = tab === 'home' || tab === 'library'
  const cardOpen = !!cardView && ps5 && cardTab && !!game
  useEffect(() => {
    if (cardView && !(ps5 && cardTab)) setCardView(null)
  }, [cardView, ps5, cardTab])
  /** Icônes du centre de contrôle, gardées pendant le sous-menu Alimentation. */
  const ps5Bar = useRef<MenuItem[]>([])

  /* ---------- DualSense : barre lumineuse aux couleurs du jeu ---------- */
  const accent = useMemo(() => hexRgb(s.accent), [s.accent])
  useEffect(() => {
    if (!s.padLightbar) return void dualSenseLight(...accent)
    const id = game?.id
    if (!id) return
    const t = setTimeout(() => void window.api.coverColor(id).then((c) => dualSenseLight(...(c ?? accent)), () => undefined), 250)
    return () => clearTimeout(t)
  }, [game?.id, s.padLightbar, accent])
  useEffect(() => () => void dualSenseLight(...accent), [accent])
  useEffect(() => () => dualSenseStop(), [])

  /* ---------- Actions sur un jeu ---------- */
  const launching = useRef(false)
  const launch = useCallback(
    (g: Game) => {
      if (g.missing) return toast(g.emulation ? 'Fichier du jeu introuvable : retrouve-le depuis la Bibliothèque (ou relance le scan des jeux émulés)' : 'Dossier d’installation introuvable : localise-le depuis la Bibliothèque', true)
      // Le jeu est déjà ouvert : A le reprend (retour à sa fenêtre, son rétabli).
      if (state.running?.gameId === g.id) {
        play('select')
        void window.api.backToGame()
        return
      }
      if (state.running) return toast('Un jeu est déjà en cours', true)
      if (launching.current) return
      launching.current = true
      play('launch')
      if (s.padTriggers) {
        // Résistance des gâchettes pendant le démarrage du jeu, relâchée quelques secondes plus tard.
        void dualSenseTrigger(0.8)
        setTimeout(() => void dualSenseTrigger(0), 6000)
      }
      void (async () => {
        try {
          // Jeu au clavier et à la souris : prévenir avant de le lancer (Fiche Steam, lue au besoin).
          const support = g.fiche?.controller ?? (await Promise.race([window.api.gameController(g.id).catch(() => null), wait(2500).then(() => null)]))
          if (support === 'none') {
            toast(`${displayName(g)} ne se joue pas à la manette : il faut un clavier et une souris.`, true)
            await wait(3500)
          }
          await run(window.api.launch(g.id), `${displayName(g)} est lancé`)
        } finally {
          launching.current = false
        }
      })()
    },
    [run, toast, state.running, play, s.padTriggers]
  )
  // Prise en charge des manettes lue dès qu'un jeu reste sélectionné, pour prévenir sans attendre au lancement.
  useEffect(() => {
    if (!game?.fiche || game.fiche.controller || !game.fiche.steamAppId) return
    const id = game.id
    const t = setTimeout(() => void window.api.gameController(id).catch(() => null), 1200)
    return () => clearTimeout(t)
  }, [game?.id, game?.fiche?.controller, game?.fiche?.steamAppId])
  const toggleFav = useCallback(
    (g: Game) => {
      play('select')
      void run(window.api.updateGame(g.id, { favorite: !g.favorite }), g.favorite ? 'Retiré des favoris' : 'Ajouté aux favoris')
    },
    [run, play]
  )

  /** Mode de manette réellement appliqué au jeu du panneau d'actions (après vérification des outils). */
  const [padPlan, setPadPlan] = useState<{ gameId: string; mode: ControllerMode; warning?: string } | null>(null)
  const panelGameId = panel ? game?.id : undefined
  const panelMode = game?.controllerMode
  useEffect(() => {
    if (!panelGameId) return
    let alive = true
    void window.api.controllerPlan(panelGameId).then(
      ({ plan }) => alive && setPadPlan({ gameId: panelGameId, mode: plan.mode, warning: plan.warnings[0] }),
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [panelGameId, panelMode])
  const setControllerMode = useCallback(
    (g: Game, mode: ControllerMode) => void run(window.api.updateGame(g.id, { controllerMode: mode === 'auto' ? undefined : mode })),
    [run]
  )

  /** Collections manuelles du jeu (cases à cocher) et « Nouvelle collection » : menu « … » et écran de la carte Collections. */
  const collectionItems: CollectionChoice[] = useMemo(() => {
    if (!game) return []
    const ids = game.collectionIds ?? []
    return [
      ...state.collections.filter((c) => !c.rules).map((c) => ({
        key: c.id,
        label: c.name,
        checked: ids.includes(c.id),
        alt: () => setKb({ purpose: 'renameColl', id: c.id, value: c.name, r: 1, c: 0 }),
        run: () => void run(window.api.updateGame(game.id, { collectionIds: ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id] }))
      })),
      { key: 'nouvelle', label: '+ Nouvelle collection', run: () => setKb({ purpose: 'newColl', value: '', r: 1, c: 0 }) }
    ]
  }, [game, state.collections, run])

  const panelItems: PanelItem[] = useMemo(() => {
    if (!game) return []
    if (panel?.collections) return [...collectionItems, { key: 'retour', label: 'Retour', run: () => setPanel({ index: PANEL_COLLECTIONS, collections: false }) }]
    return [
      { key: 'fav', label: game.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', run: () => toggleFav(game) },
      {
        key: 'coll',
        label: 'Collections',
        hint: state.collections.some((c) => !c.rules) ? `${game.collectionIds?.length ?? 0} / ${state.collections.filter((c) => !c.rules).length}` : 'Aucune',
        run: () => setPanel({ index: 0, collections: true })
      },
      // Jeu émulé : la manette se règle dans l'émulateur (pas de DS4Windows ni de Steam Input).
      ...(game.emulation ? [] : [{
        key: 'manette',
        label: 'Compatibilité manette',
        value: CONTROLLER_MODE_LABELS[game.controllerMode ?? 'auto'],
        hint: padPlan?.gameId === game.id && padPlan.mode !== (game.controllerMode ?? 'auto') ? `→ ${CONTROLLER_MODE_LABELS[padPlan.mode]}` : undefined,
        adjust: (step: number) => setControllerMode(game, cycle(CONTROLLER_MODES, game.controllerMode ?? 'auto', step)),
        run: () => setControllerMode(game, cycle(CONTROLLER_MODES, game.controllerMode ?? 'auto', 1))
      }]),
      {
        key: 'fiche',
        label: 'Voir la fiche complète',
        run: () => {
          setPanel(null)
          // Thème PS5 : la même vue que la carte « À propos du jeu », pas l'ancienne fiche à onglets.
          if (ps5) setCardView('about')
          else setFiche({ tab: 0, shot: 0 })
        }
      },
      { key: 'dossier', label: 'Ouvrir le dossier', run: () => void run(window.api.openFolder(game.folder)) },
      ...(game.missing || game.emulation
        ? []
        : [
            {
              key: 'desinstaller',
              label: panel?.confirm === 'desinstaller' ? 'Confirmer : désinstaller' : 'Désinstaller',
              hint: panel?.confirm === 'desinstaller' ? uninstallHow(game) : undefined,
              run: () => {
                if (state.running?.gameId === game.id) return toast('Ferme le jeu avant de le désinstaller', true)
                if (panel?.confirm !== 'desinstaller') return setPanel((p) => p && { ...p, confirm: 'desinstaller' })
                setPanel((p) => p && { ...p, confirm: undefined })
                void run(uninstallGame(game)).then((r) => r && toast(r.text, r.error))
              }
            }
          ])
    ]
  }, [game, panel?.collections, panel?.confirm, collectionItems, state.collections, state.running, run, toggleFav, padPlan, toast, ps5])

  const setting = (patch: Parameters<typeof window.api.updateSettings>[0]) => void run(window.api.updateSettings(patch))
  const audio = useAudioControls(tab === 'options', toast)
  const settingsCats = padSettings({ s, update: state.update, running: !!state.running, audio, setting, toast, openTest: () => setTest(true), onExit })
  /** Une commande dans les Paramètres, depuis la position actuelle ou celle qu'un clic vient de choisir. */
  const settingsDo = (a: PadAction, from: SettingsPos = settingsPos) => {
    const step = settingsInput(settingsCats, from, a)
    setSettingsPos(step.pos)
    if (step.sound) play(step.sound)
    if (step.leave) setTab('home')
    step.act?.()
  }
  const downloadCommand = async (id?: string, action?: DownloadAction) => {
    if (dlLock.current) return
    dlLock.current = true; setDlBusy(true); setDlConfirm(null)
    try {
      if (id && action) await run(window.api.downloadAction(id, action))
      else await run(window.api.downloadClearHistory())
      if (action === 'restart') { dlFocusId.current = undefined; setDlIndex(0) }
      await refreshDownloads()
    } finally { dlLock.current = false; setDlBusy(false) }
  }
  const selectedDownload = dlTasks[Math.min(dlIndex, Math.max(0, dlTasks.length - 1))]
  const primaryDownload = () => {
    if (!selectedDownload) return
    const primary = downloadPrimary(selectedDownload)
    if (primary) void downloadCommand(selectedDownload.id, primary.action)
    else if (selectedDownload.gameId) {
      const g = state.games.find(g => g.id === selectedDownload.gameId)
      if (g) launch(g)
    } else if (selectedDownload.status === 'completed') void downloadCommand(selectedDownload.id, 'show')
  }
  const stopDownload = () => {
    if (!selectedDownload || !canStopDownload(selectedDownload) || dlLock.current) return
    if (dlConfirm !== selectedDownload.id) setDlConfirm(selectedDownload.id)
    else void downloadCommand(selectedDownload.id, 'cancel')
  }
  useEffect(() => {
    const i = dlTasks.findIndex(t => t.id === dlFocusId.current)
    if (i >= 0) setDlIndex(i)
  }, [dlTasks])

  /* ---------- Menu rapide (bouton PS ou Xbox, ☰ maintenu) ---------- */
  const menuItems = usePadQuickMenu({
    menu,
    setMenu,
    runningGame,
    run,
    toast,
    onExit,
    openLottery: () => setLottery({ command: null }),
    openOptions: () => {
      setFiche(null)
      setStatsGameId(null)
      setTab('options')
    }
  })

  /* ---------- Clavier virtuel ---------- */
  const kbSubmit = useCallback(() => {
    if (!kb) return
    const value = kb.value.trim()
    setKb(null)
    if (kb.purpose === 'search') {
      setQuery(value)
      setLibIndex(0)
      setLibBar(null)
    } else if (kb.purpose === 'newColl' && value && game) {
      const ids = game.collectionIds ?? []
      void run(window.api.createCollection(value)).then((id) => {
        if (id) void run(window.api.updateGame(game.id, { collectionIds: [...ids, id] }), `Ajouté à « ${value} »`)
      })
    } else if (kb.purpose === 'renameColl' && value && kb.id) {
      void run(window.api.renameCollection(kb.id, value), 'Collection renommée')
    }
  }, [kb, game, run])
  const kbType = (text: string) => setKb((k) => k && { ...k, value: (k.value + text).slice(0, 40) })
  const kbErase = () => setKb((k) => k && { ...k, value: k.value.slice(0, -1) })

  /* ---------- Dispatch des commandes ---------- */
  const act = useCallback(
    (a: PadAction) => {
      lastInput.current = Date.now()
      // Économiseur d'écran : la première touche ne fait que le fermer.
      if (saver) return setSaver(false)
      // Confirmations en attente (effacer l'historique, télécharger) : toute autre touche les annule.
      if (a !== 'y') setDlClearArmed(false)
      if (a !== 'a') setDiscArmed(null)
      // Menu rapide : bouton PS / Xbox, ☰ maintenu ou touche M. Pas par-dessus un booster ou une carte agrandie.
      if (a === 'menu') {
        if (cardsModal) return
        play(menu ? 'back' : 'select')
        setKb(null)
        setPanel(null)
        setMenu(menu ? null : { index: 0, sub: 'main' })
        return
      }
      // Clavier virtuel
      if (kb) {
        if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
          play('move')
          const [r, c] = kbMove(kb.r, kb.c, a)
          setKb({ ...kb, r, c })
        } else if (a === 'a') {
          play('select')
          const key = KB_ROWS[kb.r][kb.c]
          if (key === 'Valider') kbSubmit()
          else if (key === 'Effacer') kbErase()
          else kbType(key === 'Espace' ? ' ' : key)
        } else if (a === 'x') {
          play('back')
          kbErase()
        } else if (a === 'y') kbType(' ')
        else if (a === 'start') {
          play('select')
          kbSubmit()
        } else if (a === 'b') {
          play('back')
          setKb(null)
        }
        return
      }
      // Menu rapide (par-dessus tout le reste, la loterie comprise)
      if (menu) {
        const items = menuItems
        // Centre de contrôle PS5 : les icônes se suivent de gauche à droite, la valeur se règle avec ↑ ↓.
        const across = ps5 && menu.sub === 'main'
        const [prev, next] = across ? ['left', 'right'] : ['up', 'down']
        if (a === prev || a === next) {
          play('move')
          setMenu({ ...menu, confirm: undefined, index: (menu.index + (a === next ? 1 : -1) + items.length) % items.length })
        } else if ((across ? a === 'up' || a === 'down' : a === 'left' || a === 'right') && items[menu.index]?.adjust) {
          sfx('move', s.padSounds, s.padSoundTheme)
          items[menu.index].adjust!(a === 'right' || a === 'up' ? 1 : -1)
        } else if (a === 'a') {
          play('select')
          items[menu.index]?.run()
        } else if (a === 'b') {
          play('back')
          if (menu.sub === 'power') setMenu({ index: powerIndex(runningGame), sub: 'main' })
          else setMenu(null)
        } else if (a === 'start') {
          play('back')
          setMenu(null)
        }
        return
      }
      // Loterie : toutes les touches lui reviennent (elle joue ses sons et annonce sa légende).
      if (lottery) {
        sendLottery(a)
        return
      }
      // Booster ou carte agrandie ouverts dans l'onglet Cartes : toutes les touches leur reviennent.
      if (cardsModal) {
        sendCards(a)
        return
      }
      if (a === 'start') {
        // ☰ (Options) : comme sur PS5 et Xbox, les actions du jeu choisi (☰ encore les referme) ; sans jeu choisi, le menu rapide.
        if (panel) {
          play('back')
          setPanel(null)
          return
        }
        const onLibraryTile = ps5 && tab === 'home' && ps5Focus.zone === 'tiles' && ps5Tile >= ps5Row.length
        const gameHere = !!game && !cardOpen && !storeOpen && !statsGame && (!!fiche || (tab === 'home' && !onLibraryTile) || (tab === 'library' && libBar == null))
        play('select')
        if (gameHere) setPanel({ index: 0, collections: false })
        else setMenu({ index: 0, sub: 'main' })
        return
      }
      // Panneau d'actions
      if (panel) {
        if (a === 'up' || a === 'down') {
          play('move')
          setPanel((p) => p && { ...p, confirm: undefined, index: (p.index + (a === 'down' ? 1 : -1) + panelItems.length) % panelItems.length })
        } else if ((a === 'left' || a === 'right') && panelItems[panel.index]?.adjust) {
          play('move')
          panelItems[panel.index].adjust!(a === 'right' ? 1 : -1)
        } else if (a === 'a') {
          play('select')
          panelItems[panel.index]?.run()
        } else if (a === 'x' && panelItems[panel.index]?.alt) {
          play('select')
          panelItems[panel.index].alt!()
        } else if (a === 'b' || a === 'y') {
          play('back')
          if (panel.collections) setPanel({ index: PANEL_COLLECTIONS, collections: false })
          else setPanel(null)
        }
        return
      }
      // Thème PS5 : écran d'une carte. Seul B en sort ; les autres touches ne servent qu'à lui (ni onglets, ni Jouer, ni Actions).
      if (cardOpen) {
        if (a === 'b') {
          play('back')
          setCardView(null)
        } else sendCardView(a)
        return
      }
      // Fiche d'un jeu de Découvrir : elle reçoit tout, Retour compris (il ferme d'abord la visionneuse ou le choix du fichier).
      if (storeOpen) {
        sendStore(a)
        return
      }
      // Fiche complète
      if (fiche && game) {
        const shots = game.fiche?.screenshots ?? []
        if (a === 'lb' || a === 'rb') {
          play('tab')
          setFiche({ tab: (fiche.tab + (a === 'rb' ? 1 : -1) + 3) % 3, shot: 0 })
          ficheBody.current?.scrollTo({ top: 0 })
        } else if (a === 'up' || a === 'down' || a === 'lt' || a === 'rt') {
          const step = a === 'up' || a === 'down' ? 220 : 700
          ficheBody.current?.scrollBy({ top: a === 'up' || a === 'lt' ? -step : step, behavior: 'smooth' })
        } else if ((a === 'left' || a === 'right') && fiche.tab === 1 && shots.length) {
          play('move')
          setFiche({ ...fiche, shot: (fiche.shot + (a === 'right' ? 1 : -1) + shots.length) % shots.length })
        } else if (a === 'a') launch(game)
        else if (a === 'x') toggleFav(game)
        else if (a === 'y') {
          play('select')
          setPanel({ index: 0, collections: false })
        } else if (a === 'b') {
          play('back')
          setFiche(null)
        }
        return
      }
      if (statsGame) {
        if (a === 'b') { play('back'); setStatsGameId(null) }
        else if (a === 'up' || a === 'down' || a === 'lt' || a === 'rt') statsBody.current?.scrollBy({ top: (a === 'up' || a === 'lt' ? -1 : 1) * (a === 'lt' || a === 'rt' ? 600 : 180), behavior: 'auto' })
        return
      }
      // Onglets
      if (a === 'lb' || a === 'rb') {
        play('tab')
        const i = tabs.findIndex(([t]) => t === tab)
        setTab(tabs[(i + (a === 'rb' ? 1 : -1) + tabs.length) % tabs.length][0])
        return
      }
      if (tab === 'cards') {
        sendCards(a)
        return
      }
      if (tab === 'options') {
        settingsDo(a)
        return
      }
      if (tab === 'discover' && discBar != null) {
        // Barre des filtres : tout, liste de souhaits, Solo / Multijoueur / Coop, puis les genres.
        if (a === 'left' || a === 'right') {
          play('move')
          setDiscBar(Math.max(0, Math.min(discChips.length - 1, discBar + (a === 'right' ? 1 : -1))))
        } else if (a === 'a' && discChips[discBar]) {
          play('select')
          setDiscFilter(discChips[discBar].key)
          setDiscIndex(0)
        } else if (a === 'down' || a === 'b') {
          // B redescend dans la grille, comme ↓ (un second B ramène à l'Accueil).
          play(a === 'b' ? 'back' : 'move')
          setDiscBar(null)
        }
        return
      }
      if (tab === 'discover') {
        const n = discItems.length
        const i = Math.min(discIndex, Math.max(0, n - 1))
        const item = discItems[i]
        const delta: Partial<Record<PadAction, number>> = { left: -1, right: 1, up: -cols, down: cols, lt: -cols * 3, rt: cols * 3 }
        if (a === 'up' && (i < cols || !n)) {
          // Depuis la première rangée, ↑ monte dans la barre des filtres, sur le filtre actuel.
          play('move')
          setDiscBar(Math.max(0, discChips.findIndex((c) => c.key === discFilter)))
        } else if (delta[a] != null && n) {
          play('move')
          setDiscIndex(Math.max(0, Math.min(n - 1, i + delta[a]!)))
        } else if (a === 'a' && item?.appId && ps5) {
          // Thème PS5 : la fiche du jeu (vidéos, captures, présentation, config), d'où il se télécharge.
          play('select')
          setStore(item)
        } else if (a === 'y' && item?.appId) {
          play('select')
          const on = (s.wishlist ?? []).includes(item.appId)
          void run(toggleWish(item.appId, s.wishlist ?? []), on ? 'Retiré de ta liste de souhaits' : 'Ajouté à ta liste de souhaits')
        } else if (a === 'a' && item?.appId) {
          play('select')
          const sources = sourcesOf(item)
          const single = sources.length === 1 && sources[0].direct ? sources[0] : undefined
          if (single && discArmed !== item.appId) {
            // Un téléchargement ne part pas sur un seul appui : A une seconde fois pour confirmer.
            setDiscArmed(item.appId)
            toast(`Appuie encore sur ${glyph('A', style)} pour télécharger ${item.name ?? item.title}`)
          } else if (single) {
            setDiscArmed(null)
            void run(window.api.downloadStart(single.id), `Téléchargement de ${item.name ?? item.title} lancé`).then(() => refreshDownloads())
          } else if (sources.length) toast('Plusieurs fichiers à choisir : lance ce téléchargement depuis le mode bureau', true)
          else if (item.free) void run(window.api.openSteam(item.appId, 'install'), 'Steam s’ouvre pour installer le jeu')
          else void run(window.api.openSteam(item.appId, 'store'))
        } else if (a === 'b') {
          play('back')
          setTab('home')
        }
        return
      }
      if (tab === 'downloads') {
        const n = dlTasks.length
        const i = Math.min(dlIndex, Math.max(0, n - 1))
        const t = dlTasks[i]
        if ((a === 'up' || a === 'down') && n) {
          play('move')
          setDlConfirm(null)
          const next = Math.max(0, Math.min(n - 1, i + (a === 'down' ? 1 : -1)))
          dlFocusId.current = dlTasks[next].id
          setDlIndex(next)
        } else if (a === 'a' && t) {
          play('select')
          primaryDownload()
        } else if (a === 'x' && t && canStopDownload(t)) {
          play('select'); stopDownload()
        } else if (a === 'y' && dlTasks.some(canClearDownloadHistory)) {
          // Effacer tout l'historique : Y une seconde fois pour confirmer.
          play('select')
          if (dlClearArmed) {
            setDlClearArmed(false)
            void downloadCommand()
          } else {
            setDlClearArmed(true)
            toast(`Appuie encore sur ${glyph('Y', style)} pour effacer l’historique des téléchargements`)
          }
        } else if (a === 'b') {
          play('back')
          if (dlConfirm) setDlConfirm(null)
          else setTab('home')
        }
        return
      }
      // Bibliothèque : barre de recherche et de filtres
      if (tab === 'library' && libBar != null) {
        if (a === 'left' || a === 'right') {
          play('move')
          setLibBar((libBar + (a === 'right' ? 1 : -1) + chips.length) % chips.length)
        } else if (a === 'down' && library.length) {
          play('move')
          setLibBar(null)
        } else if (a === 'a') {
          play('select')
          const chip = chips[libBar]
          if (chip.key === 'search') setKb({ purpose: 'search', value: query, r: 1, c: 0 })
          else {
            setFilter(chip.key)
            setLibIndex(0)
          }
        } else if (a === 'x' && query) {
          // X efface la recherche en cours.
          play('back')
          setQuery('')
        } else if (a === 'select') {
          play('tab')
          setLibSort((x) => cycle(SORTS.map(([k]) => k), x, 1))
        } else if (a === 'b') {
          // B redescend dans la grille (un second B ramène à l'Accueil).
          play('back')
          setLibBar(null)
        }
        return
      }
      if (tab === 'stats') {
        if ((a === 'left' || a === 'right' || a === 'up' || a === 'down') && tops.length) {
          play('move')
          setStatIndex(i => Math.max(0, Math.min(tops.length - 1, i + (a === 'right' || a === 'down' ? 1 : -1))))
        } else if ((a === 'x' || a === 'a') && game) { play('select'); setStatsGameId(game.id) }
        else if (a === 'b') { play('back'); setTab('home') }
        return
      }
      // Thème PS5 : rangée de tuiles, boutons Jouer et « … », cartes d'activité.
      if (ps5 && tab === 'home') {
        const step = ps5Step({ ...ps5Focus, tile: ps5Tile }, a, ps5Row.length + 1, ps5CardItems.length)
        if (step) {
          if (step.moved) play(a === 'b' ? 'back' : 'move')
          setPs5Focus(step.focus)
          if (step.command === 'launch' && game) launch(game)
          else if (step.command === 'more') {
            play('select')
            setPanel({ index: 0, collections: false })
          } else if (step.command === 'library') {
            play('tab')
            setTab('library')
          } else if (step.command === 'card') {
            play('select')
            ps5CardItems[step.focus.card]?.run()
          }
          return
        }
      }
      // Accueil et Bibliothèque : commandes communes sur le jeu sélectionné
      if (a === 'a' && game) return launch(game)
      if (a === 'x' && game) return toggleFav(game)
      if (a === 'y' && game) {
        play('select')
        return setPanel({ index: 0, collections: false })
      }
      if (a === 'b') {
        play('back')
        if (tab !== 'home') setTab('home')
        else toast(`Appuie sur ${glyph('Guide', style)} (ou maintiens ${glyph('☰', style)}) pour le menu`)
        return
      }
      if (tab === 'home' && current && !ps5) {
        const setCol = (c: number) => setRowCols((m) => ({ ...m, [current.id]: Math.max(0, Math.min(current.games.length - 1, c)) }))
        const moves: Partial<Record<PadAction, () => void>> = {
          left: () => setCol(homeCol - 1),
          right: () => setCol(homeCol + 1),
          up: () => setRow((r) => Math.max(0, r - 1)),
          down: () => setRow((r) => Math.min(rows.length - 1, r + 1)),
          lt: () => setCol(homeCol - 6),
          rt: () => setCol(homeCol + 6)
        }
        if (moves[a]) {
          play('move')
          moves[a]!()
        }
        return
      }
      if (tab === 'library') {
        if (a === 'select') {
          play('tab')
          setLibSort((x) => cycle(SORTS.map(([k]) => k), x, 1))
          setLibIndex(0)
          return
        }
        if (!library.length) {
          if (a === 'up') setLibBar(0)
          return
        }
        const clamp = (i: number) => Math.max(0, Math.min(library.length - 1, i))
        const i = Math.min(libIndex, library.length - 1)
        if (a === 'lt' || a === 'rt') {
          // Saut à la lettre précédente / suivante. Hors du tri par nom, la liste passe d'abord en A → Z
          // (en le disant), en partant du jeu choisi.
          const list = libSort === 'az' ? library : [...library].sort(byName)
          const from = Math.max(0, list.indexOf(library[i]))
          const here = letterOf(list[from])
          let j = from
          if (a === 'rt') while (j < list.length - 1 && letterOf(list[j]) === here) j++
          else {
            while (j > 0 && letterOf(list[j - 1]) === here) j--
            if (j > 0) {
              j--
              const prev = letterOf(list[j])
              while (j > 0 && letterOf(list[j - 1]) === prev) j--
            }
          }
          if (libSort !== 'az') {
            setLibSort('az')
            toast('Bibliothèque triée par nom pour aller de lettre en lettre')
          }
          play('tab')
          setLibIndex(j)
          setLetterFlash({ l: letterOf(list[j]), n: Date.now() })
          return
        }
        if (a === 'up' && i < cols) {
          // Depuis la première rangée, ↑ monte dans la barre de filtres.
          play('move')
          setLibBar(Math.max(0, chips.findIndex((c) => c.key === filter)))
          return
        }
        const delta: Partial<Record<PadAction, number>> = { left: -1, right: 1, up: -cols, down: cols }
        if (delta[a] != null) {
          play('move')
          setLibIndex(clamp(i + delta[a]!))
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saver, kb, kbSubmit, menu, dlClearArmed, discArmed, menuItems, panel, panelItems, fiche, cardOpen, storeOpen, discBar, discChips, discFilter, tab, settingsCats, settingsPos, statsGame, libBar, chips, filter, query, game, launch, toggleFav, current, homeCol, rows.length, library, libIndex, libSort, cols, tops.length, toast, play, style, state.games, runningGame, lottery, discItems, discIndex, dlTasks, dlIndex, dlConfirm, s.wishlist, sourcesOf, cardsModal, tabs, ps5, ps5Focus, ps5Tile, ps5Row.length, ps5CardItems]
  )

  const actRef = useRef(act)
  actRef.current = act
  const connected = useGamepad(act, !test)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (test) return
      lastInput.current = Date.now()
      // Clavier physique dans le clavier virtuel : on écrit directement.
      if (kb && !e.ctrlKey && !e.altKey) {
        if (e.key.length === 1) {
          e.preventDefault()
          return kbType(e.key)
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          return kbErase()
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          return kbSubmit()
        }
      }
      const a = keyToAction(e)
      if (!a) return
      e.preventDefault()
      act(a)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [act, kb, kbSubmit, test])

  // Bouton PS / Xbox : ouvre ou ferme le menu rapide (comme ☰ maintenu).
  useEffect(() => {
    const onGuide = () => {
      if (!takeGuide()) return
      actRef.current('menu')
    }
    window.addEventListener('appjeux-guide', onGuide)
    return () => window.removeEventListener('appjeux-guide', onGuide)
  }, [])

  // Fin de partie : retour sur l'Accueil, le jeu en tête de « Reprendre ». Le bilan est le popup commun
  // (components/Popups.tsx), piloté à la manette.
  useEffect(
    () =>
      window.api.onSessionEnded(() => {
        lastInput.current = Date.now()
        setSaver(false)
        setFiche(null)
        setCardView(null)
        setStore(null)
        setPanel(null)
        setMenu(null)
        setKb(null)
        setTab('home')
        setRow(0)
        setRowCols((m) => ({ ...m, recents: 0 }))
        setPs5Focus(PS5_HOME)
      }),
    []
  )
  // Popup arrivé pendant l'économiseur d'écran : il est réveillé pour que le popup soit vu.
  useEffect(
    () =>
      window.api.onPopup(() => {
        lastInput.current = Date.now()
        setSaver(false)
      }),
    []
  )

  // Économiseur d'écran après un moment sans rien toucher (jamais pendant une partie).
  useEffect(() => {
    if (!s.padScreensaver || state.running || test) return
    const t = setInterval(() => {
      if (Date.now() - lastInput.current > s.padScreensaver * 60_000) setSaver(true)
    }, 5000)
    return () => clearInterval(t)
  }, [s.padScreensaver, state.running, test])
  useEffect(() => {
    const wake = () => {
      lastInput.current = Date.now()
      setSaver(false)
    }
    window.addEventListener('mousemove', wake)
    window.addEventListener('mousedown', wake)
    return () => {
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('mousedown', wake)
    }
  }, [])

  // Paramètres : la ligne choisie reste visible ; changer d'onglet referme la liste de choix.
  useEffect(() => {
    document.querySelector('.bp-settings .focus')?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }, [settingsPos, tab])
  useEffect(() => setSettingsPos((p) => (p.choice == null ? p : { ...p, choice: null })), [tab])
  useEffect(() => { if (tab === 'downloads') document.querySelector('.bp-download.focus')?.scrollIntoView({ block: 'nearest', behavior: 'auto' }) }, [dlIndex, tab])
  // Panneau d'actions (Y) : il défile avec la sélection, jusqu'aux dernières actions.
  useEffect(() => {
    if (panel) document.querySelector('.bp-details .bp-action.focus')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [panel?.index, panel?.collections])

  /* ---------- Batterie ---------- */
  const battery = usePadBattery(connected)
  const warned = useRef(false)
  useEffect(() => {
    const low = !!battery && !battery.wired && !battery.charging && (battery.pct ?? 100) <= 15
    if (low && !warned.current) toast(`Batterie de la manette faible (${battery!.pct} %) : pense à la recharger`, true)
    warned.current = low
  }, [battery?.pct, battery?.charging])

  /* ---------- Horloge et session en cours ---------- */
  const [now, setNow] = useState(() => Date.now())
  const shown = useAppVisible()
  useEffect(() => {
    // Fenêtre cachée pendant la partie : pas de rafraîchissement de tout le mode manette chaque seconde.
    if (!shown) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), state.running ? 1000 : 15000)
    return () => clearInterval(t)
  }, [state.running, shown])
  const elapsed = state.running ? Math.floor((now - state.running.startedAt) / 1000) : 0
  const hms = `${Math.floor(elapsed / 3600)}:${String(Math.floor((elapsed % 3600) / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`
  const clock = new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

  const settledId = useSettled(game?.id, 900)
  const [backdropGame, setBackdropGame] = useState<Game>()
  useEffect(() => {
    if (!backgroundAllowed) { setBackdropGame(undefined); return }
    const timer = setTimeout(() => setBackdropGame(game), 180)
    return () => clearTimeout(timer)
  }, [game, backgroundAllowed])
  const backdrop = useHero(backdropGame, !!backdropGame && settledId === backdropGame.id)
  const bg = backdropGame && backgroundAllowed ? backdrop : undefined

  /* ---------- Légende contextuelle ---------- */
  const discItem = tab === 'discover' && !fiche && discBar == null ? discItems[Math.min(discIndex, discItems.length - 1)] : undefined
  const legend = padLegend({
    keyboard: !!kb,
    cards: tab === 'cards' && !fiche ? cardsLegend : undefined,
    overlay: !!(menu || panel),
    fiche,
    cardScreen: lottery ? lotteryLegend : cardOpen ? cardViewLegend : storeOpen ? storeLegend : undefined,
    tab,
    adjustable: !!((menu && menuItems[menu.index]?.adjust) || (panel && panelItems[panel.index]?.adjust)),
    renamable: !!(panel && panelItems[panel.index]?.alt),
    libBar,
    libBarSearch: libBar != null && chips[libBar]?.key === 'search',
    query,
    sortLabel: SORTS.find(([k]) => k === libSort)![1],
    running: state.running?.gameId === game?.id,
    favorite: !!game?.favorite,
    statsDetail: !!statsGame,
    settingsAction: tab === 'options' ? settingsAction(settingsCats, settingsPos) : undefined,
    settingsInside: settingsPos.open || settingsPos.choice != null,
    settingsSlider: tab === 'options' && settingsPos.choice == null && !!settingRow(settingsCats, settingsPos)?.slider,
    downloadPrimary: selectedDownload ? downloadPrimary(selectedDownload)?.label ?? (selectedDownload.gameId ? 'Jouer' : selectedDownload.status === 'completed' ? 'Afficher le fichier' : undefined) : undefined,
    downloadStop: !!selectedDownload && canStopDownload(selectedDownload), downloadHistory: dlTasks.some(canClearDownloadHistory), downloadHistoryConfirm: dlClearArmed,
    ps5Home: ps5 && tab === 'home' && !fiche && state.games.length ? (ps5Focus.zone === 'tiles' && ps5Tile >= ps5Row.length ? 'library' : ps5Focus.zone) : undefined,
    controlCenter: ps5 && menu?.sub === 'main',
    discoverPrimary: discItem ? (ps5 ? 'Voir la fiche' : sourcesOf(discItem).length ? 'Télécharger' : discItem.free ? 'Installer avec Steam' : 'Voir sur Steam') : undefined,
    discoverWished: !!discItem?.appId && (s.wishlist ?? []).includes(discItem.appId),
    discoverConfirm: !!discItem?.appId && discArmed === discItem.appId,
    discoverBar: tab === 'discover' && discBar != null
  })
  if (menu?.sub === 'main') ps5Bar.current = menuItems

  return createPortal(
    <div className={'bp' + (style === 'ps' ? ' ps' : '') + (ps5 ? ' theme-ps5' : '') + (cardOpen || storeOpen ? ' card-open' : '')} role="application" aria-label="Mode manette">
      {bg && <img decoding="async" key={bg} className="bp-bg" src={bg} alt="" />}
      {game && backdropGame?.id === game.id && trailer && bg && !game.fiche?.animated?.hero && <HeroVideo key={trailer.hls} trailer={trailer} controls={false} />}
      <div className={'bp-shade' + (tab !== 'home' ? ' strong' : '')} />

      <header className="bp-top">
        <span className="bp-brand">
          <img className="brand-mark" src={logo} alt="" draggable={false} />
          AppJeux
        </span>
        <nav className="bp-tabs" aria-label="Onglets">
          <i className="pad-btn lr">{glyph('LB', style)}</i>
          {tabs.map(([k, label]) => (
            <button key={k} className={'bp-tab' + (tab === k ? ' on' : '') + (['downloads', 'stats', 'options'].includes(k) ? ' icon-only' : '')} aria-label={label} aria-current={tab === k ? 'page' : undefined} title={label} onClick={() => { play('tab'); setStatsGameId(null); setPanel(null); setFiche(null); setTab(k) }}>
              {k === 'downloads' ? <Icon name="download" size={24} /> : k === 'stats' ? <Icon name="chart" size={24} /> : k === 'options' ? <Icon name="settings" size={24} /> : label}
            </button>
          ))}
          <i className="pad-btn lr">{glyph('RB', style)}</i>
        </nav>
        {battery && <BatteryBadge b={battery} />}
        <span className={'bp-pad' + (connected || battery ? ' on' : '')}>
          <Icon name="gamepad" size={20} /> {connected || battery ? (style === 'ps' ? 'DualSense' : 'Manette') : 'Clavier'}
        </span>
        <span className="bp-clock">{clock}</span>
      </header>

      {runningGame && !panel && (
        <div className="bp-running">
          <span className="dot" /> {displayName(runningGame)} <b>{hms}</b>
        </div>
      )}

      {fiche && game && <FicheView game={game} tab={fiche.tab} shot={fiche.shot} bodyRef={ficheBody} style={style} />}

      {!fiche && tab === 'home' &&
        (ps5 ? (
          <Ps5Home row={ps5Row} total={state.games.length} focus={{ ...ps5Focus, tile: ps5Tile }} cards={ps5CardItems} ready={ps5Ready} running={!!game && state.running?.gameId === game.id} />
        ) : (
          <PadHome game={game} rows={rows} row={row} rowCols={rowCols} style={style} running={state.running?.gameId === game?.id} />
        ))}

      {cardOpen && cardView && game && (
        <Ps5CardScreen kind={cardView} game={game} serie={ps5Collection} collections={collectionItems} command={cardViewCmd} onLegend={setCardViewLegend} play={play} />
      )}

      {!fiche && tab === 'library' && (
        <LibraryGrid
          games={library}
          index={Math.min(libIndex, library.length - 1)}
          gridFocus={libBar == null}
          cols={cols}
          sort={SORTS.find(([k]) => k === libSort)![1]}
          chips={chips}
          bar={libBar}
          filter={filter}
          query={liveQuery}
          letter={letterFlash}
          square={ps5}
        />
      )}

      {!fiche && tab === 'discover' && (
        <PadDiscoverGrid
          items={discItems}
          index={Math.min(discIndex, Math.max(0, discItems.length - 1))}
          cols={cols}
          cardW={GRID_W}
          rowH={GRID_ROW}
          filter={discFilter}
          chips={discChips}
          bar={discBar}
          wishlist={s.wishlist ?? []}
        />
      )}

      {storeOpen && store && (
        <Ps5StoreScreen
          key={store.appId}
          item={store}
          wished={!!store.appId && (s.wishlist ?? []).includes(store.appId)}
          command={storeCmd}
          onLegend={setStoreLegend}
          onWish={() => {
            const on = (s.wishlist ?? []).includes(store.appId!)
            void run(toggleWish(store.appId!, s.wishlist ?? []), on ? 'Retiré de ta liste de souhaits' : 'Ajouté à ta liste de souhaits')
          }}
          onDownloads={() => {
            setStore(null)
            setTab('downloads')
          }}
          onClose={() => setStore(null)}
          play={play}
        />
      )}

      {!fiche && tab === 'cards' && <PadCards command={cardsCmd} onExit={() => setTab('home')} onModal={setCardsModal} onLegend={setCardsLegend} play={play} />}
      {!fiche && tab === 'downloads' && <PadDownloads tasks={dlTasks} index={Math.min(dlIndex, Math.max(0, dlTasks.length - 1))} confirm={dlConfirm === selectedDownload?.id} busy={dlBusy} style={style} onSelect={i => { dlFocusId.current = dlTasks[i].id; setDlIndex(i); setDlConfirm(null) }} />}

      {!fiche && !statsGame && tab === 'stats' && <StatsView games={state.games} index={Math.min(statIndex, tops.length - 1)} onDetails={(g, i) => { setStatIndex(i); setStatsGameId(g.id) }} />}
      {statsGame && <PadGameStats game={statsGame} bodyRef={statsBody} onClose={() => setStatsGameId(null)} />}

      {!fiche && tab === 'options' && <PadSettingsView cats={settingsCats} pos={settingsPos} onPos={(next, press) => (press ? settingsDo('a', next) : setSettingsPos(next))} />}

      {panel && game && (ps5 ? <Ps5OptionsMenu game={game} items={panelItems} index={panel.index} sub={panel.collections} /> : <ActionPanel game={game} items={panelItems} index={panel.index} sub={panel.collections} />)}

      {menu && ps5 && (
        <Ps5ControlCenter
          bar={ps5Bar.current}
          barIndex={menu.sub === 'main' ? Math.min(menu.index, menuItems.length - 1) : powerIndex(runningGame)}
          items={menuItems}
          index={Math.min(menu.index, menuItems.length - 1)}
          sub={menu.sub}
          running={runningGame ? { game: runningGame, hms } : undefined}
          clock={clock}
          battery={battery}
        />
      )}

      {menu && !ps5 && (
        <QuickMenu
          items={menuItems}
          index={Math.min(menu.index, menuItems.length - 1)}
          title={menu.sub === 'power' ? 'Alimentation' : undefined}
          running={runningGame ? { game: runningGame, hms } : undefined}
          clock={clock}
          battery={battery}
        />
      )}

      {kb && (
        <VirtualKeyboard
          title={kb.purpose === 'search' ? 'Rechercher un jeu' : kb.purpose === 'newColl' ? 'Nom de la nouvelle collection' : 'Renommer la collection'}
          value={kb.value}
          r={kb.r}
          c={kb.c}
          style={style}
        />
      )}

      {test && <PadTest style={style} deadzone={s.padDeadzone} onExit={() => setTest(false)} />}

      {lottery && (
        <PadLottery
          games={lotteryGames}
          command={lottery.command}
          onLegend={setLotteryLegend}
          play={play}
          onClose={() => setLottery(null)}
          onPlay={(g) => {
            setLottery(null)
            launch(g)
          }}
          onOpen={(g) => {
            // Fiche du jeu tiré : l'écran « À propos du jeu » en PS5, la fiche à onglets sinon, depuis la Bibliothèque.
            setLottery(null)
            pinNext.current = g.id
            setPinnedId(g.id)
            if (tab !== 'home' && tab !== 'library') setTab('library')
            if (ps5) setCardView('about')
            else setFiche({ tab: 0, shot: 0 })
          }}
        />
      )}


      <footer className="bp-legend">
        {legend.map(([cls, key, label]) => (
          <span key={key + label}>
            <PadBtn k={cls} label={key} style={style} /> {label}
          </span>
        ))}
      </footer>

      {saver && <Screensaver games={state.games} />}
    </div>,
    document.body
  )
}
