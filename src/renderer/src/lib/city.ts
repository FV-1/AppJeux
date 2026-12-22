// La ville du disque dur (Statistiques) : chaque jeu installé est un immeuble.
// Sa hauteur suit sa taille, ses fenêtres s'allument selon la dernière partie.
import type { Game } from '@shared/types'
import { ago, playtime, size } from './format'

const DAY = 86_400_000
const GB = 1024 ** 3
/** Écart entre deux immeubles, et emprise au sol d'un immeuble (px). */
export const PLOT = 150
export const FOOT = 92
/** Hauteur du plus haut immeuble, au plus (px). */
const MAX_HEIGHT = 280

/** Lumière des fenêtres, de 0 (jamais lancé) à 1 (joué ces deux derniers jours). */
export function lightOf(g: Pick<Game, 'lastPlayedAt' | 'playtimeSec'>, now = Date.now()): number {
  if (!g.playtimeSec || !g.lastPlayedAt) return 0
  const days = (now - g.lastPlayedAt) / DAY
  return days < 2 ? 1 : days < 14 ? 0.8 : days < 60 ? 0.5 : days < 365 ? 0.25 : 0.1
}

export interface Building {
  game: Game
  gb: number
  /** Hauteur en px. */
  height: number
  /** Un étage pour 2 Go. */
  floors: number
  light: number
  /** Centre de l'emprise, la ville étant centrée sur 0. */
  x: number
  y: number
}

/** Immeubles du plus gros (au fond) au plus petit (devant), sur une grille presque carrée. */
export function cityLayout(games: Game[], now = Date.now()): { buildings: Building[]; cols: number; rows: number } {
  const list = games.filter((g) => (g.sizeBytes ?? 0) > 0).sort((a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0))
  const cols = Math.max(1, Math.ceil(Math.sqrt(list.length * 1.3)))
  const rows = Math.max(1, Math.ceil(list.length / cols))
  const maxGb = Math.max(1, ...list.map((g) => (g.sizeBytes ?? 0) / GB))
  const perGb = Math.min(4.4, MAX_HEIGHT / maxGb)
  return {
    cols,
    rows,
    buildings: list.map((game, i) => {
      const gb = (game.sizeBytes ?? 0) / GB
      return {
        game,
        gb,
        height: Math.max(12, Math.round(gb * perGb)),
        floors: Math.max(1, Math.round(gb / 2)),
        light: lightOf(game, now),
        x: ((i % cols) - (cols - 1) / 2) * PLOT,
        y: (Math.floor(i / cols) - (rows - 1) / 2) * PLOT
      }
    })
  }
}

/** Vue de la ville : zoom (1 : ville entière) et décalage à l'écran (px). */
export interface CityView {
  z: number
  x: number
  y: number
}
export const FULL_VIEW: CityView = { z: 1, x: 0, y: 0 }
export const MAX_ZOOM = 5

/** Le décalage reste dans le cadre `w` × `h` : jamais de vide au bord. */
export function panView(v: CityView, dx: number, dy: number, w: number, h: number): CityView {
  const clamp = (n: number, size: number) => Math.min(0, Math.max(size * (1 - v.z), n))
  return { z: v.z, x: clamp(v.x + dx, w), y: clamp(v.y + dy, h) }
}

/** Zoome d'un facteur en gardant sous le curseur (`px`, `py`) le point qui s'y trouve. */
export function zoomView(v: CityView, factor: number, px: number, py: number, w: number, h: number): CityView {
  const z = Math.min(MAX_ZOOM, Math.max(1, v.z * factor))
  if (z < 1.02) return FULL_VIEW
  const k = z / v.z
  return panView({ z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }, 0, 0, w, h)
}

/** La phrase de l'immeuble choisi. */
export function cityLine(b: Building, tallest: boolean): string {
  const g = b.game
  const weight = size(g.sizeBytes)
  if (!g.playtimeSec) return tallest ? `Le plus grand immeuble de la ville. ${weight}, et pas une seule lumière allumée.` : `Jamais habité. ${weight} de béton qui attendent quelqu'un.`
  if (b.light >= 1) return `Les lumières sont allumées : tu y étais ${ago(g.lastPlayedAt).toLowerCase()}.`
  if (b.light <= 0.1) return "Plus personne n'y est venu depuis plus d'un an."
  return `${playtime(g.playtimeSec)} passées à l'intérieur, dernière visite ${ago(g.lastPlayedAt).toLowerCase()}.`
}
