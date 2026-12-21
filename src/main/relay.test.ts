import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/types'
vi.mock('./debugLog', () => ({ debugFetch: vi.fn() }))
import { debugFetch } from './debugLog'
import { hasIgdb, hasSgdb, hasSteamApi, relay } from '@shared/relay'
import { igdbById, sgdbArt } from './sources'

const none = { igdbClientId: '', igdbClientSecret: '', steamGridDbKey: '', steamApiKey: '' } as Settings
const fetch = vi.mocked(debugFetch)
beforeEach(() => {
  fetch.mockReset()
  relay.url = 'https://relais.test'
})
afterEach(() => {
  relay.url = ''
})

describe('Relais AppJeux côté appli', () => {
  it('sans relais ni clé, rien n’est disponible ; avec le relais, tout l’est', () => {
    relay.url = ''
    expect([hasIgdb(none), hasSgdb(none), hasSteamApi(none)]).toEqual([false, false, false])
    relay.url = 'https://relais.test'
    expect([hasIgdb(none), hasSgdb(none), hasSteamApi(none)]).toEqual([true, true, true])
  })

  it('SteamGridDB sans clé passe par le relais, sans en-tête de clé', async () => {
    fetch.mockImplementation(async (url) =>
      Response.json({ success: true, data: String(url).includes('/search/') ? [{ id: 7, name: 'Hades' }] : [{ url: 'image.png' }] })
    )
    expect((await sgdbArt(none, 'Hades')).cover).toBe('image.png')
    expect(fetch.mock.calls.every(([url]) => String(url).startsWith('https://relais.test/sgdb/'))).toBe(true)
    expect(fetch.mock.calls[0][1]?.headers).not.toHaveProperty('Authorization')
  })

  it('une clé personnelle passe avant le relais', async () => {
    fetch.mockImplementation(async () => Response.json({ success: true, data: [] }))
    await sgdbArt({ ...none, steamGridDbKey: 'ma-cle' }, 'Hades')
    expect(String(fetch.mock.calls[0][0])).toMatch(/^https:\/\/www\.steamgriddb\.com\/api\/v2\//)
  })

  it('IGDB sans clés passe par le relais, sans jeton Twitch', async () => {
    fetch.mockResolvedValueOnce(Response.json([{ id: 99, name: 'Hades', platforms: [{ name: 'Nintendo Switch' }] }]))
    await igdbById(none, 99, [130])
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][0]).toBe('https://relais.test/igdb/games')
    expect(fetch.mock.calls[0][1]?.body).toContain('where id = 99')
  })
})
