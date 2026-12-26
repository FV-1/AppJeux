// Jeux gratuits : jeux payants offerts pour un temps par les boutiques (à garder), réunis de plusieurs sources.

export type FreeSource = 'epic' | 'steam' | 'gamerpower'
export const FREE_SOURCES: FreeSource[] = ['epic', 'steam', 'gamerpower']
export const FREE_SOURCE_NAMES: Record<FreeSource, string> = { epic: 'Epic Games', steam: 'Steam', gamerpower: 'GamerPower' }

export interface FreeGame {
  /** Boutique + titre : le même jeu vu par deux sources n'a qu'un identifiant. */
  id: string
  title: string
  /** Boutique où récupérer le jeu (« Epic Games », « GOG », « Itch.io »…). */
  store: string
  source: FreeSource
  url: string
  /** Numéro Steam, quand l'offre vient de Steam même. */
  appId?: number
  /** Présentation donnée avec l'offre : sert si le jeu n'a de fiche ni sur Steam ni sur IGDB. */
  description?: string
  image?: string
  /** Image de secours si la première ne charge pas. */
  imageFallback?: string
  /** Prix habituel, prêt à afficher. */
  worth?: string
  start?: number
  end?: number
  /** Seul le jour de fin est sûr, pas l'heure (GamerPower). */
  endDayOnly?: boolean
  /** Une clé à activer, et non un ajout direct au compte. */
  key?: boolean
  /** Jeu pas encore dévoilé (« jeu mystère » d'Epic). */
  mystery?: boolean
}

export interface FreeGamesState {
  items: FreeGame[]
  /** Identifiants des offres en cours arrivées depuis la dernière visite de la page. */
  fresh: string[]
  /** Dernière vérification où au moins une source a répondu. */
  checkedAt?: number
  busy: boolean
  /** Sources muettes à la dernière vérification (leurs dernières offres connues restent affichées). */
  failed: FreeSource[]
}

/** Titre réduit à ses lettres et chiffres, pour rapprocher deux écritures du même jeu. */
export const titleKey = (title: string): string =>
  title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '')

export const isEnded = (g: FreeGame, now: number): boolean => g.end !== undefined && g.end <= now
export const isUpcoming = (g: FreeGame, now: number): boolean => g.start !== undefined && g.start > now
/** Offre à récupérer maintenant. Un jeu mystère n'en est une qu'une fois dévoilé. */
export const isClaimable = (g: FreeGame, now: number): boolean => !isEnded(g, now) && !isUpcoming(g, now) && !g.mystery

const BIG_STORES = ['Epic Games', 'Steam', 'GOG', 'Ubisoft', 'EA', 'Prime Gaming']
const rank = (g: FreeGame) => (BIG_STORES.includes(g.store) ? 0 : 1)

/** Grandes boutiques d'abord, puis ce qui se termine le plus tôt. */
export const byUrgency = (a: FreeGame, b: FreeGame): number =>
  rank(a) - rank(b) || (a.end ?? Infinity) - (b.end ?? Infinity) || a.title.localeCompare(b.title, 'fr') || 0

const HOUR = 3600_000
const day = (t: number, utc = false) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: utc ? 'UTC' : undefined }).replace(/^1 /, '1er ')

function duration(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return min % 60 ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${h} h`
}

/** « Encore 5 h 12 », « Jusqu'au 29 déc. » ou « Dès le 27 déc. à 17:00 ». */
export function offerTime(g: FreeGame, now: number): string {
  if (isEnded(g, now)) return 'Offre terminée'
  if (isUpcoming(g, now)) {
    const time = new Date(g.start!).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    return g.start! - now < 24 * HOUR ? `Dans ${duration(g.start! - now)}` : `Dès le ${day(g.start!)} à ${time}`
  }
  if (g.end === undefined) return 'Fin non précisée'
  if (g.endDayOnly) return `Jusqu'au ${day(g.end, true)}`
  return g.end - now < 48 * HOUR ? `Encore ${duration(g.end - now)}` : `Jusqu'au ${day(g.end)}`
}
