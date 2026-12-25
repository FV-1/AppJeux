// Mode manette : interface plein écran pensée pour le canapé (façon Big Picture).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { displayName } from '../lib/format'
import { glyph, haptic, keyToAction, takeGuide, useGamepad, usePadStyle, type PadAction } from '../lib/gamepad'
import { sfx, type Sfx } from '../lib/sfx'
import { HeroVideo } from '../components/Media'
import { Icon } from '../components/Icon'
import logo from '../assets/logo.svg'
import { BatteryBadge, PadBtn, PadTest, QuickMenu, Screensaver, StatsView, topGames, usePadBattery, VirtualKeyboard, type MenuItem } from '../components/PadExtras'
import { PadDiscoverGrid, PadDownloads } from '../components/PadTabs'
import { Ps5StoreScreen } from '../components/Ps5StoreScreen'
import { PadLottery, type PadLotteryCommand } from '../components/PadLottery'
import { GRID_W, GRID_ROW, LibraryGrid, ActionPanel, FicheView } from '../components/PadViews'
import { PadHome } from '../components/PadHome'
import { padSettings, PadSettingsView } from '../components/PadOptions'
import { SETTINGS_START, settingRow, settingsAction, settingsInput, type SettingsPos } from '../lib/padSettings'
import { PadGameStats } from '../components/PadGameStats'
import { useCols, useFocusTrailer, useGameTrailers, useLowBattery, usePadBackdrop, usePadLight, usePadSaver, useSessionClock } from '../lib/padHooks'
import { padLegend, type LegendItem } from '../lib/padLegend'
import { PadCards, type PadCardsCommand } from '../components/PadCards'
import { powerIndex, useAudioControls, usePadQuickMenu, type QuickMenuState } from '../lib/padQuickMenu'
import { PS5_HOME, ps5Step } from '../lib/ps5Home'
import { ps5Cards, Ps5ControlCenter, Ps5Home, Ps5OptionsMenu } from '../components/PadPs5'
import { Ps5CardScreen, type Ps5CardCommand, type Ps5CardKind } from '../components/Ps5CardScreen'
import { useCardsAlbum } from '../lib/cards'
import { usePadDiscoverTab } from '../lib/padDiscover'
import { usePadDownloadsTab } from '../lib/padDownloads'
import { usePadLaunch, usePadPanel, type PadPanel } from '../lib/padGame'
import { usePadKeyboard } from '../lib/padKeyboard'
import { usePadLibrary } from '../lib/padLibrary'
import { usePadRows, usePs5Tiles } from '../lib/padRows'
import type { PadTools } from '../lib/padTools'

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

  const tools: PadTools = { run, toast, play, style }

  /* ---------- Navigation ---------- */
  const [tab, setTab] = useState<Tab>('home')
  const toHome = () => setTab('home')
  const cols = useCols()
  const keyboard = usePadKeyboard(play)
  const { kb } = keyboard
  const home = usePadRows(state.games, state.collections, play)
  const tiles = usePs5Tiles(state.games)
  const library = usePadLibrary({
    games: state.games,
    collections: state.collections,
    typing: kb?.purpose === 'search' ? kb.value : undefined,
    cols,
    openSearch: (query) => keyboard.open('search', query),
    play,
    toast
  })
  const discover = usePadDiscoverTab({ active: tab === 'discover', ps5, cols, wishlist: s.wishlist ?? [], leave: toHome, ...tools })
  const storeOpen = !!discover.store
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

  const [statIndex, setStatIndex] = useState(0)
  const [statsGameId, setStatsGameId] = useState<string | null>(null)
  const statsGame = state.games.find(g => g.id === statsGameId)
  const statsBody = useRef<HTMLDivElement>(null)
  /** Paramètres : catégorie, rubrique, réglage et liste de choix ouverte. */
  const [settingsPos, setSettingsPos] = useState<SettingsPos>(SETTINGS_START)
  const [panel, setPanel] = useState<PadPanel | null>(null)
  const [menu, setMenu] = useState<QuickMenuState | null>(() => (takeGuide() ? { index: 0, sub: 'main' } : null))
  /** Fiche complète ouverte dans le mode manette : onglet et capture affichée. */
  const [fiche, setFiche] = useState<{ tab: number; shot: number } | null>(null)
  /** Thème PS5 : écran plein d'une carte d'activité du jeu, quitté seulement par Retour. */
  const [cardView, setCardView] = useState<Ps5CardKind | null>(null)
  const [cardViewCmd, setCardViewCmd] = useState<Ps5CardCommand | null>(null)
  const [cardViewLegend, setCardViewLegend] = useState<LegendItem[]>([])
  const sendCardView = (key: PadAction) => setCardViewCmd((c) => ({ key, n: (c?.n ?? 0) + 1 }))
  const [test, setTest] = useState(false)
  const ficheBody = useRef<HTMLDivElement>(null)
  const { saver, wake } = usePadSaver(s.padScreensaver, !!state.running || test)

  const tops = useMemo(() => topGames(state.games), [state.games])
  const positional: Game | undefined =
    tab === 'home'
      ? ps5
        ? tiles.row[tiles.focus.tile]
        : home.game
      : tab === 'library'
        ? library.games[library.index]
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

  usePadLight(game?.id, s.padLightbar, s.accent)

  /* ---------- Actions sur un jeu ---------- */
  const { launch, toggleFav } = usePadLaunch({ game, running: state.running, triggers: s.padTriggers, run, toast, play })
  // Fiche complète : l'écran « À propos du jeu » en thème PS5, la fiche à onglets sinon.
  const openFiche = useCallback(() => {
    if (ps5) setCardView('about')
    else setFiche({ tab: 0, shot: 0 })
  }, [ps5])
  const actions = usePadPanel({
    state,
    game,
    panel,
    setPanel,
    toggleFav,
    openFiche,
    nameCollection: (c) => (c ? keyboard.open('renameColl', c.name, c.id) : keyboard.open('newColl')),
    run,
    toast,
    play
  })
  const downloads = usePadDownloadsTab({ active: tab === 'downloads', games: state.games, launch, leave: toHome, ...tools })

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

  /** Texte validé au clavier virtuel. */
  const submitText = () => {
    if (!kb) return
    const value = kb.value.trim()
    keyboard.close()
    if (kb.purpose === 'search') library.search(value)
    else if (kb.purpose === 'newColl' && value && game) {
      const ids = game.collectionIds ?? []
      void run(window.api.createCollection(value)).then((id) => {
        if (id) void run(window.api.updateGame(game.id, { collectionIds: [...ids, id] }), `Ajouté à « ${value} »`)
      })
    } else if (kb.purpose === 'renameColl' && value && kb.id) {
      void run(window.api.renameCollection(kb.id, value), 'Collection renommée')
    }
  }

  /* ---------- Dispatch des commandes ---------- */
  const act = (a: PadAction) => {
    // Économiseur d'écran : la première touche ne fait que le fermer.
    wake()
    if (saver) return
    // Confirmations en attente (effacer l'historique, télécharger) : toute autre touche les annule.
    downloads.disarm(a)
    discover.disarm(a)
    // Menu rapide : bouton PS / Xbox, ☰ maintenu ou touche M. Pas par-dessus un booster ou une carte agrandie.
    if (a === 'menu') {
      if (cardsModal) return
      play(menu ? 'back' : 'select')
      keyboard.close()
      setPanel(null)
      setMenu(menu ? null : { index: 0, sub: 'main' })
      return
    }
    if (kb) return keyboard.input(a, submitText)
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
      const onLibraryTile = ps5 && tab === 'home' && tiles.onLibraryTile
      const gameHere = !!game && !cardOpen && !storeOpen && !statsGame && (!!fiche || (tab === 'home' && !onLibraryTile) || (tab === 'library' && library.bar == null))
      play('select')
      if (gameHere) setPanel({ index: 0, collections: false })
      else setMenu({ index: 0, sub: 'main' })
      return
    }
    if (panel) return actions.input(a)
    // Thème PS5 : écran d'une carte. Seul B en sort ; les autres touches ne servent qu'à lui (ni onglets, ni Jouer, ni Actions).
    if (cardOpen) {
      if (a === 'b') {
        play('back')
        setCardView(null)
      } else sendCardView(a)
      return
    }
    // Fiche d'un jeu de Découvrir : elle reçoit tout, Retour compris (il ferme d'abord la visionneuse ou le choix du fichier).
    if (storeOpen) return discover.sendStore(a)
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
    if (tab === 'discover') return discover.input(a)
    if (tab === 'downloads') return downloads.input(a)
    if (tab === 'library' && library.bar != null) return library.barInput(a)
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
      const step = ps5Step(tiles.focus, a, tiles.row.length + 1, ps5CardItems.length)
      if (step) {
        if (step.moved) play(a === 'b' ? 'back' : 'move')
        tiles.setFocus(step.focus)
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
    if (tab === 'home' && !ps5) home.input(a)
    else if (tab === 'library') library.gridInput(a)
  }

  const connected = useGamepad(act, !test)
  const onKey = (e: KeyboardEvent) => {
    if (test) return
    wake()
    // Clavier physique dans le clavier virtuel : on écrit directement.
    if (kb && !e.ctrlKey && !e.altKey) {
      const write = e.key.length === 1 ? () => keyboard.type(e.key) : e.key === 'Backspace' ? keyboard.erase : e.key === 'Enter' ? submitText : undefined
      if (write) {
        e.preventDefault()
        return write()
      }
    }
    const a = keyToAction(e)
    if (!a) return
    e.preventDefault()
    act(a)
  }
  // Écouteurs branchés une seule fois : ils appellent toujours la version du dernier rendu.
  const latest = useRef({ act, onKey })
  latest.current = { act, onKey }
  useEffect(() => {
    const on = (e: KeyboardEvent) => latest.current.onKey(e)
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  // Bouton PS / Xbox : ouvre ou ferme le menu rapide (comme ☰ maintenu).
  useEffect(() => {
    const onGuide = () => {
      if (!takeGuide()) return
      latest.current.act('menu')
    }
    window.addEventListener('appjeux-guide', onGuide)
    return () => window.removeEventListener('appjeux-guide', onGuide)
  }, [])

  // Fin de partie : retour sur l'Accueil, le jeu en tête de « Reprendre ». Le bilan est le popup commun
  // (components/Popups.tsx), piloté à la manette.
  useEffect(
    () =>
      window.api.onSessionEnded(() => {
        setFiche(null)
        setCardView(null)
        discover.closeStore()
        setPanel(null)
        setMenu(null)
        keyboard.close()
        setTab('home')
        home.reset()
        tiles.setFocus(PS5_HOME)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )
  // Paramètres : la ligne choisie reste visible ; changer d'onglet referme la liste de choix.
  useEffect(() => {
    document.querySelector('.bp-settings .focus')?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }, [settingsPos, tab])
  useEffect(() => setSettingsPos((p) => (p.choice == null ? p : { ...p, choice: null })), [tab])

  /* ---------- Batterie, horloge et fond ---------- */
  const battery = usePadBattery(connected)
  useLowBattery(battery, toast)
  const { clock, hms } = useSessionClock(state.running)
  const { bg, ready: bgReady } = usePadBackdrop(game, backgroundAllowed)

  /* ---------- Légende contextuelle ---------- */
  const legend = padLegend({
    keyboard: !!kb,
    cards: tab === 'cards' && !fiche ? cardsLegend : undefined,
    overlay: !!(menu || panel),
    fiche,
    cardScreen: lottery ? lotteryLegend : cardOpen ? cardViewLegend : storeOpen ? discover.storeLegend : undefined,
    tab,
    adjustable: !!((menu && menuItems[menu.index]?.adjust) || (panel && actions.items[panel.index]?.adjust)),
    renamable: !!(panel && actions.items[panel.index]?.alt),
    libBar: library.bar,
    libBarSearch: library.bar != null && library.chips[library.bar]?.key === 'search',
    query: library.query,
    sortLabel: library.sortLabel,
    running: state.running?.gameId === game?.id,
    favorite: !!game?.favorite,
    statsDetail: !!statsGame,
    settingsAction: tab === 'options' ? settingsAction(settingsCats, settingsPos) : undefined,
    settingsInside: settingsPos.open || settingsPos.choice != null,
    settingsSlider: tab === 'options' && settingsPos.choice == null && !!settingRow(settingsCats, settingsPos)?.slider,
    ...downloads.legend,
    ...(fiche ? {} : discover.legend),
    ps5Home: ps5 && tab === 'home' && !fiche && state.games.length ? (tiles.onLibraryTile ? 'library' : tiles.focus.zone) : undefined,
    controlCenter: ps5 && menu?.sub === 'main'
  })
  if (menu?.sub === 'main') ps5Bar.current = menuItems

  return createPortal(
    <div className={'bp' + (style === 'ps' ? ' ps' : '') + (ps5 ? ' theme-ps5' : '') + (cardOpen || storeOpen ? ' card-open' : '')} role="application" aria-label="Mode manette">
      {bg && <img decoding="async" key={bg} className="bp-bg" src={bg} alt="" />}
      {game && bgReady && trailer && bg && !game.fiche?.animated?.hero && <HeroVideo key={trailer.hls} trailer={trailer} controls={false} />}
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
          <Ps5Home row={tiles.row} total={state.games.length} focus={tiles.focus} cards={ps5CardItems} ready={ps5Ready} running={!!game && state.running?.gameId === game.id} />
        ) : (
          <PadHome game={game} rows={home.rows} row={home.row} rowCols={home.rowCols} style={style} running={state.running?.gameId === game?.id} />
        ))}

      {cardOpen && cardView && game && (
        <Ps5CardScreen kind={cardView} game={game} serie={ps5Collection} collections={actions.collectionItems} command={cardViewCmd} onLegend={setCardViewLegend} play={play} />
      )}

      {!fiche && tab === 'library' && (
        <LibraryGrid
          games={library.games}
          index={library.index}
          gridFocus={library.bar == null}
          cols={cols}
          sort={library.sortLabel}
          chips={library.chips}
          bar={library.bar}
          filter={library.filter}
          query={library.liveQuery}
          letter={library.letter}
          square={ps5}
        />
      )}

      {!fiche && tab === 'discover' && (
        <PadDiscoverGrid
          items={discover.items}
          index={discover.index}
          cols={cols}
          cardW={GRID_W}
          rowH={GRID_ROW}
          filter={discover.filter}
          chips={discover.chips}
          bar={discover.bar}
          wishlist={s.wishlist ?? []}
        />
      )}

      {discover.store && (
        <Ps5StoreScreen
          key={discover.store.appId}
          item={discover.store}
          wished={!!discover.store.appId && (s.wishlist ?? []).includes(discover.store.appId)}
          command={discover.storeCommand}
          onLegend={discover.setStoreLegend}
          onWish={() => discover.wish(discover.store!.appId!)}
          onDownloads={() => {
            discover.closeStore()
            setTab('downloads')
          }}
          onClose={discover.closeStore}
          play={play}
        />
      )}

      {!fiche && tab === 'cards' && <PadCards command={cardsCmd} onExit={() => setTab('home')} onModal={setCardsModal} onLegend={setCardsLegend} play={play} />}
      {!fiche && tab === 'downloads' && <PadDownloads tasks={downloads.tasks} index={downloads.index} confirm={downloads.confirming} busy={downloads.busy} style={style} onSelect={downloads.select} />}

      {!fiche && !statsGame && tab === 'stats' && <StatsView games={state.games} index={Math.min(statIndex, tops.length - 1)} onDetails={(g, i) => { setStatIndex(i); setStatsGameId(g.id) }} />}
      {statsGame && <PadGameStats game={statsGame} bodyRef={statsBody} onClose={() => setStatsGameId(null)} />}

      {!fiche && tab === 'options' && <PadSettingsView cats={settingsCats} pos={settingsPos} onPos={(next, press) => (press ? settingsDo('a', next) : setSettingsPos(next))} />}

      {panel && game && (ps5 ? <Ps5OptionsMenu game={game} items={actions.items} index={panel.index} sub={panel.collections} /> : <ActionPanel game={game} items={actions.items} index={panel.index} sub={panel.collections} />)}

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
            // Fiche du jeu tiré, ouverte depuis la Bibliothèque.
            setLottery(null)
            pinNext.current = g.id
            setPinnedId(g.id)
            if (tab !== 'home' && tab !== 'library') setTab('library')
            openFiche()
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
