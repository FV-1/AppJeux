// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { Library } from './Library'

afterEach(cleanup)
// Grille et rail A–Z observent leur taille ; jsdom n'en calcule aucune.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() { return [] }
  } as unknown as typeof IntersectionObserver
})

const games = [
  game('hades', { fiche: { title: 'Hades', genres: ['Roguelike'], developers: ['Supergiant Games'], screenshots: [] } }),
  game('celeste', { fiche: { title: 'Celeste', genres: ['Plateforme'], screenshots: [] }, notes: 'à finir en mode assisté' }),
  game('bastion', { fiche: { title: 'Bastion', genres: ['Action'], developers: ['Supergiant Games'], screenshots: [] }, collectionIds: ['coop'] })
]
/** Jeux affichés dans la grille (chaque tuile porte le nom du jeu). */
const shown = () => [...document.querySelectorAll('.tile-open')].map((t) => t.textContent ?? '')
const names = () => shown().map((t) => ['Hades', 'Celeste', 'Bastion'].find((n) => t.includes(n)))
const search = (text: string) => fireEvent.change(screen.getByLabelText('Rechercher dans la bibliothèque'), { target: { value: text } })

describe('Bibliothèque : recherche', () => {
  it('cherche dans le nom, le studio, les notes et les collections', async () => {
    fakeApi()
    renderWithApp(<Library />, appState({ games, collections: [{ id: 'coop', name: 'Soirée coop', gameIds: [] } as never] }))
    expect(names().sort()).toEqual(['Bastion', 'Celeste', 'Hades'])
    search('supergiant')
    await waitFor(() => expect(names().sort()).toEqual(['Bastion', 'Hades']))
    search('assisté')
    await waitFor(() => expect(names()).toEqual(['Celeste']))
    search('soirée coop')
    await waitFor(() => expect(names()).toEqual(['Bastion']))
    search('zelda')
    await waitFor(() => expect(names()).toEqual([]))
  })

  it('reprend la recherche transmise par la barre du haut', async () => {
    fakeApi()
    renderWithApp(<Library query="cel" />, appState({ games }))
    await waitFor(() => expect(names()).toEqual(['Celeste']))
  })
})
