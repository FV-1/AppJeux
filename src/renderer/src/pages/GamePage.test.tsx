// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { GamePage } from './GamePage'

beforeAll(() => {
  // La bannière lit la préférence « réduire les animations », absente de jsdom.
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

describe('Fiche d’un jeu', () => {
  it('garde Présentation et Médias en onglets, et ouvre les outils dans un panneau', async () => {
    const api = fakeApi({ gameDescription: async () => ({}) })
    const g = game('Hades', { fiche: { requirements: { minimum: [{ label: 'Mémoire vive', value: '4 GB' }], recommended: [] } } })
    renderWithApp(<GamePage id="Hades" />, appState({ games: [g] }))

    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Présentation', 'Médias'])
    expect(screen.queryByRole('dialog')).toBeNull()

    const settings = screen.getByRole('button', { name: 'Réglages' })
    // Chromium donne le focus au bouton cliqué ; jsdom non : on le fait à sa place.
    settings.focus()
    fireEvent.click(settings)
    expect(screen.getByRole('dialog', { name: 'Réglages' })).toBeTruthy()
    expect(settings.getAttribute('aria-expanded')).toBe('true')
    // La Présentation reste affichée derrière le panneau.
    expect(screen.getByRole('tab', { name: 'Présentation' }).getAttribute('aria-selected')).toBe('true')

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(settings)

    fireEvent.click(screen.getByRole('button', { name: 'Config requise' }))
    expect(await screen.findByText('Mémoire vive')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: "Ouvrir le dossier d'installation" }))
    expect(api.openFolder).toHaveBeenCalledWith(g.folder)
  })

  it('n’affiche pas la Config requise d’un jeu émulé', () => {
    fakeApi({ gameDescription: async () => ({}) })
    const g = game('Zelda', { emulation: { system: 'switch', file: 'C:\\Roms\\zelda.nsp' } as never })
    renderWithApp(<GamePage id="Zelda" />, appState({ games: [g] }))
    expect(screen.queryByRole('button', { name: 'Config requise' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Sauvegardes' })).toBeTruthy()
  })
})
