// Ambiance aux couleurs du jeu : la couleur vive de la jaquette (celle de la barre lumineuse de la DualSense),
// en voile derrière le haut de l'Accueil et des fiches. Une page dit quel jeu elle montre (useAmbiance), le
// calque unique de la zone principale (components/Ambiance.tsx) suit.
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent } from 'react'
import type { Settings } from '@shared/types'

export type Rgb = [number, number, number]
export type AmbianceLevel = Settings['ambiance']

/** Opacité du voile pour une couleur de clarté moyenne (bleu #0097FF). */
const STRENGTH: Record<AmbianceLevel, number> = { off: 0, light: 0.16, strong: 0.3 }

/** Luminance relative (WCAG) d'une couleur RVB 0-255. */
export function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/**
 * Opacité du voile : la force du réglage, corrigée par la clarté de la couleur pour un effet égal d'un jeu à
 * l'autre. Un vert ou un jaune vifs sont atténués (le texte gris resterait sinon peu lisible), un violet ou un
 * bleu profonds renforcés (sinon on ne les verrait presque pas).
 */
export function ambianceOpacity(rgb: Rgb | null, level: AmbianceLevel): number {
  const strength = STRENGTH[level] ?? STRENGTH.light
  if (!rgb || !strength) return 0
  const factor = Math.min(1.4, Math.max(0.55, Math.sqrt(0.3 / Math.max(luminance(rgb), 0.01))))
  return Math.round(Math.min(0.6, strength * factor) * 1000) / 1000
}

/* ---------- Jeu suivi par le calque ---------- */

let target: string | null = null
const listeners = new Set<() => void>()

function setTarget(id: string | null) {
  if (id === target) return
  target = id
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** Jeu dont la couleur est affichée (null : aucun, le voile s'efface). */
export const useAmbianceTarget = () => useSyncExternalStore(subscribe, () => target)

/** La page montre ce jeu : le voile prend sa couleur tant qu'elle est affichée. */
export function useAmbiance(id: string | null | undefined) {
  useEffect(() => {
    setTarget(id ?? null)
    return () => setTarget(null)
  }, [id])
}

/** Arrêt sur une jaquette avant que la couleur change, puis délai avant de revenir au jeu mis en avant. */
const HOVER_MS = 300
const LEAVE_MS = 800

/**
 * Accueil : la couleur suit la jaquette survolée ou choisie au clavier (élément `[data-id]`), comme le fond
 * de la PS5, et revient au jeu mis en avant quand on quitte les jaquettes. À poser sur le conteneur de la page.
 */
export function useAmbianceFocus(featured: string | undefined) {
  const [focus, setFocus] = useState<string | null>(null)
  const pending = useRef<string | null>(null)
  const timer = useRef(0)
  useAmbiance(focus ?? featured)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const pick = (el: EventTarget | null) => {
    const id = (el instanceof Element && el.closest<HTMLElement>('[data-id]')?.dataset.id) || null
    if (id === pending.current) return
    pending.current = id
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setFocus(id), id ? HOVER_MS : LEAVE_MS)
  }
  return {
    onPointerOver: (e: PointerEvent) => pick(e.target),
    onPointerLeave: () => pick(null),
    onFocus: (e: FocusEvent) => pick(e.target)
  }
}

/* ---------- Couleur d'un jeu ---------- */

const colors = new Map<string, Promise<Rgb | null>>()

/** Couleur vive de la jaquette, gardée pendant la session (la clé suit la jaquette : une nouvelle image est relue). */
export function coverColorOf(id: string, cover: string): Promise<Rgb | null> {
  const key = id + '|' + cover
  let p = colors.get(key)
  if (!p) {
    p = window.api.coverColor(id).catch(() => null)
    colors.set(key, p)
  }
  return p
}
