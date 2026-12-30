// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { CardsAlbum, CardSeries } from '@shared/cards'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { CardsPage } from './Cards'

afterEach(cleanup)
// Animations réduites : le paquet s'ouvre sans attendre la déchirure.
beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})

const series: CardSeries = {
  gameId: 'hades',
  title: 'Hades',
  createdAt: 0,
  cards: [
    { id: 'hades:scene:1', kind: 'scene', name: 'Scène n°1', n: 1 },
    { id: 'hades:character:1', kind: 'character', name: 'Zagreus', n: 2, description: 'Prince des Enfers' },
    { id: 'hades:cover:1', kind: 'cover', name: 'Hades', n: 3 }
  ]
}
const owned = { 'hades:scene:1': { n: 3, h: 0, firstAt: 0 } }
const album = (patch: Partial<CardsAlbum> = {}): CardsAlbum => ({
  series: [{ gameId: 'hades', title: 'Hades', archived: false, progressSec: 1500, total: 3, owned: 1, complete: false }],
  stats: { owned: 1, total: 3, holos: 0, complete: 0, duplicatesDust: 10 },
  packs: [{ id: 'p1', gameId: 'hades', reason: 'playtime', at: 0 }],
  dust: 12,
  opened: 0,
  daily: true,
  ...patch
})
const gameCards = async () => ({ series: { ...series, archived: false, progressSec: 1500 }, owned, packs: 1, dust: 12 })

describe('Onglet Cartes', () => {
  it('préparation des séries : avancement affiché', async () => {
    fakeApi({ cardsAlbum: async () => album({ building: true, buildProgress: { done: 12, total: 140 } }) })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    expect(await screen.findByText(/préparation des séries \(12 \/ 140 jeux\)/)).toBeTruthy()
  })

  it('choix du wiki : aperçu des familles, puis la série est refaite d’après ce wiki', async () => {
    const api = fakeApi({
      cardsAlbum: async () => album(),
      cardsGame: async () => ({ ...(await gameCards()), series: { ...series, archived: false, progressSec: 0, wiki: 'hades' } }),
      cardsWikiPreview: async () => ({ wiki: 'zelda/fr', name: 'ZeldaWiki', families: { character: 54, weapon: 12 } })
    })
    renderWithApp(<CardsPage gameId="hades" />, appState({ games: [game('hades')] }))
    fireEvent.click(await screen.findByRole('button', { name: /wiki : hades\.fandom\.com · changer/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Adresse du wiki' }), { target: { value: 'https://zelda.fandom.com/fr' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aperçu' }))
    expect(await screen.findByText('Personnages · 54')).toBeTruthy()
    expect(screen.getByText('Armes · 12')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Utiliser ce wiki' }))
    await waitFor(() => expect(api.cardsSetWiki).toHaveBeenCalledWith('hades', 'zelda/fr'))
  })

  it('mode test : panneau de Boosters illimités, réglages transmis, et toujours un suivant', async () => {
    const drawn = { card: series.cards[2], gameId: 'hades', title: 'Hades', holo: true, isNew: true }
    const api = fakeApi({ cardsAlbum: async () => album({ packs: [] }), cardsTestOpen: async () => ({ pack: { id: 'test-1', reason: 'debug', at: 0 }, cards: [drawn] }) })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }, { cardsTestMode: true }))
    expect(await screen.findByText('MODE TEST')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: 'Booster' }), { target: { value: 'hades' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Dernière carte' }), { target: { value: 'legendary-holo' } })
    fireEvent.click(screen.getByRole('button', { name: '+ 1 booster' }))
    await waitFor(() => expect(api.cardsDebug).toHaveBeenCalledWith('add', 'hades'))
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir un booster de test' }))
    expect(api.cardsTestOpen).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le Booster' }))
    expect(api.cardsTestOpen).toHaveBeenCalledWith({ gameId: 'hades', rarity: 'legendary', holo: true, keep: false })
    await screen.findByText('1 / 1')
    await screen.findByRole('button', { name: 'Hades, Légendaire holographique' })
    fireEvent.keyDown(window, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir un autre booster de test' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le Booster' }))
    expect(api.cardsTestOpen).toHaveBeenCalledTimes(2)
  })

  it('sans le mode test : pas de panneau', async () => {
    fakeApi({ cardsAlbum: async () => album() })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    await screen.findByText(/12 Poussière/)
    expect(screen.queryByText('MODE TEST')).toBeNull()
  })

  it('album : avancement, Poussière ; doublons et Booster du jour pris en charge tout seuls', async () => {
    const api = fakeApi({ cardsAlbum: async () => album() })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    expect(await screen.findByText('1 / 3 cartes', { exact: false })).toBeTruthy()
    expect(screen.getByText(/12 Poussière/)).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Hades' }).getAttribute('aria-valuenow')).toBe('1')
    expect(screen.getByText('33 %')).toBeTruthy()
    expect(api.cardsRecycle).toHaveBeenCalledOnce()
    expect(api.cardsClaimDaily).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: /^Complètes/ }))
    expect(screen.getByText('Aucune série complète pour le moment.')).toBeTruthy()
  })

  it('sans booster : temps de jeu avant le prochain ; rien à recycler ni à récupérer', async () => {
    const a = album({ packs: [], daily: false })
    const api = fakeApi({ cardsAlbum: async () => ({ ...a, stats: { ...a.stats, duplicatesDust: 0 } }) })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    expect(await screen.findByText('Prochain booster dans 35 min de Hades')).toBeTruthy()
    expect(api.cardsRecycle).not.toHaveBeenCalled()
    expect(api.cardsClaimDaily).not.toHaveBeenCalled()
  })

  it('Série : cartes manquantes en silhouette, filtres possédées et familles', async () => {
    fakeApi({ cardsAlbum: async () => album(), cardsGame: gameCards })
    renderWithApp(<CardsPage gameId="hades" />, appState({ games: [game('hades')] }))
    await screen.findByText('25 min / 60 min', { exact: false })
    expect(screen.getAllByRole('button', { name: /manquante/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Possédées' }))
    expect(screen.queryAllByRole('button', { name: /manquante/ })).toHaveLength(0)
    // Familles : une à la fois, avec leur complétion.
    fireEvent.click(screen.getByRole('button', { name: 'Toutes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Personnages · 0/1' }))
    expect(screen.getAllByRole('button', { name: /manquante/ })).toHaveLength(1)
  })

  it('ouvre un Booster : paquet, tas de cartes balayées une à une, la plus rare en dernier', async () => {
    const drawn = (i: number, holo = false) => ({ card: series.cards[i], gameId: 'hades', title: 'Hades', holo, isNew: i !== 0 })
    const api = fakeApi({
      cardsAlbum: async () => album(),
      cardsOpen: async () => ({ pack: { id: 'p1', gameId: 'hades', reason: 'playtime', at: 0 }, cards: [drawn(1, true), drawn(0)] })
    })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir le Booster' }))
    expect(api.cardsOpen).toHaveBeenCalledWith('p1')
    // La commune d'abord, retournée seule.
    expect(await screen.findByText('1 / 2')).toBeTruthy()
    await screen.findByRole('button', { name: 'Scène n°1, Commune' })
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(await screen.findByText('2 / 2')).toBeTruthy()
    await screen.findByRole('button', { name: 'Zagreus, Épique holographique' })
    expect(screen.getByText('NOUVEAU')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Enter' })
    // Récapitulatif en éventail.
    expect(await screen.findByText(/1 nouvelle carte · holographique/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Terminer' })).toBeTruthy()
  })

  it('fermer le paquet sans l’ouvrir (Échap, clic à côté) ne coûte pas de Booster', async () => {
    const api = fakeApi({ cardsAlbum: async () => album() })
    renderWithApp(<CardsPage />, appState({ games: [game('hades')] }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir' }))
    await screen.findByRole('button', { name: 'Ouvrir le Booster' })
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ouvrir le Booster' })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    fireEvent.mouseDown(document.querySelector('.overlay.booster')!)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ouvrir le Booster' })).toBeNull())
    expect(api.cardsOpen).not.toHaveBeenCalled()
  })
})
