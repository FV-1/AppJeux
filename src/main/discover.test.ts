import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Settings } from '@shared/types'
vi.mock('electron', () => ({ app: { getPath: () => folder } }))
import { Discover } from './discover'
import { isGeneratedSteamCover } from './sources'

let folder: string
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'appjeux-discover-test-')) })
afterEach(() => { if (folder.startsWith(join(tmpdir(), 'appjeux-discover-test-'))) rmSync(folder, { recursive: true, force: true }) })
describe('Price-free discovery', () => {
  it('removes legacy price information from the cache on load', () => {
    const file = join(folder, 'decouvrir.json')
    writeFileSync(file, JSON.stringify({ matching: 2, pricesAt: 123, items: [{ title: 'Hades', appId: 1145360, price: { final: 1000, initial: 2000, discount: 50 } }] }))
    const discover = new Discover(() => ({} as Settings))
    expect(JSON.stringify(discover.state())).not.toMatch(/"price"|"pricesAt"/)
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved).toEqual({ matching: 2, items: [{ title: 'Hades', appId: 1145360 }] })
  })
})

describe('Jaquettes fabriquées par Steam', () => {
  it('reconnaît « portrait.png », l’image horizontale que Steam colle sur un fond étiré', () => {
    expect(isGeneratedSteamCover('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/393080/portrait.png?t=1780963789')).toBe(true)
    expect(isGeneratedSteamCover('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10180/library_600x900_2x.jpg?t=1')).toBe(false)
    expect(isGeneratedSteamCover('https://cdn2.steamgriddb.com/grid/abc.png')).toBe(false)
    expect(isGeneratedSteamCover(undefined)).toBe(false)
  })

  it('oublie ces jaquettes au chargement : les visuels du jeu sont cherchés à nouveau', () => {
    writeFileSync(join(folder, 'decouvrir.json'), JSON.stringify({ matching: 2, items: [{ title: 'Hades', appId: 1145360, cover: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1145360/portrait.png?t=1', header: 'h.jpg', artChecked: true }] }))
    const hades = new Discover(() => ({} as Settings)).state().items.find((i) => i.title === 'Hades')
    expect(hades).toMatchObject({ appId: 1145360, header: 'h.jpg' })
    expect(hades?.cover).toBeUndefined()
    expect(hades?.artChecked).toBeUndefined()
  })

  it('cherche à nouveau les visuels d’un jeu resté sans aucune image (requête Steam échouée)', () => {
    writeFileSync(join(folder, 'decouvrir.json'), JSON.stringify({ matching: 2, art: 2, items: [{ title: '1666: Amsterdam', appId: 3949550, artChecked: true }, { title: 'Hades', appId: 1145360, header: 'h.jpg', artChecked: true }] }))
    const items = new Discover(() => ({} as Settings)).state().items
    expect(items.find((i) => i.appId === 3949550)?.artChecked).toBeUndefined()
    expect(items.find((i) => i.appId === 1145360)?.artChecked).toBe(true)
  })

  it('remplace un DLC (artbook, pack d’extension) par son jeu de base, avec sa jaquette', async () => {
    vi.useFakeTimers()
    const asset = (file: string) => ({ asset_url_format: 'steam/apps/1/${FILENAME}', library_capsule_2x: file, header: 'header.jpg' })
    vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
      const url = decodeURIComponent(String(input))
      if (url.includes('GetItems') && url.includes('3412770'))
        return new Response(JSON.stringify({ response: { store_items: [{ appid: 3412770, name: 'NEEDY STREAMER OVERLOAD ARTWORKS', type: 4, related_items: { parent_appid: 1451940 }, assets: asset('artbook.jpg') }] } }))
      if (url.includes('GetItems') && url.includes('1451940'))
        return new Response(JSON.stringify({ response: { store_items: [{ appid: 1451940, name: 'NEEDY STREAMER OVERLOAD', type: 0, assets: asset('library_capsule_2x.jpg') }] } }))
      return new Response('{}', { status: 404 })
    }))
    try {
      writeFileSync(join(folder, 'decouvrir.json'), JSON.stringify({ matching: 2, items: [{ title: 'NEEDY STREAMER OVERLOAD', appId: 3412770, name: 'NEEDY STREAMER OVERLOAD ARTWORKS', header: 'h.jpg', genres: ['Artbook'], detailsChecked: true, artChecked: true }] }))
      const discover = new Discover(() => ({} as Settings))
      const done = (discover as unknown as { fillArt(): Promise<void> }).fillArt()
      await vi.runAllTimersAsync()
      await done
      expect(discover.state().items.find((i) => i.title === 'NEEDY STREAMER OVERLOAD')).toMatchObject({
        appId: 1451940,
        name: 'NEEDY STREAMER OVERLOAD',
        cover: expect.stringContaining('library_capsule_2x.jpg'),
        artChecked: true,
        detailsChecked: undefined
      })
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })
})

describe('Fiche d’un jeu offert', () => {
  afterEach(() => vi.unstubAllGlobals())
  const offer = { id: 'Itch.io:lastroom', title: 'Last Room', store: 'Itch.io', source: 'gamerpower' as const, url: 'https://x', image: 'https://img/x.jpg', description: 'Texte de l’offre' }
  const steam = (name: string, price?: number) => vi.fn(async (input: unknown) => {
    const url = String(input)
    if (url.includes('storesearch')) return new Response(JSON.stringify({ items: [{ type: 'app', id: 7, name, ...(price && { price: { initial: price } }) }] }))
    if (url.includes('appdetails')) return new Response(JSON.stringify({ 7: { success: true, data: { name, short_description: 'Fiche Steam' } } }))
    return new Response('{}', { status: 404 })
  })

  it('prend la fiche Steam du même nom, une seule fois', async () => {
    const fetch = steam('LAST ROOM')
    vi.stubGlobal('fetch', fetch)
    const discover = new Discover(() => ({} as Settings))
    expect(await discover.fetchOffer(offer)).toMatchObject({ source: 'steam', appId: 7, summary: 'Fiche Steam' })
    const calls = fetch.mock.calls.length
    await discover.fetchOffer(offer)
    expect(fetch).toHaveBeenCalledTimes(calls)
  })

  it('refuse un homonyme vendu à un tout autre prix', async () => {
    const paid = { ...offer, worth: '29,99 $' }
    vi.stubGlobal('fetch', steam('Last Room', 499))
    expect(await new Discover(() => ({} as Settings)).fetchOffer(paid)).toMatchObject({ source: 'offer' })
    vi.stubGlobal('fetch', steam('Last Room', 3049))
    expect(await new Discover(() => ({} as Settings)).fetchOffer(paid)).toMatchObject({ source: 'steam' })
  })

  it('refuse un nom seulement proche : texte et image de l’offre', async () => {
    vi.stubGlobal('fetch', steam('The Last Room 2'))
    expect(await new Discover(() => ({} as Settings)).fetchOffer(offer)).toMatchObject({ source: 'offer', name: 'Last Room', summary: 'Texte de l’offre', hero: 'https://img/x.jpg' })
  })
})
