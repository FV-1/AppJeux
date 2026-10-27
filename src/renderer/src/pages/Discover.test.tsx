// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DiscoverState } from '@shared/types'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { Discover } from './Discover'

afterEach(cleanup)
describe('Discover platform filters', () => {
  it('separates platform filters and remembers each platform view without prices', async () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
    Element.prototype.scrollIntoView = vi.fn()
    const d: DiscoverState = { busy: false, total: 1, resolved: 1, detailed: 1, withSteam: 1, items: [
      { title: 'PC Adventure', appId: 10, comingSoon: true },
      { title: 'Super Mario Odyssey · Nintendo Switch', name: 'Super Mario Odyssey', system: 'switch', notFound: true, switchExclusive: true },
      { title: 'LEGO Star Wars · Nintendo Switch', name: 'LEGO Star Wars', system: 'switch', notFound: true },
      { title: 'Tiny Puzzle · Nintendo Switch', name: 'Tiny Puzzle', system: 'switch', notFound: true }
    ] }
    fakeApi({ discoverState: async () => d })
    const { container } = renderWithApp(<Discover />, appState())
    await screen.findByRole('group', { name: 'Filtres PC' })
    fireEvent.click(screen.getByRole('button', { name: /^À venir/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un jeu' }), { target: { value: 'Adventure' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Nintendo Switch' }))
    const filters = screen.getByRole('group', { name: 'Filtres Switch' })
    expect(container.textContent).not.toContain('Téléchargements vers Eden')
    expect(container.textContent).not.toContain('3 jeux Nintendo Switch')
    expect(within(filters).getByRole('button', { name: /^Tous/ }).textContent).toContain('3')
    expect(screen.queryByRole('group', { name: 'Filtres PC' })).toBeNull()
    expect(screen.getByRole('textbox').getAttribute('value')).toBe('')
    fireEvent.click(within(filters).getByRole('button', { name: /^Grandes licences/ }))
    expect([...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)).toEqual(['LEGO Star Wars', 'Super Mario Odyssey'])
    fireEvent.click(within(filters).getByRole('button', { name: /^Exclusivités Switch/ }))
    expect([...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)).toEqual(['Super Mario Odyssey'])
    fireEvent.click(screen.getByRole('tab', { name: 'PC' }))
    expect(screen.getByRole('textbox').getAttribute('value')).toBe('Adventure')
    expect(screen.getByRole('button', { name: /^À venir/ }).getAttribute('aria-pressed')).toBe('true')
    expect(container.textContent).not.toMatch(/prix|promo|€|gratuits/i)
    fireEvent.click(screen.getByRole('tab', { name: 'Nintendo Switch' }))
    expect(screen.getByRole('button', { name: /^Exclusivités Switch/ }).getAttribute('aria-pressed')).toBe('true')
  })
})
