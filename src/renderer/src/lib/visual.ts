// Visuels animés (SteamGridDB) : décoder une image animée en continu coûte cher, et une même jaquette
// s'affiche à beaucoup d'endroits. On montre donc partout un aperçu fixe (première image, allégée),
// et l'animation seulement là où on la regarde : survol, sélection, bannière de la Fiche.
import { useEffect, useState } from 'react'
import type { Game, VisualKind } from '@shared/types'

/** Largeur de l'aperçu fixe : assez pour l'affichage le plus grand où il sert. */
const POSTER_WIDTH: Record<VisualKind, number> = { cover: 420, hero: 1280, logo: 640 }

const pending = new Set<string>()

async function makePoster(gameId: string, kind: VisualKind, src: string): Promise<void> {
  const key = `${gameId}:${kind}:${src}`
  if (pending.has(key)) return
  pending.add(key)
  try {
    const blob = await (await fetch(src)).blob()
    const frame = await createImageBitmap(blob) // première image de l'animation
    const w = Math.min(POSTER_WIDTH[kind], frame.width)
    const h = Math.round((frame.height * w) / frame.width)
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.drawImage(frame, 0, 0, w, h)
    frame.close()
    const out = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 })
    await window.api.savePoster(gameId, kind, new Uint8Array(await out.arrayBuffer()))
  } catch (err) {
    console.warn('Aperçu fixe impossible', err)
  }
}

/**
 * Adresse d'un visuel à afficher : l'original s'il doit bouger (`animate`) ou s'il n'est pas animé,
 * sinon son aperçu fixe (fabriqué une fois, à la première demande).
 */
export function visual(g: Game, kind: VisualKind, animate = false): string | undefined {
  const src = g.fiche?.[kind]
  if (!src || animate || !g.fiche?.animated?.[kind]) return src
  const poster = g.fiche.posters?.[kind]
  if (poster) return poster
  void makePoster(g.id, kind, src)
  return src
}

/** Bannière (ou à défaut jaquette), fixe ou animée. */
export const heroOf = (g: Game, animate = false) => visual(g, 'hero', animate) ?? visual(g, 'cover', animate)

/**
 * Valeur qui ne change qu'après être restée stable `ms` millisecondes : pendant une navigation rapide,
 * on n'anime (donc ne charge) pas chaque jaquette survolée, seulement celle où l'on s'arrête.
 */
export function useSettled<T>(value: T, ms = 800): T | undefined {
  const [settled, setSettled] = useState<T>()
  useEffect(() => {
    setSettled(undefined)
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}
