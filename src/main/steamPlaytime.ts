import type { Game, SteamOwnedGame } from '@shared/types'

/**
 * Temps de jeu relevé par Steam ajouté aux jeux Steam de la Bibliothèque. S'il dépasse celui d'AppJeux (jeu joué
 * hors AppJeux) et que `count` est vrai, il sert de total et de date de dernière partie ; le temps d'AppJeux reste
 * dans appPlaytimeSec.
 */
export function withSteamPlaytime(games: Game[], owned: SteamOwnedGame[], count: boolean): Game[] {
  if (!owned.length) return games
  const byId = new Map(owned.map((o) => [String(o.appId), o]))
  return games.map((g) => {
    const o = g.platform === 'steam' && g.platformId ? byId.get(g.platformId) : undefined
    if (!o?.playtimeMin) return g
    const steamSec = o.playtimeMin * 60
    if (!count || steamSec <= g.playtimeSec) return { ...g, steamPlaytimeSec: steamSec }
    return { ...g, steamPlaytimeSec: steamSec, appPlaytimeSec: g.playtimeSec, playtimeSec: steamSec, lastPlayedAt: Math.max(g.lastPlayedAt ?? 0, o.lastPlayed ?? 0) || undefined }
  })
}
