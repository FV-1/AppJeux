// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DiscoverDetails } from '@shared/types'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { DiscoverGame } from './DiscoverGame'

afterEach(cleanup)
describe('Switch discovery fiche', () => {
  it('shows the score and the weight in the hero panel, and keeps editing and download panels out of discovery', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const d: DiscoverDetails = { system: 'switch', source: 'igdb', name: 'Demo Switch', summary: 'Explore an island and discover its secrets.', storyline: 'An adventure awaits the hero.', genres: ['Adventure'], categories: [], developers: [], publishers: [], screenshots: [], trailers: [], onSteam: false, free: false, comingSoon: false, rating: 90, releaseDate: '2020', downloadBytes: 1024 ** 3 }
    fakeApi({ discoverOther: async () => d, downloadSources: async () => [{ id: 'nx:demo:0', title: 'Demo Switch', name: 'technical-name.nsp', bytes: 1024 ** 3, direct: true }] })
    const { container } = renderWithApp(<DiscoverGame title="Demo Switch" />, appState())
    await screen.findByText('À propos du jeu')
    expect(screen.queryByRole('tab', { name: 'Fiche et visuels' })).toBeNull()
    expect(container.querySelector('.download-card')).toBeNull()
    expect(screen.getByText('Poids').closest('.hero-progress')).not.toBeNull()
    expect(screen.getByText('Note IGDB').closest('.hero-progress')).not.toBeNull()
    expect(container.querySelector('.switch-about')?.textContent).toContain('Explore an island')
    expect(screen.queryByText('technical-name.nsp')).toBeNull()
  })
})
