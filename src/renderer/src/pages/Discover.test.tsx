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
    const d: DiscoverState = { busy: false, total: 5, resolved: 5, detailed: 5, withSteam: 5, scored: 0, scorable: 0, items: [
      { title: 'PC Adventure', appId: 10, comingSoon: true },
      { title: 'Grand Theft Auto V', appId: 20, genres: ['Action'] },
      { title: 'Hollow Knight Silksong', appId: 30, genres: ['Adventure'] },
      { title: 'LEGO Star Wars', appId: 40, genres: ['Adventure'] },
      { title: 'Tiny Puzzle', appId: 50, genres: ['Puzzle'] },
      { title: 'Super Mario Odyssey · Nintendo Switch', name: 'Super Mario Odyssey', system: 'switch', notFound: true, switchExclusive: true },
      { title: 'LEGO Star Wars · Nintendo Switch', name: 'LEGO Star Wars', system: 'switch', notFound: true },
      { title: 'Tiny Puzzle · Nintendo Switch', name: 'Tiny Puzzle', system: 'switch', notFound: true }
    ] }
    fakeApi({ discoverState: async () => d })
    const { container } = renderWithApp(<Discover />, appState())
    const pcFilters = await screen.findByRole('group', { name: 'Filtres PC' })
    const visibleTitles = () => [...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)
    expect(within(pcFilters).getByRole('button', { name: /^AAA/ }).textContent).toContain('1')
    fireEvent.click(within(pcFilters).getByRole('button', { name: /^AAA/ }))
    expect(visibleTitles()).toEqual(['Grand Theft Auto V'])
    fireEvent.click(within(pcFilters).getByRole('button', { name: /^Grandes licences/ }))
    expect(visibleTitles()).toEqual(['Grand Theft Auto V', 'Hollow Knight Silksong', 'LEGO Star Wars'])
    fireEvent.click(screen.getByRole('button', { name: 'Filtres' }))
    const dialog = screen.getByRole('dialog', { name: 'Filtres' })
    fireEvent.click(within(dialog).getByRole('button', { name: /^Grand Theft Auto/ }))
    expect(visibleTitles()).toEqual(['Grand Theft Auto V'])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tout effacer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Filtres' }))
    fireEvent.click(within(pcFilters).getByRole('button', { name: /^Tous/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Trier les jeux' }))
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Grandes licences en premier' }))
    expect(visibleTitles()).toEqual(['Grand Theft Auto V', 'Hollow Knight Silksong', 'LEGO Star Wars', 'PC Adventure', 'Tiny Puzzle'])
    fireEvent.click(screen.getByRole('button', { name: /^À venir/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un jeu' }), { target: { value: 'Adventure' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Nintendo Switch' }))
    const filters = screen.getByRole('group', { name: 'Filtres Switch' })
    expect(container.textContent).not.toContain('Téléchargements vers Eden')
    expect(container.textContent).not.toContain('3 jeux Nintendo Switch')
    expect(within(filters).getByRole('button', { name: /^Tous/ }).textContent).toContain('3')
    expect(screen.queryByRole('group', { name: 'Filtres PC' })).toBeNull()
    expect(within(filters).queryByRole('button', { name: /^AAA/ })).toBeNull()
    expect(screen.getByRole('textbox').getAttribute('value')).toBe('')
    fireEvent.click(within(filters).getByRole('button', { name: /^Grandes licences/ }))
    expect([...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)).toEqual(['LEGO Star Wars', 'Super Mario Odyssey'])
    fireEvent.click(within(filters).getByRole('button', { name: /^Exclusivités Switch/ }))
    expect([...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)).toEqual(['Super Mario Odyssey'])
    fireEvent.click(screen.getByRole('radio', { name: 'PC' }))
    expect(screen.getByRole('textbox').getAttribute('value')).toBe('Adventure')
    expect(screen.getByRole('button', { name: /^À venir/ }).getAttribute('aria-pressed')).toBe('true')
    expect(container.textContent).not.toMatch(/prix|promo|€|gratuits/i)
    fireEvent.click(screen.getByRole('radio', { name: 'Nintendo Switch' }))
    expect(screen.getByRole('button', { name: /^Exclusivités Switch/ }).getAttribute('aria-pressed')).toBe('true')
  })
  it('sorts PC games by Metacritic score, unrated games last, with the score on the cover', async () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
    const d: DiscoverState = { busy: false, total: 4, resolved: 4, detailed: 4, withSteam: 4, scored: 3, scorable: 4, items: [
      { title: 'Alpha', appId: 1, metascore: 71, metascoreChecked: true },
      { title: 'Beta', appId: 2, metascoreChecked: true },
      { title: 'Gamma', appId: 3, metascore: 93, metascoreChecked: true },
      { title: 'Delta', appId: 4 }
    ] }
    fakeApi({ discoverState: async () => d })
    const { container } = renderWithApp(<Discover />, appState())
    // La vue du test précédent (plateforme, recherche, filtre) est gardée d'une visite à l'autre : on la remet à zéro.
    fireEvent.click(await screen.findByRole('radio', { name: 'PC' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Rechercher un jeu' }), { target: { value: '' } })
    fireEvent.click(within(screen.getByRole('group', { name: 'Filtres PC' })).getByRole('button', { name: /^Tous/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Trier les jeux' }))
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Score Metacritic' }))
    expect([...container.querySelectorAll('.grid .tile-name')].map(e => e.textContent)).toEqual(['Gamma', 'Alpha', 'Beta', 'Delta'])
    expect([...container.querySelectorAll('.grid .badge-meta')].map(e => e.textContent)).toEqual(['93', '71'])
    expect(container.querySelector('.grid .badge-meta')?.className).toContain('ok')
    expect(screen.getByText(/Relevé des scores Metacritic… 3 \/ 4 jeux/)).toBeTruthy()
  })
})
