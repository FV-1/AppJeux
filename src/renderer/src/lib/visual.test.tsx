// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { game } from '../test/render'
import { useVisual } from './visual'

// Images fictives : chargées seulement quand le test le décide.
const created: { src: string; onload?: () => void }[] = []
class FakeImage {
  decoding = ''
  onload?: () => void
  onerror?: () => void
  set src(v: string) {
    created.push(this as unknown as { src: string; onload?: () => void })
    ;(this as unknown as { _src: string })._src = v
  }
  get src(): string {
    return (this as unknown as { _src: string })._src
  }
}

beforeEach(() => {
  created.length = 0
  globalThis.Image = FakeImage as unknown as typeof Image
})
afterEach(cleanup)

const animated = (id: string) =>
  game(id, {
    fiche: {
      cover: `appjeux://img/${id}/jaquette-sgdb.webp`,
      animated: { cover: true },
      posters: { cover: `appjeux://img/${id}/jaquette-apercu.webp` }
    }
  })

describe('useVisual', () => {
  it("garde l'aperçu fixe tant que l'animation n'est pas chargée en entier, puis l'affiche", async () => {
    const g = animated('valo')
    const { result } = renderHook(({ on }) => useVisual(g, 'cover', on), { initialProps: { on: true } })
    expect(result.current).toBe('appjeux://img/valo/jaquette-apercu.webp')
    expect(created.map((i) => i.src)).toEqual(['appjeux://img/valo/jaquette-sgdb.webp'])
    await act(async () => created[0].onload?.())
    expect(result.current).toBe('appjeux://img/valo/jaquette-sgdb.webp')
  })

  it("ne recharge pas une animation déjà chargée et la montre aussitôt", async () => {
    const g = animated('celeste')
    const first = renderHook(({ on }) => useVisual(g, 'cover', on), { initialProps: { on: true } })
    await act(async () => created[0].onload?.())
    first.rerender({ on: false })
    expect(first.result.current).toBe('appjeux://img/celeste/jaquette-apercu.webp')
    first.rerender({ on: true })
    expect(first.result.current).toBe('appjeux://img/celeste/jaquette-sgdb.webp')
    expect(created).toHaveLength(1)
  })

  it('ne charge rien pour une jaquette fixe', () => {
    const g = game('fixe', { fiche: { cover: 'appjeux://img/fixe/jaquette.jpg' } })
    const { result } = renderHook(() => useVisual(g, 'cover', true))
    expect(result.current).toBe('appjeux://img/fixe/jaquette.jpg')
    expect(created).toHaveLength(0)
  })
})
