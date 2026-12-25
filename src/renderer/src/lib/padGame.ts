// Mode manette : lancer un jeu, le mettre en favori, et son menu d'actions (« … », Y ou ☰).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CONTROLLER_MODE_LABELS, CONTROLLER_MODES, type AppState, type ControllerMode, type Game } from '@shared/types'
import type { PanelItem } from '../components/PadViews'
import type { CollectionChoice } from '../components/Ps5CardScreen'
import { dualSenseTrigger } from './dualsense'
import { displayName } from './format'
import type { PadAction } from './gamepad'
import { cycle, wait } from './padNav'
import type { PadTools } from './padTools'
import { uninstallGame, uninstallHow } from './uninstall'

/** Place de « Collections » dans le menu d'actions (après « Ajouter aux favoris ») : B y revient depuis la liste. */
const PANEL_COLLECTIONS = 1

type Tools = Omit<PadTools, 'style'>

/** `game` : jeu choisi, dont la prise en charge des manettes est lue d'avance. */
export function usePadLaunch({ game, running, triggers, run, toast, play }: { game?: Game; running: AppState['running']; triggers: boolean } & Tools) {
  const launching = useRef(false)
  const launch = useCallback(
    (g: Game) => {
      if (g.missing) return toast(g.emulation ? 'Fichier du jeu introuvable : retrouve-le depuis la Bibliothèque (ou relance le scan des jeux émulés)' : 'Dossier d’installation introuvable : localise-le depuis la Bibliothèque', true)
      // Le jeu est déjà ouvert : A le reprend (retour à sa fenêtre, son rétabli).
      if (running?.gameId === g.id) {
        play('select')
        void window.api.backToGame()
        return
      }
      if (running) return toast('Un jeu est déjà en cours', true)
      if (launching.current) return
      launching.current = true
      play('launch')
      if (triggers) {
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
    [run, toast, running, play, triggers]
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
  return { launch, toggleFav }
}

/** confirm : action à confirmer par un second appui (désinstallation). */
export type PadPanel = { index: number; collections: boolean; confirm?: string }

interface PanelOptions extends Tools {
  state: AppState
  game?: Game
  panel: PadPanel | null
  setPanel: React.Dispatch<React.SetStateAction<PadPanel | null>>
  toggleFav: (g: Game) => void
  openFiche: () => void
  nameCollection: (current?: { id: string; name: string }) => void
}

export function usePadPanel({ state, game, panel, setPanel, toggleFav, openFiche, nameCollection, run, toast, play }: PanelOptions) {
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
        alt: () => nameCollection(c),
        run: () => void run(window.api.updateGame(game.id, { collectionIds: ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id] }))
      })),
      { key: 'nouvelle', label: '+ Nouvelle collection', run: () => nameCollection() }
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
          openFiche()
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, panel?.collections, panel?.confirm, collectionItems, state.collections, state.running, run, toggleFav, padPlan, toast, openFiche])

  // Le panneau défile avec la sélection, jusqu'aux dernières actions.
  useEffect(() => {
    if (panel) document.querySelector('.bp-details .bp-action.focus')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [panel?.index, panel?.collections])

  const input = (a: PadAction) => {
    if (!panel) return
    const item = panelItems[panel.index]
    if (a === 'up' || a === 'down') {
      play('move')
      setPanel((p) => p && { ...p, confirm: undefined, index: (p.index + (a === 'down' ? 1 : -1) + panelItems.length) % panelItems.length })
    } else if ((a === 'left' || a === 'right') && item?.adjust) {
      play('move')
      item.adjust(a === 'right' ? 1 : -1)
    } else if (a === 'a') {
      play('select')
      item?.run()
    } else if (a === 'x' && item?.alt) {
      play('select')
      item.alt()
    } else if (a === 'b' || a === 'y') {
      play('back')
      setPanel(panel.collections ? { index: PANEL_COLLECTIONS, collections: false } : null)
    }
  }
  return { items: panelItems, collectionItems, input }
}
