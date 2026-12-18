// Bandes-annonces jouées en fond de bannière : sans les cartons de logos (éditeur, studio, classification d'âge)
// qui les ouvrent, les ponctuent et les referment.

/**
 * Passage joué en boucle : le début (classification d'âge, logos) et le dernier quart (carton final, date de
 * sortie, plateformes) sont laissés de côté. Une vidéo de moins de 20 s est jouée en entier.
 */
export function trailerWindow(duration: number): { start: number; end: number } {
  if (!Number.isFinite(duration) || duration <= 0) return { start: 0, end: Infinity }
  if (duration < 20) return { start: 0, end: duration }
  return { start: Math.min(15, Math.max(3, duration * 0.15)), end: duration * 0.75 }
}

/** Taille de l'image analysée : assez pour voir un logo sur un fond uni, assez petite pour ne rien coûter. */
export const CARD_W = 32
export const CARD_H = 18

/**
 * Image de carton (logo d'éditeur ou de studio, classification d'âge, écran noir ou blanc) : une seule teinte
 * sur au moins 60 % de l'image, et des bords parfaitement uniformes. Une scène de jeu, même très sombre, a
 * toujours un peu de dégradé ou de bruit sur ses bords. Mesuré sur des bandes-annonces Steam (Little Nightmares,
 * Outlast, It Takes Two) : les logos sont reconnus, aucune scène colorée n'est prise pour un carton.
 */
export function isCardFrame(rgba: ArrayLike<number>, w = CARD_W, h = CARD_H): boolean {
  const n = w * h
  if (rgba.length < n * 4) return false
  const lum = new Float32Array(n)
  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) {
    const y = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]
    lum[i] = y
    hist[Math.min(255, Math.floor(y))]++
  }
  // Teinte dominante : la valeur la plus fréquente, à ±2 près.
  let mode = 0
  let best = -1
  for (let v = 0; v < 256; v++) {
    let c = 0
    for (let k = Math.max(0, v - 2); k <= Math.min(255, v + 2); k++) c += hist[k]
    if (c > best) {
      best = c
      mode = v
    }
  }
  let flat = 0
  for (let i = 0; i < n; i++) if (Math.abs(lum[i] - mode) <= 4) flat++
  if (flat / n < 0.6) return false
  // Écart type de la luminosité sur le tour de l'image.
  let sum = 0
  let sq = 0
  let count = 0
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      if (x !== 0 && y !== 0 && x !== w - 1 && y !== h - 1) continue
      const v = lum[y * w + x]
      sum += v
      sq += v * v
      count++
    }
  const mean = sum / count
  return Math.sqrt(Math.max(0, sq / count - mean * mean)) <= 1.5
}
