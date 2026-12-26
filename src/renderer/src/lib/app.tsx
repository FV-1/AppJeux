import type { FreeGame } from '@shared/freeGames'
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppState, Game } from '@shared/types'
import { errorMessage } from './format'
import { readableOn } from '@shared/color'
import type { Sort } from '../components/LibraryViews'

export type Route =
  | { page: 'home' }
  /** `sort` et `sel` : vue de départ choisie (liens « Tout voir » de l'Accueil), à la place de la dernière vue gardée. */
  | { page: 'library'; query?: string; collectionId?: string; sort?: Sort; sel?: Record<string, string[]> }
  | { page: 'game'; id: string }
  | { page: 'validate' }
  | { page: 'storage' }
  | { page: 'discover' }
  | { page: 'free' }
  /** Fiche d'un jeu offert ; l'offre est gardée même si elle se termine pendant la lecture. */
  | { page: 'freeGame'; offer: FreeGame }
  | { page: 'downloads' }
  | { page: 'debug' }
  | { page: 'discoverGame'; appId?: number; title: string }
  /** Jeu Steam possédé mais pas installé (Bibliothèque › Sur Steam, non installés). */
  | { page: 'steamGame'; appId: number; title: string }
  | { page: 'settings'; section?: string }
  | { page: 'stats' }
  | { page: 'cards'; gameId?: string }

/** Bouton d'action d'un message (ex. « Annuler » après un retrait). */
export interface ToastAction {
  label: string
  onClick: () => void
}

interface Toast {
  id: number
  text: string
  error?: boolean
  action?: ToastAction
}

interface Ctx {
  state: AppState
  route: Route
  /** `replace` : remplace la page courante au lieu d'en ajouter une à l'historique (frappe dans la recherche). */
  go(r: Route, opts?: { replace?: boolean }): void
  back(): void
  forward(): void
  canBack: boolean
  canForward: boolean
  /** Page d'avant dans l'historique (pour revenir exactement d'où l'on vient). */
  previous?: Route
  /** `action` : bouton dans le message ; le message reste alors 8 s. */
  toast(text: string, error?: boolean, action?: ToastAction): void
  /** Exécute une action de l'API et affiche l'erreur éventuelle. */
  run<T>(p: Promise<T>, success?: string): Promise<T | undefined>
  game(id: string): Game | undefined
  /** Mode manette (plein écran). */
  bigPicture: boolean
  setBigPicture(on: boolean): void
}

/** Actions qui ne changent jamais : un composant qui n'utilise qu'elles n'est pas redessiné à chaque mise à jour de l'état. */
export type Actions = Pick<Ctx, 'go' | 'back' | 'forward' | 'toast' | 'run' | 'setBigPicture'>

const AppCtx = createContext<Ctx | null>(null)
const ActionsCtx = createContext<Actions | null>(null)

export function useApp(): Ctx {
  const c = useContext(AppCtx)
  if (!c) throw new Error('AppProvider manquant')
  return c
}

/** Pour les éléments répétés (jaquettes, lignes) : seulement les actions, stables d'un rendu à l'autre. */
export function useActions(): Actions {
  const c = useContext(ActionsCtx)
  if (!c) throw new Error('AppProvider manquant')
  return c
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/**
 * Nouvel état reçu du processus principal : chaque jeu (et les réglages, collections…) inchangé garde son
 * ancien objet. Les composants mémorisés (jaquettes, lignes) ne sont ainsi redessinés que pour les jeux
 * qui ont vraiment changé, au lieu de toute la bibliothèque à chaque favori ou note enregistrée.
 */
export function reconcile(prev: AppState, next: AppState): AppState {
  const old = new Map(prev.games.map((g) => [g.id, g]))
  const games = next.games.map((g) => {
    const p = old.get(g.id)
    return p && same(p, g) ? p : g
  })
  const out = { ...next, games: games.length === prev.games.length && games.every((g, i) => g === prev.games[i]) ? prev.games : games }
  for (const k of ['settings', 'collections', 'candidates', 'steam', 'update', 'running', 'themeProgress', 'cards'] as const) {
    if (same(prev[k], next[k])) (out as Record<string, unknown>)[k] = prev[k]
  }
  return out
}

export function AppProvider({ initial, children }: { initial: AppState; children: ReactNode }) {
  const [state, setState] = useState(initial)
  const [history, setHistory] = useState<{ stack: Route[]; i: number }>({ stack: [{ page: 'home' }], i: 0 })
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)
  const padModeRef = useRef(false)

  useEffect(() => window.api.onState((next) => setState((prev) => reconcile(prev, next))), [])

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', state.settings.accent)
    // Texte posé sur l'accent : blanc ou sombre, le plus contrasté des deux (WCAG 1.4.3).
    document.documentElement.style.setProperty('--on-accent', readableOn(state.settings.accent))
    const min = { small: '140px', medium: '168px', large: '210px' }[state.settings.coverSize]
    document.documentElement.style.setProperty('--cover-min', min)
  }, [state.settings.accent, state.settings.coverSize])

  const toast = useCallback((text: string, error = false, action?: ToastAction) => {
    const id = nextId.current++
    // Une erreur reste affichée jusqu'à sa fermeture ; les plus anciennes cèdent la place au-delà de 4.
    // Un message déjà affiché n'est pas répété (ex. batterie faible à chaque entrée en mode manette).
    setToasts((t) => (t.some((x) => x.text === text && !action) ? t : [...t, { id, text, error, action }].slice(-4)))
    // Mode manette : pas de souris pour fermer, l'erreur s'efface après 12 s. Un message avec bouton reste 8 s.
    if (!error || padModeRef.current) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 12_000 : action ? 8000 : 3200)
  }, [])
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))
  // Messages du processus principal (préparation de la manette au lancement…).
  useEffect(() => window.api.onNotice((n) => toast(n.text, n.error)), [toast])

  // Boutons Précédent / Suivant de la souris, et Alt + ← / → (hors mode manette, qui a sa propre navigation).
  useEffect(() => {
    const onMouse = (e: MouseEvent) => {
      if (padModeRef.current || (e.button !== 3 && e.button !== 4)) return
      e.preventDefault()
      if (e.type === 'mouseup') (e.button === 3 ? actionsRef.current.back : actionsRef.current.forward)()
    }
    const onKey = (e: KeyboardEvent) => {
      if (padModeRef.current || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
      e.preventDefault()
      ;(e.key === 'ArrowLeft' ? actionsRef.current.back : actionsRef.current.forward)()
    }
    window.addEventListener('mousedown', onMouse)
    window.addEventListener('mouseup', onMouse)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onMouse)
      window.removeEventListener('mouseup', onMouse)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const [bigPicture, setBigPictureState] = useState(false)
  padModeRef.current = bigPicture
  const setBigPicture = useCallback((on: boolean) => {
    setBigPictureState(on)
    void window.api.setFullScreen(on)
  }, [])

  // Position de défilement de chaque page de l'historique : Précédent / Suivant y ramène.
  const scrolls = useRef<number[]>([])
  const restoring = useRef(false)
  const historyRef = useRef(history)
  historyRef.current = history
  const saveScroll = () => {
    scrolls.current[historyRef.current.i] = document.querySelector('.main')?.scrollTop ?? 0
  }
  useLayoutEffect(() => {
    const main = document.querySelector('.main')
    if (!main) return
    const target = restoring.current ? (scrolls.current[history.i] ?? 0) : 0
    restoring.current = false
    // La page peut s'afficher en plusieurs temps (écran chargé à la demande, images) : quelques essais.
    let tries = 0
    const apply = () => {
      main.scrollTop = target
      if (Math.abs(main.scrollTop - target) > 2 && ++tries < 20) requestAnimationFrame(apply)
    }
    apply()
  }, [history.i])

  const actions = useMemo<Actions>(
    () => ({
      setBigPicture,
      go: (r, opts) => {
        if (opts?.replace) {
          setHistory((h) => ({ stack: [...h.stack.slice(0, h.i), r], i: h.i }))
          return
        }
        saveScroll()
        scrolls.current = scrolls.current.slice(0, historyRef.current.i + 1)
        setHistory((h) => ({ stack: [...h.stack.slice(0, h.i + 1), r], i: h.i + 1 }))
      },
      back: () => {
        if (historyRef.current.i === 0) return
        saveScroll()
        restoring.current = true
        setHistory((h) => ({ ...h, i: Math.max(0, h.i - 1) }))
      },
      forward: () => {
        if (historyRef.current.i >= historyRef.current.stack.length - 1) return
        saveScroll()
        restoring.current = true
        setHistory((h) => ({ ...h, i: Math.min(h.stack.length - 1, h.i + 1) }))
      },
      toast,
      run: async (p, success) => {
        try {
          const r = await p
          if (success) toast(success)
          return r
        } catch (err) {
          toast(errorMessage(err), true)
          return undefined
        }
      }
    }),
    [toast, setBigPicture]
  )
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  const value = useMemo<Ctx>(
    () => ({
      ...actions,
      state,
      bigPicture,
      route: history.stack[history.i],
      canBack: history.i > 0,
      canForward: history.i < history.stack.length - 1,
      previous: history.i > 0 ? history.stack[history.i - 1] : undefined,
      game: (id) => state.games.find((g) => g.id === id)
    }),
    [actions, state, history, bigPicture]
  )

  return (
    <ActionsCtx.Provider value={actions}>
    <AppCtx.Provider value={value}>
      {children}
      <div className={'toasts' + (bigPicture ? ' tv' : '')} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={'toast' + (t.error ? ' error' : '')} role={t.error ? 'alert' : undefined}>
            <span className="grow">{t.text}</span>
            {t.action && (
              <button
                className="toast-action"
                onClick={() => {
                  dismiss(t.id)
                  t.action!.onClick()
                }}
              >
                {t.action.label}
              </button>
            )}
            {t.error && (
              <button className="toast-close" aria-label="Fermer le message" onClick={() => dismiss(t.id)}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
    </ActionsCtx.Provider>
  )
}
