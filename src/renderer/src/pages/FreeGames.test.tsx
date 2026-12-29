// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FreeGame, FreeGamesState } from '@shared/freeGames'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { FreeGamesPage } from './FreeGames'
import { DiscoverGame } from './DiscoverGame'

afterEach(cleanup)
const H = 3600_000
const offer = (title: string, store: string, extra: Partial<FreeGame> = {}): FreeGame => ({ id: `${store}:${title}`, title, store, source: 'gamerpower', url: `https://exemple.fr/${title}`, ...extra })

describe('Jeux gratuits', () => {
  it('trie, filtre par boutique, signale les nouveautés et ouvre l’offre', async () => {
    const now = Date.now()
    const s: FreeGamesState = {
      busy: false, failed: ['steam'], checkedAt: now, fresh: ['GOG:Memoria'],
      items: [
        offer('Echo', 'Itch.io', { end: now + H }), offer('Memoria', 'GOG', { end: now + 90 * H }), offer('Unbeatable', 'Epic Games', { end: now + 5 * H, worth: '27,99 $' }),
        offer('Fini', 'GOG', { end: now - H }), offer('Jeu mystère', 'Epic Games', { mystery: true, start: now + 5 * H, end: now + 29 * H })
      ]
    }
    const api = fakeApi({ freeGames: async () => s })
    renderWithApp(<FreeGamesPage />, appState({ games: [game('Memoria')] }))
    await screen.findByText('Unbeatable')
    const titles = () => screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))
    expect(titles()).toEqual(['Unbeatable', 'Memoria', 'Echo', 'Jeu mystère'])
    const memoria = within(screen.getByRole('article', { name: 'Memoria' }))
    // Le badge arrive un rendu après les titres (offres marquées vues dans un effet) : on l'attend.
    expect(await memoria.findByText('Nouveau')).toBeTruthy()
    expect(memoria.getByText('Dans ta bibliothèque')).toBeTruthy()
    expect(api.freeGamesSeen).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/^Pas de réponse de Steam/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Itch\.io/ }))
    expect(titles()).toEqual(['Echo'])
    fireEvent.click(screen.getByRole('button', { name: 'Récupérer Echo sur Itch.io' }))
    expect(api.openExternal).toHaveBeenCalledWith('https://exemple.fr/Echo')
    expect(screen.getByRole('button', { name: 'Echo' })).toBeTruthy()
  })

  it('fiche d’un jeu offert : récupérer au lieu de télécharger, présentation de l’offre', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    const o = offer('Echo', 'Itch.io', { end: Date.now() + 5 * H, worth: '5,99 $' })
    const api = fakeApi({
      freeGameDetails: async () => ({ source: 'offer', name: 'Echo', summary: 'Un petit jeu.', description: 'Un petit jeu.', genres: [], categories: [], developers: [], publishers: [], screenshots: [], trailers: [], onSteam: false, free: false, comingSoon: false }),
      downloadSources: async () => [{ id: 'x', title: 'Echo', name: 'echo.rar', direct: true }]
    })
    renderWithApp(<DiscoverGame title="Echo" offer={o} />, appState())
    fireEvent.click(await screen.findByRole('button', { name: 'Récupérer sur Itch.io' }))
    expect(api.openExternal).toHaveBeenCalledWith(o.url)
    expect(api.freeGameDetails).toHaveBeenCalledWith(o.id)
    expect(screen.getByText('5,99 $')).toBeTruthy()
    expect(screen.getByText(/Présentation fournie avec l'offre/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Télécharger/ })).toBeNull()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Présentation'])
  })
})
