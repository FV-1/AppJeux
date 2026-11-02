import { describe, expect, it } from 'vitest'
import { averageColor, composeIcon, contentBox, iconSize, keyLightBackground, nearestScale, solidBackground, squareCrop } from './cardArt'

/** Image BGRA `w` × `h` remplie de `bg`, avec un rectangle `fg` (prémultiplié). */
function image(w: number, h: number, bg: number[], rect?: { x: number; y: number; w: number; h: number; c: number[] }): Uint8Array {
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = rect && x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h
      out.set(inside ? rect.c : bg, (y * w + x) * 4)
    }
  return out
}

describe('Images des cartes au même format', () => {
  it('retire les bords transparents', () => {
    const bmp = image(20, 10, [0, 0, 0, 0], { x: 5, y: 2, w: 6, h: 4, c: [10, 20, 30, 255] })
    expect(contentBox(bmp, 20, 10)).toEqual({ x: 5, y: 2, width: 6, height: 4 })
  })

  it('retire un fond uni des quatre coins (icône sur fond blanc)', () => {
    const bmp = image(30, 30, [255, 255, 255, 255], { x: 10, y: 8, w: 5, h: 12, c: [20, 40, 200, 255] })
    expect(solidBackground(bmp, 30, 30)).toEqual([255, 255, 255])
    expect(contentBox(bmp, 30, 30)).toEqual({ x: 10, y: 8, width: 5, height: 12 })
    expect(keyLightBackground(bmp, 30, 30)).toBe(true)
    expect(bmp[3]).toBe(0)
    expect(bmp[(10 * 30 + 12) * 4 + 3]).toBe(255)
  })

  it('photo sans fond uni : rien n’est retiré, pas de fond sombre effacé', () => {
    const bmp = image(10, 10, [0, 0, 0, 255], { x: 0, y: 0, w: 5, h: 10, c: [90, 120, 30, 255] })
    expect(solidBackground(bmp, 10, 10)).toBeNull()
    expect(contentBox(bmp, 10, 10)).toEqual({ x: 0, y: 0, width: 10, height: 10 })
    const dark = image(10, 10, [5, 5, 5, 255], { x: 3, y: 3, w: 3, h: 3, c: [200, 0, 0, 255] })
    expect(keyLightBackground(dark, 10, 10)).toBe(false)
  })

  it('pixel art : agrandi sans lissage, chaque pixel devient un carré net', () => {
    const bmp = new Uint8Array([1, 2, 3, 255, 9, 9, 9, 255])
    const out = nearestScale(bmp, 2, 1, 3)
    expect(out.length).toBe(6 * 3 * 4)
    expect(Array.from(out.slice(0, 4))).toEqual([1, 2, 3, 255])
    expect(Array.from(out.slice((2 * 6 + 2) * 4, (2 * 6 + 2) * 4 + 4))).toEqual([1, 2, 3, 255])
    expect(Array.from(out.slice((2 * 6 + 3) * 4, (2 * 6 + 3) * 4 + 4))).toEqual([9, 9, 9, 255])
  })

  it('recadrage au carré : centré, ou vers le haut pour un portrait', () => {
    expect(squareCrop(1920, 1080)).toEqual({ x: 420, y: 0, width: 1080, height: 1080 })
    expect(squareCrop(600, 1000, 0.18)).toEqual({ x: 0, y: 72, width: 600, height: 600 })
  })

  it('icône : même marge quelle que soit sa taille, posée au centre d’un fond opaque de sa couleur', () => {
    expect(iconSize(40, 20, 100)).toEqual({ width: 80, height: 40 })
    expect(iconSize(800, 1600, 100)).toEqual({ width: 40, height: 80 })
    const fg = image(4, 4, [0, 0, 200, 255])
    expect(averageColor(fg)).toEqual([200, 0, 0])
    const out = composeIcon(fg, 4, 4, 20)
    expect(out.length).toBe(20 * 20 * 4)
    expect(out[3]).toBe(255)
    // Centre : l'icône ; coin : un fond rouge sombre, jamais gris.
    expect(Array.from(out.slice((10 * 20 + 10) * 4, (10 * 20 + 10) * 4 + 3))).toEqual([0, 0, 200])
    expect(out[2]).toBeGreaterThan(out[0])
  })
})
