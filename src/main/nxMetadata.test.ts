import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Settings } from '@shared/types'
import type { IgdbInfo } from './sources'
import { NxMetadata } from './nxMetadata'
import { nxEntries, nxItems, nxTitle } from './nxCatalogue'
vi.mock('./sources', async importOriginal => ({ ...await importOriginal<typeof import('./sources')>(), sgdbArt: vi.fn().mockResolvedValue({}), steamTrailers: vi.fn().mockResolvedValue([]), steamAboutHtml: vi.fn().mockResolvedValue(undefined) }))

let folder: string
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'appjeux-nx-metadata-')) })
afterEach(() => { if (folder.startsWith(join(tmpdir(), 'appjeux-nx-metadata-'))) rmSync(folder, { recursive: true, force: true }) })
const settings = { igdbClientId: 'test', igdbClientSecret: 'secret' } as Settings
const entry = nxEntries[0]
const key = nxTitle(entry.title)
const info: IgdbInfo = { igdbId: 42, name: 'IGDB title', summary: 'Description', storyline: 'Story', genres: ['Adventure'], developers: ['Developer'], publishers: ['Publisher'], platforms: ['Nintendo Switch', 'PC'], cover: 'https://images.igdb.com/cover.jpg', hero: 'https://images.igdb.com/hero.jpg', screenshots: ['https://images.igdb.com/screen.jpg'], videos: [{ name: 'Trailer', youtube: 'abc12345678', thumb: 'https://img.youtube.com/vi/abc12345678/hqdefault.jpg' }], steamAppId: 123 }

describe('Switch IGDB metadata', () => {
  it('loads a French formatted presentation only for an opened fiche and reuses the cache', async () => {
    const about = vi.fn().mockResolvedValue('<h3>Une aventure</h3><p>Présentation française du jeu.</p>')
    const lookup = vi.fn().mockResolvedValue(info)
    const nx = new NxMetadata(() => settings, vi.fn(), folder, lookup, vi.fn(), vi.fn().mockResolvedValue([]), undefined, about)
    await nx.get(key, false)
    expect(about).not.toHaveBeenCalled()
    const d = await nx.get(key)
    expect(about).toHaveBeenCalledExactlyOnceWith(info.steamAppId)
    expect(d).toMatchObject({ system: 'switch', presentationSource: 'steam', descriptionHtml: '<h3>Une aventure</h3><p>Présentation française du jeu.</p>' })
    await nx.get(key)
    expect(about).toHaveBeenCalledOnce()
  })
  it('pins the exact IGDB match and locally cached custom visuals across restarts and automatic refresh', async () => {
    const chosen = { ...info, igdbId: 99, name: 'Chosen title', steamAppId: undefined }
    const byId = vi.fn().mockResolvedValue(chosen)
    const assets = vi.fn().mockResolvedValue([{ id: 7, url: 'https://cdn2.steamgriddb.com/grid/chosen.png', animated: false }])
    const saveImage = vi.fn().mockResolvedValue('appjeux://img/nx-test/chosen.png')
    const editing = { byId, assets, saveImage, search: vi.fn().mockResolvedValue([]) }
    const lookup = vi.fn().mockResolvedValue(info)
    const art = vi.fn().mockResolvedValue({ cover: 'auto-cover.jpg', hero: 'auto-hero.jpg' })
    const nx = new NxMetadata(() => settings, vi.fn(), folder, lookup, art, vi.fn(), editing)
    expect(await nx.rematch(key, 99)).toMatchObject({ name: chosen.name, igdbId: 99, system: 'switch' })
    expect(byId).toHaveBeenCalledExactlyOnceWith(settings, 99, [130])
    expect(await nx.chooseImage(key, 'cover', 7)).toMatchObject({ cover: 'appjeux://img/nx-test/chosen.png' })
    expect(saveImage).toHaveBeenCalledWith(expect.stringMatching(/^nx-[a-f0-9]{24}$/), 'cover', 'https://cdn2.steamgriddb.com/grid/chosen.png')
    expect(nx.items()[0]).toMatchObject({ title: key, name: chosen.name, cover: 'appjeux://img/nx-test/chosen.png' })
    const path = join(folder, 'nxarchive-igdb.json')
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    saved.entries[key].checkedAt = 1
    writeFileSync(path, JSON.stringify(saved))
    const next = new NxMetadata(() => settings, vi.fn(), folder, lookup, art, vi.fn(), editing)
    expect(await next.get(key)).toMatchObject({ name: chosen.name, cover: 'appjeux://img/nx-test/chosen.png' })
    expect(lookup).not.toHaveBeenCalled()
    expect(byId).toHaveBeenCalledTimes(2)
  })
  it('limits manual search to Switch and refuses unlisted images, invalid roles and unknown titles', async () => {
    const editing = { byId: vi.fn(), assets: vi.fn().mockResolvedValue([]), saveImage: vi.fn(), search: vi.fn().mockResolvedValue([]) }
    const nx = new NxMetadata(() => settings, vi.fn(), folder, vi.fn(), vi.fn(), vi.fn(), editing)
    await nx.search(key, 'Mario')
    expect(editing.search).toHaveBeenCalledWith(settings, 'Mario', { igdbPlatforms: [130] })
    await expect(nx.chooseImage(key, 'cover', 7)).rejects.toThrow('plus disponible')
    expect(editing.saveImage).not.toHaveBeenCalled()
    expect(() => nx.assets(key, 'bad' as 'cover')).toThrow('Type de visuel')
    expect(() => nx.search('unknown', 'Mario')).toThrow('Jeu Switch inconnu')
    editing.byId.mockResolvedValue(null)
    await expect(nx.rematch(key, 12)).rejects.toThrow('Nintendo Switch')
  })
  it('uses SteamGridDB even without IGDB credentials', async () => {
    const lookup = vi.fn()
    const art = vi.fn().mockResolvedValue({ cover: 'grid.jpg', hero: 'hero.jpg', logo: 'logo.png' })
    const s = { steamGridDbKey: 'sgdb-test' } as Settings
    const nx = new NxMetadata(() => s, vi.fn(), folder, lookup, art)
    expect(await nx.get(key)).toMatchObject({ cover: 'grid.jpg', hero: 'hero.jpg', logo: 'logo.png' })
    expect(lookup).not.toHaveBeenCalled()
    expect(art).toHaveBeenCalledExactlyOnceWith(s, entry.title, undefined)
    expect(nx.items()[0].cover).toBe('grid.jpg')
  })
  it('upgrades the old cache immediately, prefers SteamGridDB and retrieves Steam HLS only from the IGDB ID', async () => {
    writeFileSync(join(folder, 'nxarchive-igdb.json'), JSON.stringify({ version: 1, entries: { [key]: { checkedAt: Date.now(), info } } }))
    const lookup = vi.fn().mockResolvedValue(info)
    const art = vi.fn().mockResolvedValue({ cover: 'grid.jpg', hero: 'hero.jpg', logo: 'logo.png' })
    const movies = vi.fn().mockResolvedValue([{ name: 'Steam trailer', thumb: 'thumb.jpg', hls: 'https://cdn.example/video.m3u8' }])
    const s = { ...settings, steamGridDbKey: 'sgdb-test' }
    const nx = new NxMetadata(() => s, vi.fn(), folder, lookup, art, movies)
    const d = await nx.get(key)
    expect(lookup).toHaveBeenCalledOnce()
    expect(art).toHaveBeenCalledExactlyOnceWith(s, info.name, 123)
    expect(movies).toHaveBeenCalledExactlyOnceWith(123)
    expect(d).toMatchObject({ name: info.name, cover: 'grid.jpg', hero: 'hero.jpg', logo: 'logo.png', system: 'switch' })
    expect(d?.appId).toBeUndefined()
    expect(d?.trailers.map(t => t.hls || t.youtube)).toEqual(['https://cdn.example/video.m3u8', 'abc12345678'])
  })
  it('never searches Steam for a Switch exclusive', async () => {
    const movies = vi.fn()
    const nx = new NxMetadata(() => settings, vi.fn(), folder, vi.fn().mockResolvedValue({ ...info, platforms: ['Nintendo Switch'], steamAppId: undefined }), vi.fn(), movies)
    await nx.get(key)
    expect(movies).not.toHaveBeenCalled()
    expect(nx.items()[0].switchExclusive).toBe(true)
  })
  it('enriches media and titles, retains Switch downloads identity, persists across launches', async () => {
    const lookup = vi.fn().mockResolvedValue(info)
    const changed = vi.fn()
    const nx = new NxMetadata(() => settings, changed, folder, lookup)
    const [a, b] = await Promise.all([nx.get(key), nx.get(key)])
    expect(a).toEqual(b)
    expect(lookup).toHaveBeenCalledExactlyOnceWith(settings, entry.title, [130])
    expect(a).toMatchObject({ system: 'switch', source: 'igdb', name: info.name, cover: info.cover, hero: info.hero, screenshots: info.screenshots, trailers: info.videos, summary: info.summary })
    expect(a?.description).toBe('Description\n\nStory')
    expect(a?.appId).toBeUndefined()
    expect(nx.items()[0]).toMatchObject({ title: key, name: info.name, cover: info.cover, switchExclusive: false })
    expect(changed).toHaveBeenCalledOnce()
    expect(readFileSync(join(folder, 'nxarchive-igdb.json'), 'utf8')).not.toContain('secret')
    const again = new NxMetadata(() => settings, changed, folder, lookup)
    expect(await again.get(key)).toEqual(a)
    expect(lookup).toHaveBeenCalledOnce()
  })
  it('makes no requests without credentials or for a PC title', async () => {
    const lookup = vi.fn()
    const nx = new NxMetadata(() => ({} as Settings), vi.fn(), folder, lookup)
    expect(await nx.get(key)).toMatchObject({ source: 'nxarchive' })
    expect(await nx.get(entry.title)).toBeUndefined()
    await nx.fill()
    expect(lookup).not.toHaveBeenCalled()
  })
  it('keeps catalogue fallback for unmatched titles and caches negative results', async () => {
    const lookup = vi.fn().mockResolvedValue(null)
    const nx = new NxMetadata(() => settings, vi.fn(), folder, lookup)
    expect(await nx.get(key)).toMatchObject({ name: entry.title, cover: entry.imageUrl })
    await nx.get(key)
    expect(lookup).toHaveBeenCalledOnce()
  })
  it('retains cached images during an outage and allows retry after a failed lookup', async () => {
    const lookup = vi.fn().mockRejectedValue(new Error('429'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const nx = new NxMetadata(() => settings, vi.fn(), folder, lookup)
    expect(await nx.get(key)).toMatchObject({ source: 'nxarchive' })
    await nx.get(nxItems[1].title)
    expect(lookup).toHaveBeenCalledOnce()
    const fresh = new NxMetadata(() => settings, vi.fn(), folder, vi.fn().mockResolvedValue(info))
    expect(await fresh.get(key)).toMatchObject({ source: 'igdb' })
    warn.mockRestore()
  })
})
