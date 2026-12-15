// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGridWindow } from './padGrid'

const animate = vi.fn()
beforeEach(() => {
  animate.mockReset()
  HTMLElement.prototype.animate = animate as never
  HTMLElement.prototype.getAnimations = () => []
  window.matchMedia = ((q: string) => ({ matches: false, media: q })) as never
})
afterEach(cleanup)

function Grid({ row }: { row: number }) {
  const { ref, style } = useGridWindow<HTMLDivElement>(row, 100)
  return <div ref={ref} data-testid="grid" style={style} />
}

/** Glissement lancé par le dernier pas : [départ, arrivée] en px. */
const slide = () => (animate.mock.lastCall?.[0] as { transform: string }[] | undefined)?.map((k) => Number(/-?\d+/.exec(k.transform)![0]))

describe('useGridWindow', () => {
  it('chaque pas d’une rangée glisse, même loin dans la grille où le décalage affiché ne change plus', () => {
    const { rerender, getByTestId } = render(<Grid row={0} />)
    rerender(<Grid row={1} />)
    expect(animate).not.toHaveBeenCalled()
    rerender(<Grid row={2} />)
    expect(slide()).toEqual([0, -100])
    for (let row = 3; row <= 8; row++) {
      animate.mockClear()
      rerender(<Grid row={row} />)
      // La rangée du haut retirée décale tout d'une rangée : le glissement part d'où était l'image, pas d'un saut.
      expect(slide()).toEqual([0, -100])
      expect(getByTestId('grid').style.transform).toBe('translateY(-100px)')
    }
    animate.mockClear()
    rerender(<Grid row={7} />)
    expect(slide()).toEqual([-200, -100])
    expect(getByTestId('grid').style.paddingTop).toBe('')
  })

  it('saute sans glisser quand la sélection franchit plusieurs rangées (lettre, filtre)', () => {
    const { rerender } = render(<Grid row={1} />)
    rerender(<Grid row={12} />)
    expect(animate).not.toHaveBeenCalled()
  })
})
