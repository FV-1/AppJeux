// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { CardsAlbum, CardSeries } from '@shared/cards'
import type { PadAction } from '../lib/gamepad'
import type { LegendItem } from '../lib/padLegend'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { PadCards, type PadCardsCommand } from './PadCards'

afterEach(cleanup)
beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  Element.prototype.scrollIntoView ??= () => undefined
})

const hades: CardSeries = {
  gameId: 'hades',
  title: 'Hades',
  createdAt: 0,
  cards: [
    { id: 'hades:scene:1', kind: 'scene', name: 'Scène n°1', n: 1 },
    { id: 'hades:character:1', kind: 'character', name: 'Zagreus', n: 2, description: 'Prince des Enfers' }
  ]
}
const album: CardsAlbum = {
  series: [
    { gameId: 'hades', title: 'Hades', archived: false, progressSec: 0, total: 2, owned: 1, complete: false },
    { gameId: 'celeste', title: 'Celeste', archived: false, progressSec: 0, total: 3, owned: 0, complete: false }
  ],
  stats: { owned: 1, total: 5, holos: 0, complete: 0, duplicatesDust: 0 },
  packs: [{ id: 'p1', gameId: 'hades', reason: 'playtime', at: 0 }],
  dust: 0,
  opened: 0,
  daily: false
}

/** Rend l'onglet et renvoie de quoi appuyer sur les touches de la manette. */
function setup(duplicatesDust = 0) {
  const api = fakeApi({
    cardsAlbum: async () => ({ ...album, stats: { ...album.stats, duplicatesDust } }),
    cardsRecycle: async () => duplicatesDust,
    cardsGame: async () => ({ series: { ...hades, archived: false, progressSec: 0 }, owned: { 'hades:scene:1': { n: 1, h: 0, firstAt: 0 } }, packs: 1, dust: 0 }),
    cardsOpen: async () => ({ pack: album.packs[0], cards: [{ card: hades.cards[1], gameId: 'hades', title: 'Hades', holo: false, isNew: true }] })
  })
  const onExit = vi.fn()
  const onModal = vi.fn()
  let legend: LegendItem[] = []
  let send: (key: PadAction) => void = () => undefined
  function Harness() {
    const [command, setCommand] = useState<PadCardsCommand | null>(null)
    send = (key) => setCommand((c) => ({ key, n: (c?.n ?? 0) + 1 }))
    return <PadCards command={command} onExit={onExit} onModal={onModal} onLegend={(l) => (legend = l)} play={() => undefined} />
  }
  renderWithApp(<Harness />, appState({ games: [game('hades'), game('celeste')] }))
  const press = (key: PadAction) => act(() => send(key))
  return { api, onExit, onModal, press, legend: () => legend.map((l) => l[2]) }
}

const focused = () => document.querySelector('.pad-cards .focus')?.textContent ?? ''

describe('Onglet Cartes du mode manette', () => {
  it('album : déplacement entre les séries, A ouvre la série, B revient à l’album puis quitte l’onglet', async () => {
    const { press, onExit, legend } = setup()
    await screen.findByText('Celeste')
    expect(focused()).toContain('Hades')
    press('right')
    expect(focused()).toContain('Celeste')
    press('left')
    expect(legend()).toContain('Voir la série')
    press('a')
    await screen.findByRole('heading', { name: 'Hades' })
    // Zagreus n'est pas possédé : en silhouette.
    expect(screen.getByRole('button', { name: /Personnage manquante/ })).toBeTruthy()
    press('b')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Cartes' })).toBeTruthy())
    press('b')
    expect(onExit).toHaveBeenCalled()
  })

  it('série : A agrandit la carte (les touches lui reviennent), A la retourne, B la referme', async () => {
    const { press, onModal, legend } = setup()
    await screen.findByText('Celeste')
    press('a')
    await screen.findByRole('heading', { name: 'Hades' })
    await waitFor(() => expect(focused()).toContain('Scène n°1'))
    press('a')
    await waitFor(() => expect(onModal).toHaveBeenLastCalledWith(true))
    expect(legend()).toContain('Retourner')
    press('a')
    await screen.findByText('Pas de description.')
    press('b')
    await waitFor(() => expect(onModal).toHaveBeenLastCalledWith(false))
  })

  it('X ouvre un booster : A ouvre le paquet, puis la carte suivante mène au récapitulatif', async () => {
    const { press, api, legend } = setup()
    await screen.findByText('Celeste')
    press('x')
    await screen.findByRole('button', { name: 'Ouvrir le Booster' })
    expect(api.cardsOpen).not.toHaveBeenCalled()
    press('a')
    expect(api.cardsOpen).toHaveBeenCalledWith('p1')
    await screen.findByRole('button', { name: 'Zagreus, Épique' })
    await waitFor(() => expect(legend()).toEqual(['Carte suivante', 'Tout voir', 'Fermer']))
    press('a')
    await screen.findByText('1 nouvelle carte')
    press('b')
    await waitFor(() => expect(screen.queryByText('1 nouvelle carte')).toBeNull())
  })

  it('Create recycle les doublons seulement au second appui ; une autre touche annule', async () => {
    const { api, press, legend } = setup(30)
    await waitFor(() => expect(legend()).toContain('Recycler (+30)'))
    press('select')
    expect(api.cardsRecycle).not.toHaveBeenCalled()
    expect(legend()).toContain('Confirmer le recyclage')
    press('right')
    expect(legend()).toContain('Recycler (+30)')
    press('select')
    press('select')
    await waitFor(() => expect(api.cardsRecycle).toHaveBeenCalledOnce())
  })
})
