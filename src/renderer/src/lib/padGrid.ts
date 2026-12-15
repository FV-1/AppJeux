// Mode manette : défilement des grilles (Bibliothèque, Découvrir).
import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react'

const SLIDE_MS = 300
const SLIDE_EASE = 'cubic-bezier(.2, .8, .2, 1)'

/**
 * Seules les rangées proches de la sélection sont dessinées, à partir de `firstRow`, et la grille reste petite (pas de
 * marge géante au-dessus des rangées retirées). Le décalage affiché est donc relatif : dès la 4ᵉ rangée il ne change
 * plus d'un pas à l'autre, et une transition CSS ne voyait rien à animer, d'où le saut d'un coup. Ici chaque pas d'une
 * rangée glisse depuis la position visible juste avant (même au milieu d'un glissement), ramenée aux rangées dessinées
 * maintenant : la même animation de la première à la dernière rangée. Un saut de plusieurs rangées (lettre avec LT/RT,
 * filtre) se fait sans glisser : les rangées traversées ne sont pas dessinées.
 */
export function useGridWindow<T extends HTMLElement>(rowOf: number, rowH: number): { firstRow: number; ref: RefObject<T | null>; style: CSSProperties } {
  const firstRow = Math.max(0, rowOf - 2)
  const offset = (firstRow - Math.max(0, rowOf - 1)) * rowH
  const ref = useRef<T>(null)
  const prev = useRef({ rowOf, firstRow, offset })
  useLayoutEffect(() => {
    const p = prev.current
    prev.current = { rowOf, firstRow, offset }
    const el = ref.current
    if (!el?.animate || p.rowOf === rowOf) return
    const running = el.getAnimations()
    // Position visible avant ce pas : celle du glissement en cours (le style vient de changer, l'animation le cache encore).
    const shown = running.length ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 : p.offset
    for (const a of running) a.cancel()
    if (Math.abs(rowOf - p.rowOf) > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const from = shown + (firstRow - p.firstRow) * rowH
    if (from !== offset) el.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${offset}px)` }], { duration: SLIDE_MS, easing: SLIDE_EASE })
  }, [rowOf, firstRow, offset, rowH])
  return { firstRow, ref, style: { transform: `translateY(${offset}px)`, transition: 'none' } }
}
