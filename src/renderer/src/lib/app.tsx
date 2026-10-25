import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppState, Game } from '@shared/types'
import { errorMessage } from './format'
import { readableOn } from '@shared/color'

export type Route =
  | { page: 'home' }
  | { page: 'library'; query?: string; collectionId?: string }
  | { page: 'game'; id: string }
  | { page: 'validate' }
  | { page: 'storage' }
  | { page: 'discover' }
  | { page: 'downloads' }
  | { page: 'debug' }
  | { page: 'discoverGame'; appId?: number; title: string }
  /** Jeu Steam possédé mais pas installé (Bibliothèque › Sur Steam, non installés). */
  | { page: 'steamGame'; appId: number; title: string }
  | { page: 'settings'; section?: string }

interface Toast {
  id: number
  text: string
  error?: boolean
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
  toast(text: string, error?: boolean): void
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
  for (const k of ['settings', 'collections', 'candidates', 'steam', 'update', 'running', 'themeProgress'] as const) {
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

  const toast = useCallback((text: string, error = false) => {
    const id = nextId.current++
    // Une erreur reste affichée jusqu'à sa fermeture ; les plus anciennes cèdent la place au-delà de 4.
    // Un message déjà affiché n'est pas répété (ex. batterie faible à chaque entrée en mode manette).
    setToasts((t) => (t.some((x) => x.text === text) ? t : [...t, { id, text, error }].slice(-4)))
    // Mode manette : pas de souris pour fermer, l'erreur s'efface après 12 s.
    if (!error || padModeRef.current) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), error ? 12_000 : 3200)
  }, [])
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id))
  // Messages du processus principal (préparation de la manette au lancement…).
  useEffect(() => window.api.onNotice((n) => toast(n.text, n.error)), [toast])

  const [bigPicture, setBigPictureState] = useState(false)
  padModeRef.current = bigPicture
  const setBigPicture = useCallback((on: boolean) => {
    setBigPictureState(on)
    void window.api.setFullScreen(on)
  }, [])

  const actions = useMemo<Actions>(
    () => ({
      setBigPicture,
      go: (r, opts) => {
        if (opts?.replace) {
          setHistory((h) => ({ stack: [...h.stack.slice(0, h.i), r], i: h.i }))
          return
        }
        setHistory((h) => ({ stack: [...h.stack.slice(0, h.i + 1), r], i: h.i + 1 }))
        document.querySelector('.main')?.scrollTo({ top: 0 })
      },
      back: () => setHistory((h) => ({ ...h, i: Math.max(0, h.i - 1) })),
      forward: () => setHistory((h) => ({ ...h, i: Math.min(h.stack.length - 1, h.i + 1) })),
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

  const value = useMemo<Ctx>(
    () => ({
      ...actions,
      state,
      bigPicture,
      route: history.stack[history.i],
      canBack: history.i > 0,
      canForward: history.i < history.stack.length - 1,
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
            {t.text}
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
