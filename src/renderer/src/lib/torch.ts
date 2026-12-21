// Mode lampe torche : sur la fiche d'un jeu d'horreur, la page est dans le noir et la souris l'éclaire.
import type { Game } from '@shared/types'

/** Jeu d'horreur, d'après les thèmes de sa Fiche (IGDB). */
export const isHorror = (g: Pick<Game, 'fiche'>): boolean => !!g.fiche?.themes?.includes('Horreur')

/** Rayon du faisceau en px selon la batterie (0 à 100) : 280 pleine, 0 vide. */
export const torchRadius = (battery: number): number => (battery > 0 ? Math.round(120 + Math.min(100, battery) * 1.6) : 0)

const MESSAGES = ['Ne te retourne pas.', "Il t'entend.", "Tu n'es pas seul.", 'Ne lâche jamais ta lampe.', 'Reste dans la lumière.', 'Ils sortent quand il fait noir.']

/** Message écrit dans le noir, toujours le même pour un jeu. */
export function torchMessage(id: string): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return MESSAGES[h % MESSAGES.length]
}

/** Cachettes des yeux, en % de la zone éclairable (le coin de la batterie, en bas à droite, reste libre). */
export const EYE_SPOTS: readonly (readonly [number, number])[] = [
  [84, 58],
  [12, 86],
  [92, 30],
  [48, 88],
  [70, 12],
  [30, 60],
  [6, 38]
]

type Point = { x: number; y: number }
const spotAt = (i: number, w: number, h: number): Point => ({ x: (EYE_SPOTS[i][0] / 100) * w, y: (EYE_SPOTS[i][1] / 100) * h })

/** Les yeux sont pris dans le faisceau. */
export function eyesLit(spot: number, beam: Point, w: number, h: number, radius: number): boolean {
  const e = spotAt(spot, w, h)
  return radius > 0 && Math.hypot(e.x - beam.x, e.y - beam.y) < radius * 0.85 + 30
}

/** Nouvelle cachette, hors de portée du faisceau. */
export function nextSpot(spot: number, beam: Point, w: number, h: number, radius: number, rand = Math.random): number {
  const far = EYE_SPOTS.map((_, i) => i).filter((i) => {
    const p = spotAt(i, w, h)
    return i !== spot && Math.hypot(p.x - beam.x, p.y - beam.y) > radius + 160
  })
  return far.length ? far[Math.floor(rand() * far.length)] : (spot + 3) % EYE_SPOTS.length
}
