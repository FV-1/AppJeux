import { describe, expect, it, vi } from 'vitest'
import type { Game, Settings } from '@shared/types'
import type { CardsData } from '@shared/cards'

vi.mock('./debugLog', () => ({ debugLog: { event: vi.fn() } }))
vi.mock('./images', () => ({ CARD_ART_PREFIX: 'cartes/', cacheCardImage: vi.fn(), pruneCardImages: vi.fn(async () => 0), removeCardImage: vi.fn(), removeCardImages: vi.fn() }))
vi.mock('./fandom', () => ({ normalizeWiki: vi.fn(), previewWiki: vi.fn(), wikiFamilies: vi.fn(async () => null) }))
vi.mock('./sources', async () => {
  const actual = await vi.importActual<typeof import('./sources')>('./sources')
  return { IgdbKeysRefused: actual.IgdbKeysRefused, igdbCardArt: vi.fn() }
})

import { CardsService } from './cardsService'
import { igdbCardArt, IgdbKeysRefused } from './sources'

const fiche = { source: 'igdb' as const, title: 'Hades', summary: 'Rogue-like', genres: [], developers: [], publishers: [], cover: 'appjeux://img/a/jaquette.jpg', hero: 'appjeux://img/a/banniere.jpg', screenshots: ['s1', 's2'] }

function fakeLibrary() {
  const data = { series: {}, owned: {}, packs: [], dust: 0, opened: 0 } as unknown as CardsData
  const games = [{ id: 'a', folder: 'C:\\Jeux\\Hades', fiche } as unknown as Game]
  const settings = { igdbClientId: 'id', igdbClientSecret: 'faux' } as Settings
  return { games, settings, cards: () => data, changed: vi.fn(), game: (id: string) => games.find((g) => g.id === id)! }
}

describe('Séries de cartes sans IGDB', () => {
  it('crée les Séries quand Twitch refuse les clés, puis les complète une fois les clés corrigées', async () => {
    const art = vi.mocked(igdbCardArt)
    art.mockRejectedValue(new IgdbKeysRefused())
    const library = fakeLibrary()
    const service = new CardsService(library as never)

    await service.ensureSeries()
    const reduced = library.cards().series.a
    expect(reduced?.cards.length).toBeGreaterThan(0)
    expect(reduced?.noIgdb).toBe(true)

    art.mockClear()
    await service.ensureSeries()
    expect(art).not.toHaveBeenCalled()

    library.settings.igdbClientSecret = 'bon'
    art.mockResolvedValue(new Map([['a', { characters: [{ name: 'Zagreus', image: 'z' }], artworks: [], screenshots: [] }]]))
    await service.ensureSeries()
    const full = library.cards().series.a
    expect(full?.noIgdb).toBeUndefined()
    expect(full?.cards.some((c) => c.name === 'Zagreus')).toBe(true)
  })
})
