import { describe, expect, it } from 'vitest'
import { uiZoom } from './zoom'

describe('uiZoom', () => {
  it('mode manette : toujours 1080 de haut, du 720p à la 4K', () => {
    expect(uiZoom({ width: 1280, height: 720 }, true)).toBe(0.67)
    expect(uiZoom({ width: 1920, height: 1080 }, true)).toBe(1)
    expect(uiZoom({ width: 2560, height: 1440 }, true)).toBe(1.33)
    expect(uiZoom({ width: 3840, height: 2160 }, true)).toBe(2)
  })
  it('mode manette : une taille choisie remplace l’automatique (1 = résolution réelle)', () => {
    expect(uiZoom({ width: 2560, height: 1440 }, true, 1)).toBe(1)
    expect(uiZoom({ width: 2560, height: 1440 }, true, 1.1)).toBe(1.1)
  })
  it('mode bureau automatique : 100 % jusqu’à 2560 × 1440, plus grand au-delà', () => {
    expect(uiZoom({ width: 1280, height: 720 }, false)).toBe(1)
    expect(uiZoom({ width: 2560, height: 1440 }, false)).toBe(1)
    expect(uiZoom({ width: 3840, height: 2160 }, false)).toBe(1.5)
    expect(uiZoom({ width: 5120, height: 1440 }, false)).toBe(1)
  })
  it('mode bureau : le réglage choisi l’emporte, dans des bornes raisonnables', () => {
    expect(uiZoom({ width: 1920, height: 1080 }, false, 1.25)).toBe(1.25)
    expect(uiZoom({ width: 1920, height: 1080 }, false, 9)).toBe(2)
  })
})
