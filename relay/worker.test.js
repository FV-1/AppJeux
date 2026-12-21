import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import worker from './worker.js'

const env = { IGDB_CLIENT_ID: 'id-igdb', IGDB_CLIENT_SECRET: 'secret-igdb', SGDB_KEY: 'cle-sgdb', STEAM_KEY: 'cle-steam' }
const ctx = { waitUntil: (p) => p }
let upstream
let store

beforeEach(() => {
  store = new Map()
  vi.stubGlobal('caches', {
    default: {
      match: async (key) => store.get(key)?.clone(),
      put: async (key, res) => void store.set(key, res)
    }
  })
  upstream = vi.fn(async (url) => {
    const u = String(url)
    if (u.startsWith('https://id.twitch.tv/')) return Response.json({ access_token: 'jeton', expires_in: 3600 })
    return Response.json({ ok: u })
  })
  vi.stubGlobal('fetch', upstream)
})
afterEach(() => vi.unstubAllGlobals())

const call = (path, init) => worker.fetch(new Request(`https://relais.example${path}`, init), env, ctx)
const leaks = (text) => Object.values(env).some((v) => v !== 'id-igdb' && text.includes(v))

describe('Relais AppJeux', () => {
  it('IGDB : ajoute le jeton, met en cache, et refuse les autres tables ou un corps trop long', async () => {
    const r = await call('/igdb/games', { method: 'POST', body: 'fields name; search "hades";' })
    expect(r.status).toBe(200)
    const igdbCall = upstream.mock.calls.find(([u]) => String(u).startsWith('https://api.igdb.com/'))
    expect(igdbCall[0]).toBe('https://api.igdb.com/v4/games')
    expect(igdbCall[1].headers).toMatchObject({ 'Client-ID': 'id-igdb', Authorization: 'Bearer jeton' })
    const before = upstream.mock.calls.length
    expect((await call('/igdb/games', { method: 'POST', body: 'fields name; search "hades";' })).status).toBe(200)
    expect(upstream.mock.calls.length).toBe(before)
    expect((await call('/igdb/users', { method: 'POST', body: 'fields *;' })).status).toBe(404)
    expect((await call('/igdb/games', { method: 'POST', body: 'x'.repeat(5000) })).status).toBe(400)
  })

  it('SteamGridDB : seulement les chemins d’AppJeux, paramètres inconnus retirés', async () => {
    await call('/sgdb/grids/game/42?types=static&nsfw=false&evil=1')
    const [url, init] = upstream.mock.calls.at(-1)
    expect(url).toBe('https://www.steamgriddb.com/api/v2/grids/game/42?nsfw=false&types=static')
    expect(init.headers.Authorization).toBe('Bearer cle-sgdb')
    expect((await call('/sgdb/users/me')).status).toBe(404)
    expect((await call('/sgdb/grids/game/42/../../users')).status).toBe(404)
  })

  it('Steam : seulement la liste des jeux d’un SteamID valide ; la clé ne ressort jamais', async () => {
    expect((await call('/steam/owned?steamid=abc')).status).toBe(400)
    const r = await call('/steam/owned?steamid=76561198000000000')
    expect(String(upstream.mock.calls.at(-1)[0])).toMatch(/^https:\/\/api\.steampowered\.com\/IPlayerService\/GetOwnedGames\/v1\/\?key=cle-steam&steamid=76561198000000000&/)
    // La réponse simulée recopie l'adresse appelée (clé comprise) : c'est le service qui la renvoie, pas le relais.
    expect(r.status).toBe(200)
    upstream.mockImplementationOnce(async () => new Response('Forbidden: key=cle-steam', { status: 403 }))
    const refused = await call('/steam/owned?steamid=76561198000000001')
    expect(refused.status).toBe(502)
    expect(leaks(await refused.text())).toBe(false)
    expect((await call('/steam/other?steamid=76561198000000000')).status).toBe(404)
  })

  it('refuse toute autre adresse ou méthode', async () => {
    expect((await call('/')).status).toBe(404)
    expect((await call('/igdb/games')).status).toBe(404)
  })
})
