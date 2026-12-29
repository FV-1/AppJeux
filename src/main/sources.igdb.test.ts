import { describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/types'
vi.mock('./debugLog', () => ({ debugFetch: vi.fn() }))
import { debugFetch } from './debugLog'
import { igdbLookup, igdbById, IgdbKeysRefused } from './sources'

describe('IGDB keys', () => {
  it('reports keys refused by Twitch separately from network errors', async () => {
    const fetch = vi.mocked(debugFetch)
    fetch.mockReset()
    fetch.mockResolvedValueOnce(new Response('{"status":403,"message":"invalid client secret"}', { status: 403, statusText: 'Forbidden' }))
    await expect(igdbById({ igdbClientId: 'refused-id', igdbClientSecret: 'wrong' } as Settings, 1)).rejects.toBeInstanceOf(IgdbKeysRefused)
    fetch.mockResolvedValueOnce(new Response('', { status: 503, statusText: 'Service Unavailable' }))
    await expect(igdbById({ igdbClientId: 'down-id', igdbClientSecret: 'test' } as Settings, 1)).rejects.not.toBeInstanceOf(IgdbKeysRefused)
  })
})

describe('IGDB platform matching', () => {
  it('loads the exact selected ID and verifies Switch availability without searching by title', async () => {
    const fetch = vi.mocked(debugFetch)
    fetch.mockReset()
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'test-token', expires_in: 3600 })))
    fetch.mockResolvedValueOnce(new Response(JSON.stringify([{ id: 99, name: 'Exact chosen title', platforms: [{ name: 'Nintendo Switch' }] }])))
    const result = await igdbById({ igdbClientId: 'id-test', igdbClientSecret: 'test' } as Settings, 99, [130])
    expect(fetch.mock.calls[1][1]?.body).toContain('where id = 99 & platforms = (130);')
    expect(fetch.mock.calls[1][1]?.body).not.toContain('search')
    expect(result?.name).toBe('Exact chosen title')
    await expect(igdbById({ igdbClientId: 'id-test', igdbClientSecret: 'test' } as Settings, -1, [130])).rejects.toThrow('Identifiant IGDB invalide')
  })
  it('restricts Switch searches and maps covers, artwork, descriptions and videos', async () => {
    const fetch = vi.mocked(debugFetch)
    fetch.mockReset()
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'test-token', expires_in: 3600 })))
    fetch.mockResolvedValueOnce(new Response(JSON.stringify([{ id: 1, name: 'Test Adventure', summary: 'Summary', storyline: 'Story', platforms: [{ name: 'Nintendo Switch' }], cover: { image_id: 'cover' }, artworks: [{ image_id: 'art' }], screenshots: [{ image_id: 'shot' }], videos: [{ video_id: 'abc12345678', name: 'Trailer' }] }])))
    const result = await igdbLookup({ igdbClientId: 'lookup-test', igdbClientSecret: 'test' } as Settings, 'Test Adventure', [130])
    expect(fetch.mock.calls[1][1]?.body).toContain('where platforms = (130);')
    expect(result).toMatchObject({ name: 'Test Adventure', summary: 'Summary', storyline: 'Story' })
    expect(result?.cover).toContain('cover_big_2x/cover')
    expect(result?.hero).toContain('1080p/art')
    expect(result?.screenshots[0]).toContain('1080p/shot')
    expect(result?.videos[0]).toMatchObject({ youtube: 'abc12345678' })
  })
})
