import { describe, expect, it } from 'vitest'
import { CARD_H, CARD_W, isCardFrame, trailerWindow } from './trailerCards'

/** Image de 32×18 dont chaque pixel vaut `px(x, y)` ([r, g, b]). */
const frame = (px: (x: number, y: number) => [number, number, number]) => {
  const out = new Uint8ClampedArray(CARD_W * CARD_H * 4)
  for (let y = 0; y < CARD_H; y++)
    for (let x = 0; x < CARD_W; x++) {
      const [r, g, b] = px(x, y)
      out.set([r, g, b, 255], (y * CARD_W + x) * 4)
    }
  return out
}
const inLogo = (x: number, y: number) => x >= 11 && x < 21 && y >= 6 && y < 12
// Bruit pseudo-aléatoire reproductible, comme la compression d'une vidéo.
const noise = (x: number, y: number) => ((x * 73 + y * 151 + x * y * 7) % 13) - 6

describe('isCardFrame', () => {
  it('reconnaît un logo sur fond noir, sur fond blanc ou sur une couleur unie', () => {
    expect(isCardFrame(frame((x, y) => (inLogo(x, y) ? [230, 120, 20] : [0, 0, 0])))).toBe(true)
    expect(isCardFrame(frame((x, y) => (inLogo(x, y) ? [200, 30, 40] : [254, 254, 254])))).toBe(true)
    expect(isCardFrame(frame((x, y) => (inLogo(x, y) ? [255, 255, 255] : [120, 20, 30])))).toBe(true)
    expect(isCardFrame(frame(() => [0, 0, 0]))).toBe(true)
  })
  it('ne prend pas une scène très sombre pour un carton', () => {
    expect(isCardFrame(frame((x, y) => {
      const v = 12 + noise(x, y)
      return [v, v, v + 4]
    }))).toBe(false)
  })
  it('ne prend pas une scène de jeu colorée pour un carton', () => {
    expect(isCardFrame(frame((x, y) => [x * 7, 80 + y * 6, 200 - x * 3]))).toBe(false)
  })
  it("ne conclut rien d'une image incomplète", () => {
    expect(isCardFrame(new Uint8ClampedArray(10))).toBe(false)
  })
})

describe('trailerWindow', () => {
  it('saute le début et le dernier quart des bandes-annonces', () => {
    const w = trailerWindow(64.8)
    expect(w.start).toBeCloseTo(9.72)
    expect(w.end).toBeCloseTo(48.6)
    expect(trailerWindow(200)).toEqual({ start: 15, end: 150 })
    expect(trailerWindow(20)).toEqual({ start: 3, end: 15 })
  })
  it('joue en entier une vidéo courte ou de durée inconnue', () => {
    expect(trailerWindow(12)).toEqual({ start: 0, end: 12 })
    expect(trailerWindow(NaN)).toEqual({ start: 0, end: Infinity })
    expect(trailerWindow(Infinity)).toEqual({ start: 0, end: Infinity })
  })
})
