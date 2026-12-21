// Bibliothèque Steam complète (jeux possédés, installés ou non), lue avec l'API Web Steam et la clé de
// l'utilisateur. Gardée dans un fichier pour s'afficher dès le démarrage, relue au plus toutes les 6 h.
import { app } from 'electron'
import { hasSteamApi, relay } from '@shared/relay'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Settings, SteamLibrary as SteamLibraryState, SteamOwnedGame } from '@shared/types'
import { debugFetch } from './debugLog'
import { steamInstallPath } from './platforms'

const REFRESH_MS = 6 * 60 * 60 * 1000

/** Dernier compte connecté au client Steam de ce PC (loginusers.vdf), ou le premier listé. */
export function parseLoginUsers(vdf: string): string | null {
  const users = [...vdf.matchAll(/"(\d{17})"\s*\{([^}]*)\}/g)].map((m) => ({ id: m[1], recent: /"MostRecent"\s+"1"/i.test(m[2]) }))
  return (users.find((u) => u.recent) ?? users[0])?.id ?? null
}

/** Jeux de la réponse de GetOwnedGames, du plus joué au moins joué. */
export function parseOwnedGames(json: unknown): SteamOwnedGame[] {
  const games = (json as { response?: { games?: { appid?: number; name?: string; playtime_forever?: number; rtime_last_played?: number }[] } })?.response?.games ?? []
  return games
    .filter((g) => Number.isInteger(g.appid) && g.name)
    .map((g) => ({ appId: g.appid!, name: g.name!, playtimeMin: g.playtime_forever ?? 0, lastPlayed: g.rtime_last_played ? g.rtime_last_played * 1000 : undefined }))
    .sort((a, b) => b.playtimeMin - a.playtimeMin || a.name.localeCompare(b.name, 'fr'))
}

export class SteamLibrary {
  state: SteamLibraryState = { games: [] }
  private file = join(app.getPath('userData'), 'steam-bibliotheque.json')
  private running: Promise<number> | null = null

  constructor(private settings: () => Settings, private onChange: () => void) {}

  async load(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as SteamLibraryState
      if (Array.isArray(saved.games)) this.state = { games: saved.games, at: saved.at }
    } catch {
      /* jamais lue */
    }
    this.onChange()
  }

  /** Relit la liste si la dernière lecture date de plus de 6 h (ou si `force`). Renvoie le nombre de jeux. */
  refresh(force = false): Promise<number> {
    if (!force && this.state.at && Date.now() - this.state.at < REFRESH_MS) return Promise.resolve(this.state.games.length)
    this.running ??= this.fetch().finally(() => (this.running = null))
    return this.running
  }

  private async fetch(): Promise<number> {
    const s = this.settings()
    if (!hasSteamApi(s)) {
      this.state = { games: [] }
      this.onChange()
      return 0
    }
    this.state = { ...this.state, loading: true, error: undefined }
    this.onChange()
    try {
      const steamId = s.steamId.trim() || (await this.localSteamId())
      if (!steamId) throw new Error('Compte Steam introuvable sur ce PC : indique ton SteamID64 dans Paramètres › Clés API')
      // Clé personnelle si elle est renseignée, sinon le relais AppJeux (la clé reste sur le serveur).
      const url = s.steamApiKey
        ? `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(s.steamApiKey)}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1&format=json`
        : `${relay.url}/steam/owned?steamid=${encodeURIComponent(steamId)}`
      const res = await debugFetch(url, { signal: AbortSignal.timeout(20_000) }, 'Steam (bibliothèque)')
      if (res.status === 401 || res.status === 403) throw new Error('Clé Steam refusée')
      if (!res.ok) throw new Error(`Steam : ${res.status}`)
      const json = await res.json()
      // Profil privé consulté avec la clé d'un autre compte : Steam répond sans liste de jeux.
      if (!(json as { response?: { games?: unknown } })?.response?.games) throw new Error('Steam ne renvoie aucun jeu : vérifie que la clé appartient à ce compte ou que ses détails de jeux sont publics')
      const games = parseOwnedGames(json)
      this.state = { games, at: Date.now() }
      await writeFile(this.file, JSON.stringify(this.state), 'utf8').catch(() => undefined)
      return games.length
    } catch (e) {
      this.state = { games: this.state.games, at: this.state.at, error: e instanceof Error ? e.message : String(e) }
      throw e
    } finally {
      this.onChange()
    }
  }

  private async localSteamId(): Promise<string | null> {
    const path = await steamInstallPath()
    if (!path) return null
    return parseLoginUsers(await readFile(join(path, 'config', 'loginusers.vdf'), 'utf8').catch(() => ''))
  }
}
