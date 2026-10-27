// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { game } from '../test/render'
import { LibraryGrid } from './PadViews'

afterEach(cleanup)
describe('Grille manette sur une grande bibliothèque', () => {
  it('garde la sélection visible à la fin et limite les jaquettes montées aux rangées proches', () => {
    const games = Array.from({ length: 1000 }, (_, i) => game(String(i)))
    const { container, rerender } = render(<LibraryGrid games={games} index={0} gridFocus cols={5} sort="Nom" chips={[]} bar={null} filter="all" query="" />)
    expect(container.querySelectorAll('.bp-card').length).toBeLessThan(50)
    rerender(<LibraryGrid games={games} index={997} gridFocus cols={5} sort="Nom" chips={[]} bar={null} filter="all" query="" />)
    expect(container.querySelector('.bp-card.focus .bp-card-name')?.textContent).toBe('997')
    expect(container.querySelectorAll('.bp-card').length).toBeLessThan(50)
    expect(container.querySelector('.bp-lib-grid')?.getAttribute('style')).not.toContain('padding-top')
  })
})
