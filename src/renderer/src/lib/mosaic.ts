// Mosaïque de l'Espace disque : une case par jeu, de surface proportionnelle à son Poids.
export interface Tile<T> {
  item: T
  x: number
  y: number
  w: number
  h: number
}

/** Part minimale du total donnée à une case : les tout petits jeux restent cliquables. */
const MIN_SHARE = 0.0025

/**
 * Découpe un cadre `W` × `H` (algorithme « squarified ») : des rangées posées sur le petit côté restant, fermées
 * dès qu'une case de plus les rendrait trop allongées. Du plus lourd (en haut à gauche) au plus léger.
 */
export function mosaic<T>(items: T[], weight: (t: T) => number, W: number, H: number): Tile<T>[] {
  const sum = items.reduce((n, t) => n + Math.max(0, weight(t)), 0)
  if (!items.length || W <= 0 || H <= 0) return []
  const floor = sum * MIN_SHARE || 1
  const list = items.map((item) => ({ item, v: Math.max(floor, weight(item)) })).sort((a, b) => b.v - a.v)
  const scale = (W * H) / list.reduce((n, t) => n + t.v, 0)
  const out: Tile<T>[] = []
  let [x, y, w, h, i] = [0, 0, W, H, 0]
  while (i < list.length) {
    const side = Math.min(w, h)
    let row: number[] = []
    let area = 0
    let best = Infinity
    while (i + row.length < list.length) {
      const next = [...row, list[i + row.length].v * scale]
      const total = area + next[next.length - 1]
      // Pire rapport longueur / largeur de la rangée.
      const worst = Math.max(...next.map((a) => Math.max((side * side * a) / (total * total), (total * total) / (side * side * a))))
      if (worst > best) break
      ;[row, area, best] = [next, total, worst]
    }
    const thick = area / side
    let at = 0
    row.forEach((a, j) => {
      const len = a / thick
      const { item } = list[i + j]
      out.push(w >= h ? { item, x, y: y + at, w: thick, h: len } : { item, x: x + at, y, w: len, h: thick })
      at += len
    })
    if (w >= h) [x, w] = [x + thick, w - thick]
    else [y, h] = [y + thick, h - thick]
    i += row.length
  }
  return out
}
