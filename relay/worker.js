// Relais AppJeux : appelle IGDB, SteamGridDB et Steam avec des clés gardées sur le serveur (secrets Cloudflare),
// pour qu'AppJeux marche sans que chacun crée ses clés. Seules les requêtes dont l'appli a besoin passent ;
// les réponses sont gardées en cache pour ménager les quotas. Aucune requête n'est journalisée (voir wrangler.toml).
// Secrets : IGDB_CLIENT_ID, IGDB_CLIENT_SECRET, SGDB_KEY, STEAM_KEY.

/** Tables IGDB interrogées par AppJeux (src/main/sources.ts). */
const IGDB_ENDPOINTS = new Set(['games', 'characters', 'artworks', 'screenshots'])
const IGDB_MAX_BODY = 4000
/** Chemins SteamGridDB utilisés par AppJeux : recherche, jeu Steam, jaquettes, bannières, logos. */
const SGDB_PATH = /^\/(?:games\/steam\/\d{1,10}|search\/autocomplete\/[^/]{1,200}|(?:grids|heroes|logos)\/game\/\d{1,10})$/
const SGDB_PARAMS = new Set(['dimensions', 'types', 'nsfw'])
const STEAM_ID = /^\d{17}$/
const DAY = 86_400
const STEAM_TTL = 600

/** Jeton Twitch (IGDB), gardé tant que l'instance du Worker vit. */
let twitch = null

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    try {
      if (request.method === 'POST' && url.pathname.startsWith('/igdb/')) return await igdb(request, url.pathname.slice('/igdb/'.length), env, ctx)
      if (request.method === 'GET' && url.pathname.startsWith('/sgdb/')) return await sgdb(url, env, ctx)
      if (request.method === 'GET' && url.pathname === '/steam/owned') return await steamOwned(url, env, ctx)
      return reply('Introuvable', 404)
    } catch {
      return reply('Service indisponible', 502)
    }
  }
}

async function igdb(request, endpoint, env, ctx) {
  if (!IGDB_ENDPOINTS.has(endpoint)) return reply('Introuvable', 404)
  const body = await request.text()
  if (!body || body.length > IGDB_MAX_BODY) return reply('Requête refusée', 400)
  return cached(`https://relais.appjeux/igdb/${endpoint}/${await sha256(body)}`, DAY, ctx, async () => {
    const res = await igdbFetch(endpoint, body, env, false)
    // Jeton expiré ou révoqué : un nouveau, une seule fois.
    return res.status === 401 ? igdbFetch(endpoint, body, env, true) : res
  })
}

async function igdbFetch(endpoint, body, env, renew) {
  const token = await twitchToken(env, renew)
  return fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: 'POST',
    headers: { 'Client-ID': env.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
    body
  })
}

async function twitchToken(env, renew) {
  if (!renew && twitch && twitch.expires > Date.now() + 60_000) return twitch.token
  const res = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(env.IGDB_CLIENT_ID)}&client_secret=${encodeURIComponent(env.IGDB_CLIENT_SECRET)}&grant_type=client_credentials`,
    { method: 'POST' }
  )
  if (!res.ok) throw new Error(`Twitch ${res.status}`)
  const r = await res.json()
  twitch = { token: r.access_token, expires: Date.now() + r.expires_in * 1000 }
  return twitch.token
}

async function sgdb(url, env, ctx) {
  const path = url.pathname.slice('/sgdb'.length)
  if (!SGDB_PATH.test(path)) return reply('Introuvable', 404)
  const params = new URLSearchParams()
  for (const [k, v] of url.searchParams) if (SGDB_PARAMS.has(k) && v.length <= 100) params.set(k, v)
  params.sort()
  const qs = params.size ? `?${params}` : ''
  return cached(`https://relais.appjeux/sgdb${path}${qs}`, DAY, ctx, () =>
    fetch(`https://www.steamgriddb.com/api/v2${path}${qs}`, { headers: { Authorization: `Bearer ${env.SGDB_KEY}` } })
  )
}

/** Jeux possédés d'un compte Steam (profil public) : seulement cet appel, aucun autre service Steam. */
async function steamOwned(url, env, ctx) {
  const id = url.searchParams.get('steamid') ?? ''
  if (!STEAM_ID.test(id)) return reply('SteamID invalide', 400)
  return cached(`https://relais.appjeux/steam/owned/${id}`, STEAM_TTL, ctx, () =>
    fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(env.STEAM_KEY)}&steamid=${id}&include_appinfo=1&include_played_free_games=1&format=json`)
  )
}

/**
 * Réponse en cache, sinon chargée puis mise en cache si elle a réussi. Une erreur du service est renvoyée sans son
 * texte (rien de ce que le service répond sur la clé ne ressort) ; une clé refusée devient 502 : le problème est au relais.
 */
async function cached(key, ttl, ctx, load) {
  const cache = caches.default
  const hit = await cache.match(key)
  if (hit) return hit
  const res = await load()
  if (!res.ok) return reply(`Erreur ${res.status} du service`, res.status === 401 || res.status === 403 ? 502 : res.status)
  const out = new Response(await res.arrayBuffer(), {
    status: 200,
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json', 'Cache-Control': `public, max-age=${ttl}` }
  })
  ctx.waitUntil(cache.put(key, out.clone()))
  return out
}

async function sha256(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const reply = (text, status) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
