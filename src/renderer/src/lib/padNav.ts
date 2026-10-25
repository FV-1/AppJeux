// Mode manette : petits calculs de navigation partagés par ses écrans.

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Élément suivant / précédent d'une liste circulaire. */
export function cycle<T>(list: T[], cur: T, step: number): T {
  const i = list.indexOf(cur)
  return list[((i < 0 ? 0 : i) + step + list.length) % list.length]
}

/** Valeur la plus proche dans une liste, puis décalée d'un cran (sans boucler). */
export function nudge(list: number[], cur: number, step: number): number {
  const i = list.reduce((best, x, k) => (Math.abs(x - cur) < Math.abs(list[best] - cur) ? k : best), 0)
  return list[Math.max(0, Math.min(list.length - 1, i + step))]
}

/** Couleur #rrggbb en composantes ; l'accent par défaut si elle est illisible. */
export const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16) || 0x6b4eff
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
