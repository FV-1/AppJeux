import type { Settings } from './types'

/**
 * Relais AppJeux (dossier relay/, un Cloudflare Worker) : il appelle IGDB, SteamGridDB et Steam avec des clés gardées
 * sur le serveur, pour que l'appli marche sans que chacun crée les siennes. Une clé personnelle passe avant le relais.
 * `url` vide : relais désactivé.
 */
export const relay = { url: 'https://appjeux-relais.vfalchun.workers.dev' }

type Keys = Pick<Settings, 'igdbClientId' | 'igdbClientSecret' | 'steamGridDbKey' | 'steamApiKey'>

/** Clés IGDB personnelles renseignées. */
export const ownIgdb = (s: Keys) => !!(s.igdbClientId && s.igdbClientSecret)
/** IGDB utilisable : clés personnelles ou relais. */
export const hasIgdb = (s: Keys) => ownIgdb(s) || !!relay.url
/** SteamGridDB utilisable : clé personnelle ou relais. */
export const hasSgdb = (s: Keys) => !!s.steamGridDbKey || !!relay.url
/** Liste des jeux Steam possédés utilisable : clé personnelle ou relais. */
export const hasSteamApi = (s: Keys) => !!s.steamApiKey || !!relay.url
