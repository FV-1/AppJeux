// Mode manette : interface plein écran pensée pour le canapé (façon Big Picture).
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CONTROLLER_MODE_LABELS, CONTROLLER_MODES, PLATFORM_NAMES, type ControllerMode, type Game, type Platform, type Trailer } from '@shared/types'
import { useApp } from '../lib/app'
import { heroOf, useSettled, visual } from '../lib/visual'
import { ago, displayName, hue, playtime, size } from '../lib/format'
import {
  glyph,
  haptic,
  keyToAction,
  padInfo,
  rumble,
  RUMBLE_LEVELS,
  rumbleLevelName,
  takeGuide,
  useGamepad,
  usePadStyle,
  type PadAction,
  type PadStyle
} from '../lib/gamepad'
import { dualSenseLight, dualSenseLink, dualSenseStop, dualSenseTrigger, testTriggers } from '../lib/dualsense'
import { deviceText } from '../components/ControllerCompat'
import { PAD_SCALES } from '@shared/zoom'
import { sfx, SOUND_THEMES, type Sfx } from '../lib/sfx'
import { RequirementsTable } from '../components/FicheParts'
import { Description } from '../components/Description'
import { HeroVideo } from '../components/Media'
import { useAppVisible } from '../lib/visibility'
import { uninstallGame, uninstallHow } from '../lib/uninstall'
import { Cover } from '../components/common'
import { Icon } from '../components/Icon'
import {
  BatteryBadge,
  KB_ROWS,
  kbMove,
  PadBtn,
  PadTest,
  QuickMenu,
  Screensaver,
  StatsView,
  topGames,
  usePadBattery,
  VirtualKeyboard,
  type MenuItem
} from '../components/PadExtras'

type Tab = 'home' | 'library' | 'stats' | 'options'
const TABS: [Tab, string][] = [
  ['home', 'Accueil'],
  ['library', 'Bibliothèque'],
  ['stats', 'Statistiques'],
  ['options', 'Options']
]
type LibSort = 'az' | 'recent' | 'time' | 'size'
const SORTS: [LibSort, string][] = [
  ['az', 'Nom'],
  ['recent', 'Joués récemment'],
  ['time', 'Temps de jeu'],
  ['size', 'Poids']
]
const GLYPH_NAMES: ['auto' | 'xbox' | 'ps', string][] = [
  ['auto', 'Automatique'],
  ['xbox', 'Xbox'],
  ['ps', 'PlayStation']
]
const SAVER_DELAYS = [0, 2, 5, 10, 20]
const DEADZONES = [0.15, 0.25, 0.35, 0.5, 0.65, 0.8]

const GAP = 26
const GRID_W = 172
const GRID_GAP = 28
const GRID_ROW = Math.round((GRID_W * 3) / 2) + GRID_GAP + 30

interface Row {
  id: string
  title: string
  games: Game[]
}

interface PanelItem {
  key: string
  label: string
  hint?: string
  checked?: boolean
  /** Valeur affichée à droite, réglable avec ← → via adjust. */
  value?: string
  adjust?: (step: number) => void
  /** Action du bouton X sur cette ligne (ex. renommer une collection). */
  alt?: () => void
  run: () => void
}

interface Chip {
  key: string
  label: string
}

interface Keyboard {
  purpose: 'search' | 'newColl' | 'renameColl'
  id?: string
  value: string
  r: number
  c: number
}

const byName = (a: Game, b: Game) => displayName(a).localeCompare(displayName(b), 'fr')
const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const letterOf = (g: Game) => {
  const c = norm(displayName(g)).charAt(0).toUpperCase()
  return /[A-Z]/.test(c) ? c : '#'
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Élément suivant / précédent d'une liste circulaire. */
function cycle<T>(list: T[], cur: T, step: number): T {
  const i = list.indexOf(cur)
  return list[((i < 0 ? 0 : i) + step + list.length) % list.length]
}
/** Valeur la plus proche dans une liste, puis décalée d'un cran (sans boucler). */
function nudge(list: number[], cur: number, step: number): number {
  const i = list.reduce((best, x, k) => (Math.abs(x - cur) < Math.abs(list[best] - cur) ? k : best), 0)
  return list[Math.max(0, Math.min(list.length - 1, i + step))]
}
const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16) || 0x6b4eff
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Bande-annonce du jeu sélectionné, chargée seulement si on s'y arrête un instant. */
const trailerCache = new Map<string, Trailer | undefined>()
function useFocusTrailer(game?: Game): Trailer | undefined {
  const [trailer, setTrailer] = useState<Trailer>()
  useEffect(() => {
    setTrailer(undefined)
    if (!game) return
    const id = game.id
    const timer = setTimeout(() => {
      if (trailerCache.has(id)) return setTrailer(trailerCache.get(id))
      window.api.gameTrailers(id).then(
        (list) => {
          const t = list.find((x) => x.hls)
          trailerCache.set(id, t)
          setTrailer(t)
        },
        () => trailerCache.set(id, undefined)
      )
    }, 1200)
    return () => clearTimeout(timer)
  }, [game?.id])
  return trailer
}

function useCols(): number {
  // Marges latérales du mode manette : 5 % de l'écran (zone sûre TV), 56 px au moins.
  const calc = () => Math.max(4, Math.floor((window.innerWidth - 2 * Math.max(56, window.innerWidth * 0.05) + GRID_GAP) / (GRID_W + GRID_GAP)))
  const [cols, setCols] = useState(calc)
  useEffect(() => {
    const on = () => setCols(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return cols
}

export function BigPicture({ onExit }: { onExit: () => void }) {
  const { state, run, toast } = useApp()
  const s = state.settings
  const style = usePadStyle(s.padGlyphs)
  // Chaque son d'interface s'accompagne de son retour haptique (si les vibrations sont activées).
  const play = useCallback(
    (k: Sfx) => {
      sfx(k, s.padSounds, s.padSoundTheme)
      if (s.padRumble) void haptic(k, s.padRumbleStrength)
    },
    [s.padSounds, s.padSoundTheme, s.padRumble, s.padRumbleStrength]
  )

  /* ---------- Données ---------- */
  const rows = useMemo<Row[]>(() => {
    const played = state.games.filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    const list: Row[] = [
      { id: 'recents', title: 'Reprendre', games: played.slice(0, 15) },
      { id: 'favoris', title: 'Favoris', games: state.games.filter((g) => g.favorite).sort(byName) },
      ...state.collections.map((c) => ({ id: c.id, title: c.name, games: state.games.filter((g) => g.collectionIds?.includes(c.id)).sort(byName) })),
      { id: 'jamais', title: 'Jamais lancés', games: state.games.filter((g) => !g.playtimeSec).sort((a, b) => b.addedAt - a.addedAt) },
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
    return [
      { key: 'search', label: query ? `« ${query} »` : 'Rechercher' },
      { key: 'all', label: 'Tous' },
      { key: 'fav', label: 'Favoris' },
      { key: 'never', label: 'Jamais joués' },
      ...platforms.map((p) => ({ key: 'p:' + p, label: PLATFORM_NAMES[p] })),
      ...(state.games.some((g) => !g.platform) ? [{ key: 'local', label: 'Hors plateforme' }] : []),
      ...state.collections.map((c) => ({ key: 'c:' + c.id, label: c.name }))
    ]
  }, [state.games, state.collections, query])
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
      if (filter === 'local') return !g.platform
      if (filter.startsWith('p:')) return g.platform === filter.slice(2)
      if (filter.startsWith('c:')) return !!g.collectionIds?.includes(filter.slice(2))
      return true
    }
    const q = norm(liveQuery.trim())
    return state.games.filter((g) => keep(g) && (!q || norm(displayName(g)).includes(q))).sort(by[libSort])
  }, [state.games, libSort, filter, liveQuery])

  /* ---------- Navigation ---------- */
  const [tab, setTab] = useState<Tab>('home')
  const [row, setRow] = useState(0)
  const [rowCols, setRowCols] = useState<Record<string, number>>({})
  const [libIndex, setLibIndex] = useState(0)
  /** Position dans la barre de filtres de la Bibliothèque (null = dans la grille). */
  const [libBar, setLibBar] = useState<number | null>(null)
  const [statIndex, setStatIndex] = useState(0)
  const [optIndex, setOptIndex] = useState(0)
  // confirm : action à confirmer par un second appui (désinstallation).
  const [panel, setPanel] = useState<{ index: number; collections: boolean; confirm?: string } | null>(null)
  const [menu, setMenu] = useState<{ index: number; sub: 'main' | 'power'; confirm?: string } | null>(() => (takeGuide() ? { index: 0, sub: 'main' } : null))
  /** Fiche complète ouverte dans le mode manette : onglet et capture affichée. */
  const [fiche, setFiche] = useState<{ tab: number; shot: number } | null>(null)
  const [test, setTest] = useState(false)
  const [saver, setSaver] = useState(false)
  const [volume, setVolume] = useState<{ level: number; muted: boolean } | null>(null)
  const ficheBody = useRef<HTMLDivElement>(null)
  const optionsList = useRef<HTMLDivElement>(null)
  const lastInput = useRef(Date.now())
  const cols = useCols()
  // Taille fixe des rangées de l'Accueil (jaquettes au format 2:3).
  // Hauteur d'une rangée : jaquette, et dessous le nom du jeu sélectionné en taille TV.
  const rowH = 430
  const coverW = 184

  const tops = useMemo(() => topGames(state.games), [state.games])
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
      ? current?.games[homeCol]
      : tab === 'library'
        ? library[Math.min(libIndex, library.length - 1)]
        : tab === 'stats'
          ? tops[Math.min(statIndex, tops.length - 1)]
          : undefined
  // Fiche complète ou panneau d'actions ouverts : ils restent sur leur jeu, même s'il quitte la liste
  // (retiré des favoris, premier lancement depuis « Jamais lancés »).
  const pinnedOpen = !!fiche || !!panel
  const [pinnedId, setPinnedId] = useState<string | null>(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPinnedId(pinnedOpen ? (positional?.id ?? null) : null), [pinnedOpen])
  const game: Game | undefined = (pinnedOpen && pinnedId && state.games.find((g) => g.id === pinnedId)) || positional
  const trailer = useFocusTrailer(saver ? undefined : game)
  const runningGame = state.running ? state.games.find((g) => g.id === state.running!.gameId) : undefined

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
      if (g.missing) return toast('Dossier d’installation introuvable : localise-le depuis la Bibliothèque', true)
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

  const panelItems: PanelItem[] = useMemo(() => {
    if (!game) return []
    if (panel?.collections) {
      const ids = game.collectionIds ?? []
      return [
        ...state.collections.map((c) => ({
          key: c.id,
          label: c.name,
          checked: ids.includes(c.id),
          alt: () => setKb({ purpose: 'renameColl', id: c.id, value: c.name, r: 1, c: 0 }),
          run: () => void run(window.api.updateGame(game.id, { collectionIds: ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id] }))
        })),
        { key: 'nouvelle', label: '+ Nouvelle collection', run: () => setKb({ purpose: 'newColl', value: '', r: 1, c: 0 }) },
        { key: 'retour', label: 'Retour', run: () => setPanel({ index: 2, collections: false }) }
      ]
    }
    return [
      { key: 'jouer', label: game.missing ? 'Introuvable' : state.running?.gameId === game.id ? 'Reprendre la partie' : 'Jouer', run: () => launch(game) },
      { key: 'fav', label: game.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris', run: () => toggleFav(game) },
      {
        key: 'coll',
        label: 'Collections',
        hint: state.collections.length ? `${game.collectionIds?.length ?? 0} / ${state.collections.length}` : 'Aucune',
        run: () => setPanel({ index: 0, collections: true })
      },
      {
        key: 'manette',
        label: 'Compatibilité manette',
        value: CONTROLLER_MODE_LABELS[game.controllerMode ?? 'auto'],
        hint: padPlan?.gameId === game.id && padPlan.mode !== (game.controllerMode ?? 'auto') ? `→ ${CONTROLLER_MODE_LABELS[padPlan.mode]}` : undefined,
        adjust: (step) => setControllerMode(game, cycle(CONTROLLER_MODES, game.controllerMode ?? 'auto', step)),
        run: () => setControllerMode(game, cycle(CONTROLLER_MODES, game.controllerMode ?? 'auto', 1))
      },
      {
        key: 'fiche',
        label: 'Voir la Fiche complète',
        run: () => {
          setPanel(null)
          setFiche({ tab: 0, shot: 0 })
        }
      },
      { key: 'dossier', label: 'Ouvrir le dossier', run: () => void run(window.api.openFolder(game.folder)) },
      ...(game.missing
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
  }, [game, panel?.collections, panel?.confirm, state.collections, state.running, run, launch, toggleFav, padPlan, toast])

  const setting = (patch: Parameters<typeof window.api.updateSettings>[0]) => void run(window.api.updateSettings(patch))
  const options: PanelItem[] = [
    { key: 'sons', label: 'Sons de navigation', checked: s.padSounds, run: () => setting({ padSounds: !s.padSounds }) },
    {
      key: 'son-theme',
      label: 'Son de navigation',
      value: SOUND_THEMES.find(([k]) => k === s.padSoundTheme)?.[1] ?? 'Doux',
      adjust: (step) => {
        const next = cycle(SOUND_THEMES.map(([k]) => k), s.padSoundTheme, step)
        setting({ padSoundTheme: next, padSounds: true })
        // Aperçu immédiat du nouveau son.
        sfx('select', true, next)
      },
      run: () => {
        const next = cycle(SOUND_THEMES.map(([k]) => k), s.padSoundTheme, 1)
        setting({ padSoundTheme: next, padSounds: true })
        sfx('select', true, next)
      }
    },
    { key: 'vib', label: 'Vibrations de la manette', checked: s.padRumble, run: () => setting({ padRumble: !s.padRumble }) },
    {
      key: 'vib-force',
      label: 'Intensité des vibrations',
      value: rumbleLevelName(s.padRumbleStrength),
      adjust: (step) => {
        const next = nudge(RUMBLE_LEVELS.map(([x]) => x), s.padRumbleStrength, step)
        setting({ padRumbleStrength: next, padRumble: true })
        // Aperçu immédiat au nouveau niveau.
        void haptic('select', next)
      },
      run: () => {
        const next = cycle(RUMBLE_LEVELS.map(([x]) => x), s.padRumbleStrength, 1)
        setting({ padRumbleStrength: next, padRumble: true })
        void haptic('select', next)
      }
    },
    {
      key: 'test-vib',
      label: 'Tester la vibration',
      run: () => {
        const info = padInfo()
        toast('Test de la vibration…')
        void rumble(800, Math.min(1, 0.5 * s.padRumbleStrength)).then(async (ok) => {
          if (ok) return toast(`Vibration envoyée${info ? ` : ${info.id}` : ''}`)
          if (!info) return toast('Aucune manette détectée par Windows', true)
          if (/054c/i.test(info.id)) {
            const link = await dualSenseLink()
            return toast(
              link === 'bluetooth'
                ? 'Ta manette PlayStation est en Bluetooth : branche-la en USB pour la vibration. En Bluetooth, l’activer bloquerait ses boutons dans Windows.'
                : 'Ta manette PlayStation n’a pas répondu. Débranche-la et rebranche-la en USB, puis réessaie.',
              true
            )
          }
          toast(
            /xinput|xbox|045e/i.test(info.id)
              ? `Ta manette Xbox n'a pas répondu (${info.id}). Débranche-la et rebranche-la, puis réessaie.`
              : `Ta manette (${info.id}) n'accepte pas les vibrations ici : seules les manettes Xbox et PlayStation (en USB) sont prises en charge.`,
            true
          )
        })
      }
    },
    {
      key: 'glyphs',
      label: 'Icônes des boutons',
      value: GLYPH_NAMES.find(([k]) => k === s.padGlyphs)?.[1] ?? 'Automatique',
      adjust: (step) => setting({ padGlyphs: cycle(GLYPH_NAMES.map(([k]) => k), s.padGlyphs, step) }),
      run: () => setting({ padGlyphs: cycle(GLYPH_NAMES.map(([k]) => k), s.padGlyphs, 1) })
    },
    { key: 'light', label: 'Barre lumineuse aux couleurs du jeu (DualSense)', checked: s.padLightbar, run: () => setting({ padLightbar: !s.padLightbar }) },
    { key: 'trig', label: 'Gâchette R2 adaptative au lancement (DualSense)', checked: s.padTriggers, run: () => setting({ padTriggers: !s.padTriggers }) },
    { key: 'test-trig', label: 'Tester les gâchettes adaptatives (DualSense)', run: () => void testTriggers(toast) },
    {
      key: 'diag-manette',
      label: 'Diagnostic de compatibilité manette',
      run: () => {
        toast('Diagnostic de la manette…')
        void window.api.controllerStatus(true).then((st) => {
          const ds4 = st.tools.ds4windows
          toast(`${deviceText(st)} · ${ds4.path ? `DS4Windows ${ds4.version ?? ''} ${ds4.running ? 'ouvert' : 'fermé'}` : 'DS4Windows introuvable'} · ViGEmBus ${st.tools.vigem ? 'actif' : 'inactif'}`)
          const hh = st.tools.hidhide
          if (st.tools.remappers.length) toast(`Autre remappeur ouvert : ${st.tools.remappers.join(', ')}`, true)
          if (hh.installed && (hh.cloaking === false || hh.dualSenseHidden === false))
            toast(hh.cloaking === false ? 'HidHide : masquage désactivé (risque de double entrée en mode Xbox)' : 'HidHide : ta DualSense actuelle n’est pas masquée', true)
        }, () => toast('Diagnostic impossible', true))
      }
    },
    {
      key: 'dz',
      label: 'Zone morte des sticks',
      value: `${Math.round(s.padDeadzone * 100)} %`,
      adjust: (step) => setting({ padDeadzone: nudge(DEADZONES, s.padDeadzone, step) }),
      run: () => setting({ padDeadzone: cycle(DEADZONES, nudge(DEADZONES, s.padDeadzone, 0), 1) })
    },
    { key: 'test-pad', label: 'Tester la manette (boutons, sticks, gâchettes)', run: () => setTest(true) },
    {
      key: 'saver',
      label: 'Économiseur d’écran',
      value: s.padScreensaver ? `Après ${s.padScreensaver} min` : 'Désactivé',
      adjust: (step) => setting({ padScreensaver: nudge(SAVER_DELAYS, s.padScreensaver, step) }),
      run: () => setting({ padScreensaver: cycle(SAVER_DELAYS, nudge(SAVER_DELAYS, s.padScreensaver, 0), 1) })
    },
    { key: 'startup', label: 'Démarrer Windows en mode manette', checked: s.padStartup, run: () => setting({ padStartup: !s.padStartup }) },
    { key: 'video', label: 'Bande-annonce en fond', checked: s.heroVideo, run: () => setting({ heroVideo: !s.heroVideo }) },
    {
      key: 'taille',
      label: 'Taille de l’interface',
      value: PAD_SCALES.find(([x]) => x === (s.padUiScale ?? 0))?.[1] ?? 'Automatique (TV)',
      adjust: (step) => setting({ padUiScale: cycle(PAD_SCALES.map(([x]) => x), s.padUiScale ?? 0, step) }),
      run: () => setting({ padUiScale: cycle(PAD_SCALES.map(([x]) => x), s.padUiScale ?? 0, 1) })
    },
    { key: 'quitter', label: 'Quitter le mode manette', run: onExit }
  ]

  /* ---------- Menu rapide (☰, bouton PS ou Xbox) ---------- */
  const [outputs, setOutputs] = useState<{ id: string; name: string; isDefault: boolean }[]>([])
  useEffect(() => {
    if (!menu) return
    void window.api.volume('get').then(setVolume, () => undefined)
    void window.api.audioOutputs().then(setOutputs, () => undefined)
  }, [menu != null])
  /** Passe à la sortie audio suivante (ou précédente) et en fait la sortie par défaut de Windows. */
  const changeOutput = (step: number) => {
    if (outputs.length < 2) return
    const i = Math.max(0, outputs.findIndex((o) => o.isDefault))
    const next = outputs[(i + step + outputs.length) % outputs.length]
    setOutputs(outputs.map((o) => ({ ...o, isDefault: o.id === next.id })))
    void window.api.setAudioOutput(next.id).then(
      (ok) => {
        if (!ok) toast('Cette sortie audio n’a pas pu être choisie', true)
        void window.api.volume('get').then(setVolume, () => undefined)
      },
      () => toast('Cette sortie audio n’a pas pu être choisie', true)
    )
  }
  const changeVolume = (step: number) => {
    const level = Math.max(0, Math.min(100, Math.round(((volume?.level ?? 50) + step * 5) / 5) * 5))
    setVolume({ level, muted: false })
    void window.api.volume('set', level).then((v) => v && setVolume(v), () => undefined)
  }
  const confirmOr = (key: string, action: () => void) => () => {
    if (menu?.confirm === key) action()
    else setMenu((m) => m && { ...m, confirm: key })
  }
  const menuItems: MenuItem[] =
    menu?.sub === 'power'
      ? [
          {
            key: 'sleep',
            label: menu.confirm === 'sleep' ? 'Confirmer : mettre en veille' : 'Mettre en veille',
            run: confirmOr('sleep', () => {
              setMenu(null)
              void run(window.api.power('sleep'))
            })
          },
          {
            key: 'restart',
            label: menu.confirm === 'restart' ? 'Confirmer : redémarrer le PC' : 'Redémarrer',
            danger: true,
            run: confirmOr('restart', () => void run(window.api.power('restart')))
          },
          {
            key: 'shutdown',
            label: menu.confirm === 'shutdown' ? 'Confirmer : éteindre le PC' : 'Éteindre',
            danger: true,
            run: confirmOr('shutdown', () => void run(window.api.power('shutdown')))
          },
          { key: 'retour', label: 'Retour', run: () => setMenu({ index: runningGame ? 4 : 3, sub: 'main' }) }
        ]
      : [
          ...(runningGame
            ? [
                {
                  key: 'back',
                  label: 'Retour au jeu',
                  run: () => {
                    setMenu(null)
                    void window.api.backToGame()
                  }
                },
                {
                  key: 'stop',
                  label: menu?.confirm === 'stop' ? 'Confirmer : fermer le jeu' : 'Fermer le jeu',
                  danger: true,
                  run: confirmOr('stop', () => {
                    setMenu(null)
                    void run(window.api.stopGame(), `${displayName(runningGame)} a été fermé`)
                  })
                }
              ]
            : [{ key: 'resume', label: 'Reprendre', run: () => setMenu(null) }]),
          {
            key: 'vol',
            label: 'Volume',
            value: volume ? (volume.muted ? 'Muet' : `${volume.level} %`) : '…',
            adjust: changeVolume,
            run: () => void window.api.volume('mute').then((v) => v && setVolume(v), () => undefined)
          },
          {
            key: 'sortie',
            label: 'Sortie audio',
            value: outputs.length ? (outputs.find((o) => o.isDefault)?.name ?? '—') : '…',
            adjust: changeOutput,
            run: () => changeOutput(1)
          },
          { key: 'power', label: 'Alimentation', run: () => setMenu({ index: 0, sub: 'power' }) },
          {
            key: 'opts',
            label: 'Options',
            run: () => {
              setMenu(null)
              setFiche(null)
              setTab('options')
            }
          },
          {
            key: 'overlay',
            label: 'Overlay des statistiques',
            run: () => {
              setMenu(null)
              void window.api.overlayToggle().then((on) => toast(on ? 'Overlay affiché' : 'Overlay masqué'))
            }
          },
          { key: 'exit', label: 'Quitter le mode manette', run: onExit }
        ]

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
      // Menu rapide
      if (menu) {
        const items = menuItems
        if (a === 'up' || a === 'down') {
          play('move')
          setMenu({ ...menu, confirm: undefined, index: (menu.index + (a === 'down' ? 1 : -1) + items.length) % items.length })
        } else if ((a === 'left' || a === 'right') && items[menu.index]?.adjust) {
          sfx('move', s.padSounds, s.padSoundTheme)
          items[menu.index].adjust!(a === 'right' ? 1 : -1)
        } else if (a === 'a') {
          play('select')
          items[menu.index]?.run()
        } else if (a === 'b') {
          play('back')
          if (menu.sub === 'power') setMenu({ index: runningGame ? 4 : 3, sub: 'main' })
          else setMenu(null)
        } else if (a === 'start') {
          play('back')
          setMenu(null)
        }
        return
      }
      if (a === 'start') {
        play('select')
        setPanel(null)
        setMenu({ index: 0, sub: 'main' })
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
          if (panel.collections) setPanel({ index: 2, collections: false })
          else setPanel(null)
        }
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
      // Onglets
      if (a === 'lb' || a === 'rb') {
        play('tab')
        const i = TABS.findIndex(([t]) => t === tab)
        setTab(TABS[(i + (a === 'rb' ? 1 : -1) + TABS.length) % TABS.length][0])
        return
      }
      if (tab === 'options') {
        if (a === 'up' || a === 'down') {
          play('move')
          setOptIndex((i) => (i + (a === 'down' ? 1 : -1) + options.length) % options.length)
        } else if ((a === 'left' || a === 'right') && options[optIndex].adjust) {
          sfx('move', s.padSounds, s.padSoundTheme)
          options[optIndex].adjust!(a === 'right' ? 1 : -1)
        } else if (a === 'a') {
          play('select')
          options[optIndex].run()
        } else if (a === 'b') {
          play('back')
          setTab('home')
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
          play('back')
          setLibBar(null)
          setTab('home')
        }
        return
      }
      // Accueil, Bibliothèque et Statistiques : commandes communes sur le jeu sélectionné
      if (a === 'a' && game) return launch(game)
      if (a === 'x' && game) return toggleFav(game)
      if (a === 'y' && game) {
        play('select')
        return setPanel({ index: 0, collections: false })
      }
      if (a === 'b') {
        play('back')
        if (tab !== 'home') setTab('home')
        else toast(`Appuie sur ${glyph('☰', style)} pour le menu`)
        return
      }
      if (tab === 'home' && current) {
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
      if (tab === 'stats') {
        if ((a === 'left' || a === 'right') && tops.length) {
          play('move')
          setStatIndex((i) => Math.max(0, Math.min(tops.length - 1, i + (a === 'right' ? 1 : -1))))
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
          // Saut à la lettre précédente / suivante (tri par nom)
          if (libSort !== 'az') {
            setLibSort('az')
            setLibIndex(0)
            return
          }
          const here = letterOf(library[i])
          let j = i
          if (a === 'rt') while (j < library.length - 1 && letterOf(library[j]) === here) j++
          else {
            while (j > 0 && letterOf(library[j - 1]) === here) j--
            if (j > 0) {
              j--
              const prev = letterOf(library[j])
              while (j > 0 && letterOf(library[j - 1]) === prev) j--
            }
          }
          play('tab')
          setLibIndex(j)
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
    [saver, kb, kbSubmit, menu, menuItems, panel, panelItems, fiche, tab, options, optIndex, libBar, chips, filter, query, game, launch, toggleFav, current, homeCol, rows.length, library, libIndex, libSort, cols, tops.length, toast, play, style, state.games, runningGame]
  )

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

  // Bouton PS / Xbox : ouvre ou ferme le menu rapide.
  useEffect(() => {
    const onGuide = () => {
      if (!takeGuide()) return
      lastInput.current = Date.now()
      setSaver(false)
      play('select')
      setMenu((m) => (m ? null : { index: 0, sub: 'main' }))
    }
    window.addEventListener('appjeux-guide', onGuide)
    return () => window.removeEventListener('appjeux-guide', onGuide)
  }, [play])

  // Fin de partie : retour sur l'Accueil, le jeu en tête de « Reprendre ». Le bilan est le popup commun
  // (components/Popups.tsx), piloté à la manette.
  useEffect(
    () =>
      window.api.onSessionEnded(() => {
        lastInput.current = Date.now()
        setSaver(false)
        setFiche(null)
        setPanel(null)
        setMenu(null)
        setKb(null)
        setTab('home')
        setRow(0)
        setRowCols((m) => ({ ...m, recents: 0 }))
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

  // Options : la ligne choisie reste visible.
  useEffect(() => {
    optionsList.current?.children[optIndex]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [optIndex, tab])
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
  const bg = game && tab !== 'stats' ? heroOf(game, settledId === game.id) : undefined

  /* ---------- Légende contextuelle ---------- */
  type L = [string, string, string]
  const legend: L[] = kb
    ? []
    : menu || panel
      ? [
          ['a', 'A', 'Valider'],
          ...((menu && menuItems[menu.index]?.adjust) || (panel && panelItems[panel.index]?.adjust) ? ([['lr', '← →', 'Régler']] as L[]) : []),
          ...(panel && panelItems[panel.index]?.alt ? ([['x', 'X', 'Renommer']] as L[]) : []),
          ['b', 'B', 'Retour']
        ]
      : fiche
        ? [
            ['a', 'A', state.running?.gameId === game?.id ? 'Reprendre' : 'Jouer'],
            ['x', 'X', game?.favorite ? 'Retirer des favoris' : 'Favori'],
            ['y', 'Y', 'Actions'],
            ['lr', 'LB RB', 'Sections'],
            ...(fiche.tab === 1 ? ([['lr', '← →', 'Captures']] as L[]) : ([['lr', '↑ ↓', 'Défiler']] as L[])),
            ['b', 'B', 'Retour']
          ]
        : tab === 'options'
          ? [
              ['a', 'A', 'Changer'],
              ...(options[optIndex]?.adjust ? ([['lr', '← →', 'Régler']] as L[]) : []),
              ['lr', 'LB RB', 'Onglets'],
              ['b', 'B', 'Retour']
            ]
          : tab === 'library' && libBar != null
            ? [
                ['a', 'A', chips[libBar]?.key === 'search' ? 'Rechercher' : 'Filtrer'],
                ...(query ? ([['x', 'X', 'Effacer la recherche']] as L[]) : []),
                ['lr', '↓', 'Jeux'],
                ['lr', 'View', `Tri : ${SORTS.find(([k]) => k === libSort)![1]}`],
                ['b', 'B', 'Retour']
              ]
            : [
                ['a', 'A', state.running?.gameId === game?.id ? 'Reprendre' : 'Jouer'],
                ['x', 'X', game?.favorite ? 'Retirer des favoris' : 'Favori'],
                ['y', 'Y', 'Actions'],
                ...(tab === 'library'
                  ? ([
                      ['lr', '↑', 'Rechercher / filtrer'],
                      ['lr', 'View', `Tri : ${SORTS.find(([k]) => k === libSort)![1]}`],
                      ['lr', 'LT RT', 'Lettre']
                    ] as L[])
                  : tab === 'home'
                    ? ([['lr', 'LT RT', 'Défiler']] as L[])
                    : []),
                ['lr', 'LB RB', 'Onglets'],
                ['start', '☰', 'Menu']
              ]

  return createPortal(
    <div className={'bp' + (style === 'ps' ? ' ps' : '')} role="application" aria-label="Mode manette">
      {bg && <img key={bg} className="bp-bg" src={bg} alt="" />}
      {game && trailer && tab !== 'stats' && !game.fiche?.animated?.hero && <HeroVideo key={trailer.hls} trailer={trailer} controls={false} />}
      <div className={'bp-shade' + (tab === 'library' || tab === 'stats' ? ' strong' : '')} />

      <header className="bp-top">
        <span className="bp-brand">
          <span className="brand-mark">
            <Icon name="play" size={14} />
          </span>
          AppJeux
        </span>
        <nav className="bp-tabs" aria-label="Onglets">
          <i className="pad-btn lr">{glyph('LB', style)}</i>
          {TABS.map(([k, label]) => (
            <span key={k} className={'bp-tab' + (tab === k ? ' on' : '')}>
              {label}
            </span>
          ))}
          <i className="pad-btn lr">{glyph('RB', style)}</i>
        </nav>
        {battery && <BatteryBadge b={battery} />}
        <span className={'bp-pad' + (connected || battery ? ' on' : '')}>
          <Icon name="gamepad" size={20} /> {connected || battery ? (style === 'ps' ? 'DualSense' : 'Manette') : 'Clavier'}
        </span>
        <span className="bp-clock">{clock}</span>
      </header>

      {runningGame && (
        <div className="bp-running">
          <span className="dot" /> {displayName(runningGame)} <b>{hms}</b>
        </div>
      )}

      {fiche && game && <FicheView game={game} tab={fiche.tab} shot={fiche.shot} bodyRef={ficheBody} style={style} />}

      {!fiche && tab === 'home' &&
        (game ? (
          <>
            <Spotlight game={game} style={style} running={state.running?.gameId === game.id} />
            <div className="bp-rows">
              <div className="bp-rows-inner" style={{ transform: `translateY(${-row * rowH}px)` }}>
                {rows.map((r, ri) => {
                  const c = Math.min(rowCols[r.id] ?? 0, r.games.length - 1)
                  const offset = Math.max(0, c - 1) * (coverW + GAP)
                  return (
                    <section key={r.id} className={'bp-row' + (ri === row ? ' on' : '')} style={{ height: rowH }}>
                      <h2>
                        {r.title} <span>{r.games.length}</span>
                      </h2>
                      <div className="bp-strip" style={{ transform: `translateX(${-offset}px)` }}>
                        {r.games.map((g, gi) => (
                          <Card key={g.id} game={g} focus={ri === row && gi === c} width={coverW} />
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="bp-empty">Ta bibliothèque est vide.</div>
        ))}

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
        />
      )}

      {!fiche && tab === 'stats' && <StatsView games={state.games} index={Math.min(statIndex, tops.length - 1)} />}

      {!fiche && tab === 'options' && (
        <section className="bp-options fade-in">
          <h1>Options</h1>
          <div className="bp-options-list" ref={optionsList}>
            {options.map((o, i) => (
              <div key={o.key} className={'bp-option' + (i === optIndex ? ' focus' : '')}>
                <span>{o.label}</span>
                {o.checked != null ? (
                  <span className={'bp-switch' + (o.checked ? ' on' : '')} />
                ) : o.value != null ? (
                  <span className="bp-stepper">
                    <Icon name="back" size={18} />
                    <b>{o.value}</b>
                    <Icon name="forward" size={18} />
                  </span>
                ) : (
                  <Icon name="forward" size={20} />
                )}
              </div>
            ))}
            <p className="bp-help">
              Clavier : flèches pour naviguer · Entrée = A · Échap = B · F = X · I = Y · Q / E = LB / RB · Page ↑ / ↓ = LT / RT · S = View · M = Menu
            </p>
          </div>
        </section>
      )}

      {panel && game && <ActionPanel game={game} items={panelItems} index={panel.index} sub={panel.collections} />}

      {menu && (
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

function Card({ game: g, focus, width }: { game: Game; focus: boolean; width: number }) {
  // La jaquette animée ne démarre que si la sélection reste dessus un instant.
  const animate = useSettled(focus, 700) === true && focus
  return (
    <div className={'bp-card' + (focus ? ' focus' : '')} style={{ width }}>
      <Cover src={visual(g, 'cover', animate)} title={displayName(g)} missing={g.missing} />
      {g.favorite && <span className="bp-fav">♥</span>}
      {focus && <span className="bp-card-name">{displayName(g)}</span>}
    </div>
  )
}

/** Le jeu sélectionné, en grand. */
function Spotlight({ game: g, style, running }: { game: Game; style: PadStyle; running: boolean }) {
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setLogoFailed(false), [g.id])
  return (
    <section className="bp-spot fade-in" key={g.id} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {g.fiche?.logo && !logoFailed ? (
        <img className="bp-logo" src={g.fiche.logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
      ) : (
        <h1 className="bp-title">{displayName(g)}</h1>
      )}
      <div className="bp-meta">
        {g.platform && <span className="bp-chip">{PLATFORM_NAMES[g.platform]}</span>}
        <span>
          {g.playtimeSec ? (
            <>
              <b>{playtime(g.playtimeSec)}</b> de jeu
            </>
          ) : (
            <b>Jamais joué</b>
          )}
        </span>
        {g.lastPlayedAt && <span>Dernière session {ago(g.lastPlayedAt).toLowerCase()}</span>}
        {g.fiche?.controller === 'none' && <span className="pill warn" title="Ce jeu ne se joue pas à la manette">Clavier et souris</span>}
        {g.fiche?.controller === 'partial' && <span className="pill" title="Manette prise en charge partiellement">Manette partielle</span>}
        {g.missing && <span className="pill bad">Introuvable</span>}
      </div>
      {g.fiche?.summary && <p className="bp-summary">{g.fiche.summary}</p>}
      <div className="bp-cta">
        <span className="bp-cta-play">
          <PadBtn k="a" label="A" style={style} /> {g.missing ? 'Introuvable' : running ? 'Reprendre' : 'Jouer'}
        </span>
        <span className="bp-cta-more">
          <PadBtn k="y" label="Y" style={style} /> Actions
        </span>
      </div>
    </section>
  )
}

function LibraryGrid({
  games,
  index,
  gridFocus,
  cols,
  sort,
  chips,
  bar,
  filter,
  query
}: {
  games: Game[]
  index: number
  gridFocus: boolean
  cols: number
  sort: string
  chips: Chip[]
  bar: number | null
  filter: string
  query: string
}) {
  const g = games[index]
  const rowOf = Math.floor(index / cols)
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bar != null) barRef.current?.children[bar]?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [bar])
  return (
    <section className="bp-lib fade-in">
      <div className="bp-lib-head">
        <h1>Bibliothèque</h1>
        <span className="muted">
          {games.length} jeu{games.length > 1 ? 'x' : ''} · tri : {sort}
        </span>
        {g && (
          <span className="bp-lib-current">
            <b>{displayName(g)}</b> · {playtime(g.playtimeSec)}
            {g.platform ? ` · ${PLATFORM_NAMES[g.platform]}` : ''}
            <span className="bp-letter">{letterOf(g)}</span>
          </span>
        )}
      </div>
      <div className={'bp-lib-bar' + (bar != null ? ' active' : '')} ref={barRef}>
        {chips.map((c, i) => (
          <span
            key={c.key}
            className={
              'bp-lib-chip' +
              (c.key === 'search' ? ' search' : '') +
              ((c.key === 'search' ? !!query : c.key === filter) ? ' on' : '') +
              (i === bar ? ' focus' : '')
            }
          >
            {c.key === 'search' && <Icon name="search" size={16} />}
            {c.key === 'search' && query ? `« ${query} »` : c.label}
          </span>
        ))}
      </div>
      <div className="bp-lib-viewport">
        {games.length ? (
          <div
            className="bp-lib-grid"
            style={{ gridTemplateColumns: `repeat(${cols}, ${GRID_W}px)`, transform: `translateY(${-Math.max(0, rowOf - 1) * GRID_ROW}px)` }}
          >
            {games.map((x, i) => (
              <Card key={x.id} game={x} focus={gridFocus && i === index} width={GRID_W} />
            ))}
          </div>
        ) : (
          <p className="bp-help">Aucun jeu ne correspond à ce filtre.</p>
        )}
      </div>
    </section>
  )
}

function ActionPanel({ game: g, items, index, sub }: { game: Game; items: PanelItem[]; index: number; sub: boolean }) {
  return (
    <aside className="bp-details fade-in">
      <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Cover src={g.fiche?.cover} title={displayName(g)} missing={g.missing} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <h2>{displayName(g)}</h2>
          <span className="muted">{g.platform ? PLATFORM_NAMES[g.platform] : 'Hors plateforme'}</span>
        </div>
      </div>
      <dl>
        <dt>Temps de jeu</dt>
        <dd>{playtime(g.playtimeSec)}</dd>
        <dt>Dernière session</dt>
        <dd>{g.lastPlayedAt ? `${ago(g.lastPlayedAt)} · ${playtime(g.lastSessionSec ?? 0)}` : '—'}</dd>
        <dt>Poids</dt>
        <dd>{size(g.sizeBytes)}</dd>
        {!!g.fiche?.genres.length && (
          <>
            <dt>Genres</dt>
            <dd>{g.fiche.genres.slice(0, 3).join(', ')}</dd>
          </>
        )}
      </dl>
      {sub && <span className="label-up">Collections</span>}
      <div className="bp-actions" role="menu">
        {items.map((it, i) => (
          <div key={it.key} className={'bp-action' + (i === index ? ' focus' : '')} role="menuitem">
            {it.checked != null && <span className={'bp-check' + (it.checked ? ' on' : '')}>{it.checked ? '✓' : ''}</span>}
            <span className="grow">{it.label}</span>
            {it.value != null && (
              <span className="bp-stepper">
                <Icon name="back" size={16} />
                <b>{it.value}</b>
                <Icon name="forward" size={16} />
              </span>
            )}
            {it.hint && <span className="bp-hint">{it.hint}</span>}
          </div>
        ))}
      </div>
    </aside>
  )
}

const FICHE_TABS = ['Présentation', 'Médias', 'Config requise']

/** Fiche complète d'un jeu, lisible et navigable à la manette. */
function FicheView({
  game: g,
  tab,
  shot,
  bodyRef,
  style
}: {
  game: Game
  tab: number
  shot: number
  bodyRef: RefObject<HTMLDivElement | null>
  style: PadStyle
}) {
  const [html, setHtml] = useState(g.fiche?.descriptionHtml)
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => {
    setHtml(g.fiche?.descriptionHtml)
    if (g.fiche?.descriptionHtml) return
    let alive = true
    void window.api.gameDescription(g.id).then((h) => alive && setHtml(h), () => undefined)
    return () => {
      alive = false
    }
  }, [g.id, g.fiche?.descriptionHtml])
  const f = g.fiche
  const shots = f?.screenshots ?? []
  return (
    <section className="bp-fiche fade-in">
      <div className="bp-fiche-head">
        {f?.logo && !logoFailed ? (
          <img className="bp-fiche-logo" src={f.logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
        ) : (
          <h1 className="bp-title" style={{ fontSize: 44 }}>
            {displayName(g)}
          </h1>
        )}
        <div className="bp-meta">
          {g.platform && <span className="bp-chip">{PLATFORM_NAMES[g.platform]}</span>}
          <span>
            {g.playtimeSec ? (
              <>
                <b>{playtime(g.playtimeSec)}</b> de jeu
              </>
            ) : (
              <b>Jamais joué</b>
            )}
          </span>
          <span>{size(g.sizeBytes)}</span>
          {g.favorite && <span style={{ color: 'var(--heart)' }}>♥ Favori</span>}
        </div>
        <nav className="bp-fiche-tabs">
          <i className="pad-btn lr">{glyph('LB', style)}</i>
          {FICHE_TABS.map((t, i) => (
            <span key={t} className={'bp-tab' + (i === tab ? ' on' : '')}>
              {t}
            </span>
          ))}
          <i className="pad-btn lr">{glyph('RB', style)}</i>
        </nav>
      </div>
      <div className={'bp-fiche-body' + (tab === 1 && shots.length ? ' media' : '')} ref={bodyRef}>
        {tab === 0 && (
          <div className="bp-fiche-pres">
            <Description full summary={f?.summary} html={html} text={f?.description} empty="Aucune présentation pour ce jeu." />
            <aside className="bp-fiche-aside">
              {!!f?.developers.length && (
                <div>
                  <span className="label-up">Développeur</span>
                  <b>{f.developers.join(', ')}</b>
                </div>
              )}
              {!!f?.publishers.length && (
                <div>
                  <span className="label-up">Éditeur</span>
                  <b>{f.publishers.join(', ')}</b>
                </div>
              )}
              {f?.releaseDate && (
                <div>
                  <span className="label-up">Sortie</span>
                  <b>{f.releaseDate}</b>
                </div>
              )}
              {!!f?.genres.length && (
                <div>
                  <span className="label-up">Genres</span>
                  <b>{f.genres.join(', ')}</b>
                </div>
              )}
              <div>
                <span className="label-up">Dernière session</span>
                <b>{g.lastPlayedAt ? `${ago(g.lastPlayedAt)} · ${playtime(g.lastSessionSec ?? 0)}` : '—'}</b>
              </div>
            </aside>
          </div>
        )}
        {tab === 1 &&
          (shots.length ? (
            <div className="bp-shots">
              <img key={shots[shot]} className="bp-shot fade-in" src={shots[shot]} alt="" />
              <ShotStrip shots={shots} index={shot} />
            </div>
          ) : (
            <p className="bp-help">Aucune capture d'écran pour ce jeu.</p>
          ))}
        {tab === 2 &&
          (f?.requirements ? (
            <RequirementsTable req={f.requirements} drive={g.folder} installed openDetails />
          ) : (
            <p className="bp-help">Config requise non disponible pour ce jeu.</p>
          ))}
      </div>
    </section>
  )
}

/** Vignettes des captures sur une seule ligne, qui défile pour garder la capture choisie en vue. */
function ShotStrip({ shots, index }: { shots: string[]; index: number }) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current?.children[index]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [index])
  return (
    <div className="bp-shot-strip" ref={strip}>
      {shots.map((x, i) => (
        <img key={x} src={x} alt="" className={i === index ? 'on' : ''} />
      ))}
      <span className="bp-shot-count">
        {index + 1} / {shots.length}
      </span>
    </div>
  )
}
