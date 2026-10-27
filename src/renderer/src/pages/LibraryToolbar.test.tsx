// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { Library } from './Library'

afterEach(cleanup)
const games = [game('pc', { sizeBytes: 5 * 1024 ** 3, fiche: { genres: ['Adventure'] } }), game('switch', { favorite: true, collectionIds: ['coop'], fiche: { genres: ['Action'] }, emulation: { system: 'switch', emulatorId: 'eden', file: 'C:\\Switch\\game.nsp', format: 'nsp' } })]
const state = () => appState({ games, collections: [{ id: 'coop', name: 'Soirée coop' }] })

describe('Library toolbar organization', () => {
  it('keeps management actions in menus and retains add, scan, selection and view actions', async () => {
    const api = fakeApi({ emulators: async () => [] })
    const { container } = renderWithApp(<Library query="" />, state())
    expect(container.querySelector('.page-head .sub')?.textContent).toBe('2 jeux')
    expect(screen.queryByText('Rescanner')).toBeNull()
    expect(screen.queryByText('Au hasard')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rescanner' }))
    expect(api.scan).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Affichage' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Liste' }))
    expect(api.updateSettings).toHaveBeenCalledWith({ libraryView: 'list' })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Jeu PC' }))
    expect(api.addGameManually).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Jeu émulé' }))
    expect(await screen.findByRole('dialog', { name: 'Ajouter un jeu émulé' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sélectionner des jeux' }))
    expect(screen.getByRole('toolbar', { name: 'Jeux sélectionnés' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Annuler la sélection' }))
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Jeux sélectionnés' })).toBeNull())
  })
  it('groups filters, displays collection names and clears secondary filters without changing platform', () => {
    fakeApi()
    renderWithApp(<Library query="" />, state())
    fireEvent.click(screen.getByRole('radio', { name: 'Nintendo Switch' }))
    expect(screen.getByRole('button', { name: 'Filtres' }).textContent).not.toMatch(/\d/)
    fireEvent.click(screen.getByRole('button', { name: 'Filtres' }))
    const dialog = screen.getByRole('dialog', { name: 'Filtres' })
    expect(within(dialog).queryByRole('button', { name: /^Action/ })).toBeNull()
    expect(within(dialog).queryByText('Système')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Collections' }))
    fireEvent.click(within(dialog).getByRole('button', { name: /^Soirée coop/ }))
    expect(screen.getByTitle('Retirer le filtre Collection : Soirée coop')).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tout effacer' }))
    expect(screen.getByRole('radio', { name: 'Nintendo Switch' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Genres et styles' }))
    expect(within(dialog).getByRole('button', { name: /^Action/ })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: /^Adventure/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filtres' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Tous' }))
  })
})
