import { describe, expect, it } from 'vitest'
import { colorScore, contrast, hexToOklab, oklab, readableOn } from './color'

/** Image fictive : `share` de pixels de la couleur `main`, le reste de `rest`. */
function image(main: [number, number, number], rest: [number, number, number], share: number, n = 200): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const c = i < n * share ? main : rest
    const [L, A, B] = oklab(...c)
    out.push(Math.round(L * 1000), Math.round(A * 1000), Math.round(B * 1000))
  }
  return out
}

const RED: [number, number, number] = [200, 30, 40]
const BLUE: [number, number, number] = [30, 60, 200]
const GRAY: [number, number, number] = [60, 60, 60]

describe('colorScore', () => {
  it('préfère l’image qui contient le plus de la couleur visée', () => {
    const red = hexToOklab('#d0202a')
    expect(colorScore(image(RED, GRAY, 0.7), red)).toBeGreaterThan(colorScore(image(RED, GRAY, 0.2), red))
    expect(colorScore(image(RED, GRAY, 0.5), red)).toBeGreaterThan(colorScore(image(BLUE, GRAY, 0.5), red))
  })
  it('reconnaît un rouge sombre comme rouge plutôt qu’un gris de même luminosité', () => {
    const red = hexToOklab('#e02030')
    const darkRed = image([110, 15, 20], GRAY, 0.6)
    const gray = image([70, 70, 70], GRAY, 0.6)
    expect(colorScore(darkRed, red)).toBeGreaterThan(colorScore(gray, red))
  })
  it('pour le noir, la luminosité compte pleinement', () => {
    const black = hexToOklab('#000000')
    expect(colorScore(image([10, 10, 12], [230, 230, 230], 0.8), black)).toBeGreaterThan(colorScore(image([230, 230, 230], [10, 10, 12], 0.8), black))
  })
})

describe('contraste WCAG', () => {
  it('calcule les rapports connus', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrast('#6b7386', '#151922')).toBeLessThan(4.5)
    expect(contrast('#81899c', '#1d2230')).toBeGreaterThanOrEqual(4.5)
  })
  it('les accents proposés portent un texte lisible à 4,5:1', () => {
    for (const accent of ['#6B4EFF', '#2563EB', '#0E7490', '#15803D', '#C2410C', '#BE185D'])
      expect(contrast(readableOn(accent), accent)).toBeGreaterThanOrEqual(4.5)
  })
  it('choisit le texte sombre sur un accent clair', () => {
    expect(readableOn('#f7c467')).toBe('#0b0d12')
  })
})
