import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' }, nativeImage: {} }))
import { lightOfBitmap } from './coverTheme'

/** Image BGRA de pixels [b, g, r, a]. */
const bgra = (...px: number[][]) => Uint8Array.from(px.flat())

describe('Clarté d’une image', () => {
  it('ignore les pixels transparents et compte les pixels sombres', () => {
    const l = lightOfBitmap(bgra([0, 0, 0, 255], [255, 255, 255, 255], [255, 255, 255, 0], [255, 255, 255, 0]))!
    expect(l.dark).toBe(0.5)
    expect(l.light).toBeCloseTo(0.5, 2)
  })

  it('logo noir : tout sombre ; image vide : null', () => {
    expect(lightOfBitmap(bgra([10, 10, 10, 255], [0, 0, 0, 200]))).toEqual({ light: expect.any(Number), dark: 1 })
    expect(lightOfBitmap(bgra([255, 255, 255, 0]))).toBeNull()
  })
})
