import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isClaimable, offerTime, type FreeGame } from '@shared/freeGames'
import { FreeGames, mergeOffers, parseEpic, parseGamerPower, parseSteam } from './freeGames'

const NOW = Date.parse('2026-12-26T18:00:00Z')
const offers = (startDate: string, endDate: string, discountPercentage = 0) => [{ promotionalOffers: [{ startDate, endDate, discountSetting: { discountPercentage } }] }]
const epic = (elements: unknown[]) => ({ data: { Catalog: { searchStore: { elements } } } })
const current = { title: 'UNBEATABLE', productSlug: 'unbeatable-e0ea49', keyImages: [{ type: 'OfferImageWide', url: 'https://cdn/x.jpg' }], promotions: { promotionalOffers: offers('2026-12-26T16:00:00Z', '2026-12-27T16:00:00Z') } }
const mystery = { title: 'Mystery Game 12 - Holiday Sale 2026', productSlug: '[]', promotions: { promotionalOffers: [], upcomingPromotionalOffers: offers('2026-12-27T16:00:00Z', '2026-12-28T16:00:00Z') } }
const power = (title: string, extra = {}) => ({ title, worth: '$27.99', open_giveaway_url: 'https://www.gamerpower.com/open/x', platforms: 'PC', end_date: '2026-12-27 23:59:00', status: 'Active', ...extra })

describe('sources des jeux gratuits', () => {
  it('Epic : jeux offerts, jeu mystère à venir, simples remises et offres finies écartées', () => {
    const list = parseEpic(epic([
      current, mystery,
      { title: 'Soldé', promotions: { promotionalOffers: offers('2026-12-26T16:00:00Z', '2026-12-27T16:00:00Z', 50) } },
      { title: 'Fini', promotions: { promotionalOffers: offers('2026-12-20T16:00:00Z', '2026-12-21T16:00:00Z') } },
      { title: 'Sans promo', promotions: null }
    ]), NOW)
    expect(list.map((g) => [g.title, g.url, isClaimable(g, NOW)])).toEqual([
      ['UNBEATABLE', 'https://store.epicgames.com/fr/p/unbeatable-e0ea49', true],
      ['Jeu mystère', 'https://store.epicgames.com/fr/free-games', false]
    ])
    expect(() => parseEpic({ errors: [] }, NOW)).toThrow()
  })

  it('Steam : seulement les jeux à -100 %', () => {
    const row = (id: number, name: string, discount: number) => `<a href="x" data-ds-appid="${id}" class="r"><img src="https://img/${id}.jpg?t=1"><span class="title">${name}</span><div data-discount="${discount}"><div class="discount_original_price">29,99€</div></div></a>`
    const list = parseSteam({ results_html: row(1, 'Tom &amp; Co', 100) + row(24010, 'Train Simulator Classic', 80) })
    expect(list).toMatchObject([{ title: 'Tom & Co', url: 'https://store.steampowered.com/app/1', worth: '29,99 €', imageFallback: 'https://img/1.jpg?t=1' }])
  })

  it('GamerPower : titre, boutique, clé, prix et jour de fin', () => {
    const list = parseGamerPower([
      power('Memoria (GOG) Giveaway'), power('Dire Echo (itchio) Giveaway', { worth: 'N/A', end_date: 'N/A' }),
      power('Dwarven Realms (Steam) Key Giveaway'), power('Vieux (GOG) Giveaway', { status: 'Expired' }), power('Louche (GOG) Giveaway', { open_giveaway_url: 'javascript:1' })
    ])
    expect(list.map((g) => [g.title, g.store, g.worth, !!g.key, !!g.end])).toEqual([
      ['Memoria', 'GOG', '27,99 $', false, true], ['Dire Echo', 'Itch.io', undefined, false, false], ['Dwarven Realms', 'Steam', '27,99 $', true, true]
    ])
    // Fin donnée au jour près : la date ne glisse pas au lendemain avec l'heure française.
    expect(offerTime(list[0], NOW)).toBe("Jusqu'au 27 déc.")
    expect(offerTime({ ...list[0], end: Date.parse('2027-01-01T23:59:00Z') }, NOW)).toBe("Jusqu'au 1er janv.")
    expect(parseGamerPower({ status: 0, status_message: 'No active giveaways' })).toEqual([])
  })

  it('même jeu dans deux sources : celui de la boutique, complété', () => {
    const [g, ...rest] = mergeOffers([parseEpic(epic([current]), NOW), parseGamerPower([power('Unbeatable (Epic Games) Giveaway')])])
    expect(rest).toEqual([])
    expect(g).toMatchObject({ source: 'epic', worth: '27,99 $', end: Date.parse('2026-12-27T16:00:00Z') })
    expect(offerTime(g, NOW)).toBe('Encore 22 h')
  })
})

describe('FreeGames', () => {
  let dir: string
  let service: FreeGames
  let answers: { epic: unknown; steam: unknown; power: unknown }
  const create = () => (service = new FreeGames(join(dir, 'jeux-gratuits.json'), () => undefined))
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    dir = mkdtempSync(join(tmpdir(), 'appjeux-gratuits-'))
    answers = { epic: epic([current, mystery]), steam: { results_html: '' }, power: [] }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const a = url.includes('epicgames') ? answers.epic : url.includes('steampowered') ? answers.steam : answers.power
      return a === null ? new Response('', { status: 503 }) : new Response(JSON.stringify(a))
    }))
  })
  afterEach(() => {
    service.stop()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    rmSync(dir, { recursive: true, force: true })
  })

  it('premier relevé sans « nouveau », puis annonce des arrivées jusqu’à la visite, gardée au redémarrage', async () => {
    create()
    expect((await service.refresh()).fresh).toEqual([])
    answers.power = [power('Memoria (GOG) Giveaway')]
    expect((await service.refresh(true)).fresh).toEqual(['GOG:memoria'])
    service.markSeen()
    await service.refresh(true)
    service.stop()
    create()
    expect(service.state()).toMatchObject({ fresh: [], checkedAt: NOW })
    expect(service.state().items).toHaveLength(3)
  })

  it('source muette : ses offres restent, sauf celles qui sont finies', async () => {
    create()
    await service.refresh()
    answers.epic = null
    const s = await service.refresh(true)
    expect(s.failed).toEqual(['epic'])
    expect(s.items.map((g: FreeGame) => g.title)).toContain('UNBEATABLE')
    vi.setSystemTime(NOW + 23 * 3600_000)
    expect(service.state().items.map((g) => g.title)).not.toContain('UNBEATABLE')
  })

  it('ne redemande pas avant 5 minutes, puis revérifie seul au bout de 15', async () => {
    create()
    await service.refresh()
    await service.refresh()
    expect(fetch).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(fetch).toHaveBeenCalledTimes(6)
    await service.refresh()
  })

  it('fichier illisible ignoré', () => {
    writeFileSync(join(dir, 'jeux-gratuits.json'), '{')
    expect(create().state().items).toEqual([])
  })
})
