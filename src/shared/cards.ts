// Cartes à collectionner : chaque Jeu de la Bibliothèque a sa Série de cartes, gagnées en ouvrant des Boosters.
// Vocabulaire : voir GLOSSARY.md (Carte, Série, Booster, Poussière).

/** Type (famille) d'une Carte : il fixe sa rareté. */
export type CardKind = 'scene' | 'enemy' | 'item' | 'artwork' | 'weapon' | 'spell' | 'card' | 'character' | 'boss' | 'cover'
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

/** Ordre des familles dans une Série : de la plus commune à la plus rare. */
export const CARD_KINDS: CardKind[] = ['scene', 'enemy', 'item', 'artwork', 'weapon', 'spell', 'card', 'character', 'boss', 'cover']
export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary']
export const RARITY_NAMES: Record<Rarity, string> = { common: 'Commune', rare: 'Rare', epic: 'Épique', legendary: 'Légendaire' }
export const KIND_NAMES: Record<CardKind, string> = {
  scene: 'Scène',
  enemy: 'Ennemi',
  item: 'Objet',
  artwork: 'Artwork',
  weapon: 'Arme',
  spell: 'Pouvoir',
  card: 'Carte',
  character: 'Personnage',
  boss: 'Boss',
  cover: 'Jaquette'
}
/** Nom d'une famille au pluriel (filtres de l'album). */
export const KIND_PLURALS: Record<CardKind, string> = {
  scene: 'Scènes',
  enemy: 'Ennemis',
  item: 'Objets',
  artwork: 'Artworks',
  weapon: 'Armes',
  spell: 'Pouvoirs',
  card: 'Cartes du jeu',
  character: 'Personnages',
  boss: 'Boss',
  cover: 'Jaquette'
}
export const KIND_RARITY: Record<CardKind, Rarity> = {
  scene: 'common',
  enemy: 'common',
  item: 'common',
  artwork: 'rare',
  weapon: 'rare',
  spell: 'rare',
  card: 'rare',
  character: 'epic',
  boss: 'legendary',
  cover: 'legendary'
}

/** Chances de chaque rareté pour une carte de Booster (sur 100). */
export const RARITY_WEIGHTS: Record<Rarity, number> = { common: 60, rare: 28, epic: 10, legendary: 2 }
export const HOLO_CHANCE = 0.05
export const PACK_SIZE = 5
/** Temps de jeu (suivi par AppJeux) qui rapporte un Booster du jeu. */
export const PACK_SECONDS = 3600
/** Heures de jeu sur un même jeu qui rapportent un Booster général. */
export const HOUR_MILESTONES = [10, 50]
/** Boosters de suite sans carte nouvelle : le suivant en garantit une (compteur de pitié). */
export const PITY_AFTER = 3
/** Booster d'un jeu : une carte manquante a ce poids face à une carte déjà possédée. */
export const MISSING_WEIGHT = 3
/** Paliers de complétion d'une Série (en %) qui rapportent chacun un Booster général. */
export const PROGRESS_STEPS = [25, 50, 75]
/** Séries trop petites pour des paliers (une Série réduite se complète vite). */
export const PROGRESS_MIN_CARDS = 12
/** Poussière rapportée par un doublon recyclé ; une carte holographique en rapporte HOLO_DUST_FACTOR fois plus. */
export const DUST_VALUE: Record<Rarity, number> = { common: 5, rare: 20, epic: 50, legendary: 200 }
export const HOLO_DUST_FACTOR = 4
/** Fabriquer une carte coûte CRAFT_FACTOR fois ce que rapporte son doublon. */
export const CRAFT_FACTOR = 8
export const craftCost = (r: Rarity) => DUST_VALUE[r] * CRAFT_FACTOR

export interface CardDef {
  /** `<gameId>:<type>:<numéro>` : stable, la Série étant figée à sa création. */
  id: string
  kind: CardKind
  name: string
  /** Numéro dans la Série (1 à N). */
  n: number
  /** Image d'origine (https, ou visuel déjà en cache de la Fiche). */
  remote?: string
  /** Copie locale (appjeux://img/cartes/…), faite quand la carte est obtenue. */
  image?: string
  /** Texte du dos de la carte. */
  description?: string
  /** Rareté propre à cette carte (personnage principal plus rare qu'un figurant) ; absente : celle de sa famille. */
  rarity?: Rarity
}

/**
 * Version des Séries : une Série plus ancienne est complétée (cartes ajoutées, jamais retirées).
 * 2 : familles des wikis ; 3 : rareté propre à chaque carte selon l'importance de sa page.
 */
export const SERIES_VERSION = 3

export interface CardSeries {
  gameId: string
  title: string
  createdAt: number
  /** Absent : Série d'avant les wikis (au plus 6 personnages), à compléter. */
  v?: number
  /** Wiki Fandom d'où viennent les familles (personnages, armes…). */
  wiki?: string
  /** Série réduite : jeu inconnu d'IGDB (jaquette et visuels de la Fiche seulement). */
  reduced?: boolean
  /** Série créée sans IGDB (clés absentes ou refusées) : complétée dès qu'IGDB répond. */
  noIgdb?: boolean
  cards: CardDef[]
}

/** Exemplaires possédés d'une carte : normaux et holographiques. */
export interface OwnedCard {
  n: number
  h: number
  firstAt: number
}

export type PackReason = 'playtime' | 'daily' | 'added' | 'finished' | 'hours' | 'complete' | 'progress' | 'debug'
export const PACK_REASONS: Record<PackReason, string> = {
  playtime: 'Une heure de jeu',
  daily: 'Booster du jour',
  added: 'Nouveau jeu',
  finished: 'Jeu terminé',
  hours: 'Heures de jeu',
  complete: 'Série complétée',
  progress: 'Palier de série',
  debug: 'Debug'
}

/** Booster en attente : celui d'un jeu (`gameId`) ou général (cartes de toute la Bibliothèque). */
export interface Pack {
  id: string
  gameId?: string
  reason: PackReason
  at: number
}

export interface CardsData {
  /** Activation : seules les parties jouées depuis comptent. */
  enabledAt: number
  dust: number
  opened: number
  packs: Pack[]
  owned: Record<string, OwnedCard>
  series: Record<string, CardSeries>
  /** Boosters de temps de jeu déjà donnés, par jeu. */
  playPacks: Record<string, number>
  /** Jalons déjà récompensés (une clé chacun : un jeu retiré puis remis ne redonne rien). */
  milestones: string[]
  /** Jour (aaaa-mm-jj) du dernier Booster du jour récupéré. */
  lastDaily?: string
  /** Boosters ouverts de suite sans carte nouvelle (compteur de pitié). */
  dry?: number
  /** Périodes où les cartes étaient désactivées : le temps joué n'y compte pas. */
  pauses?: { from: number; to: number }[]
  /** Désactivées depuis cette date (absent : activées). */
  pausedAt?: number
  /** Wiki choisi à la main pour un jeu (`hades`, `zelda/fr`) ; null : aucun wiki. Absent : recherche automatique. */
  wikiOverrides?: Record<string, string | null>
}

/** Résumé envoyé avec l'état de l'appli (badge de l'onglet Cartes). */
export interface CardsSummary {
  pending: number
  daily: boolean
  dust: number
}

export interface DrawnCard {
  card: CardDef
  gameId: string
  title: string
  holo: boolean
  /** Jamais obtenue avant ce Booster (dans cette version, normale ou holo). */
  isNew: boolean
}

export interface AlbumSeries extends CardSeries {
  /** Jeu retiré de la Bibliothèque : la Série reste, sans nouveaux Boosters. */
  archived: boolean
  /** Temps de jeu compté vers le prochain Booster du jeu (secondes). */
  progressSec: number
}

/** Série vue de l'album : sans ses cartes (une Série peut en compter plusieurs centaines). */
export interface SeriesSummary {
  gameId: string
  title: string
  archived: boolean
  progressSec: number
  reduced?: boolean
  wiki?: string
  total: number
  owned: number
  complete: boolean
  /** Visuel de la tuile : la jaquette, sinon une carte. */
  cover?: string
}

export interface AlbumStats {
  owned: number
  total: number
  holos: number
  complete: number
  /** Poussière que rapporterait le recyclage des doublons. */
  duplicatesDust: number
}

export interface CardsAlbum {
  series: SeriesSummary[]
  stats: AlbumStats
  packs: Pack[]
  dust: number
  opened: number
  daily: boolean
  /** Séries manquantes en cours de création (relire l'album un peu plus tard). */
  building?: boolean
  /** Avancement de la création des Séries (jeux traités sur jeux à traiter). */
  buildProgress?: { done: number; total: number }
}

/** Une Série avec ses cartes (vue d'une Série, Fiche d'un jeu). */
export interface GameCards {
  series?: AlbumSeries
  owned: Record<string, OwnedCard>
  /** Boosters de ce jeu en attente. */
  packs: number
  dust: number
  building?: boolean
  /** Wiki choisi à la main (null : aucun) ; absent : recherche automatique. */
  wikiOverride?: string | null
}

/** Aperçu d'un wiki avant de le choisir pour un jeu. */
export interface WikiPreview {
  /** Identifiant normalisé (`hades`, `zelda/fr`). */
  wiki: string
  name: string
  /** Cartes avec image trouvées par famille. */
  families: Partial<Record<CardKind, number>>
}

/** `add` : un seul Booster en attente, du jeu donné (ou général sans jeu). */
export type CardsDebugAction = 'give' | 'add' | 'reset' | 'regen'

/** Booster de test (mode test illimité) : ne consomme rien ; `keep` ajoute ses cartes à la collection. */
export interface TestPackOptions {
  /** Booster de ce jeu (absent : Booster général). */
  gameId?: string
  /** Dernière carte forcée à cette rareté (la plus proche présente dans la Série). */
  rarity?: Rarity
  /** Dernière carte holographique. */
  holo?: boolean
  keep?: boolean
}

export const rarityOf = (c: Pick<CardDef, 'kind' | 'rarity'>): Rarity => c.rarity ?? KIND_RARITY[c.kind]

/** Une Série est complète quand chaque carte est possédée (normale ou holo). */
export const seriesComplete = (s: CardSeries, owned: Record<string, OwnedCard>) => s.cards.length > 0 && s.cards.every((c) => !!owned[c.id])

export const ownedCount = (s: CardSeries, owned: Record<string, OwnedCard>) => s.cards.filter((c) => owned[c.id]).length

/** Poussière que rapporterait le recyclage de tous les doublons (un exemplaire de chaque version est gardé). */
export function duplicatesDust(series: CardSeries[], owned: Record<string, OwnedCard>): number {
  let dust = 0
  for (const s of series)
    for (const c of s.cards) {
      const o = owned[c.id]
      if (o) dust += Math.max(0, o.n - 1) * DUST_VALUE[rarityOf(c)] + Math.max(0, o.h - 1) * DUST_VALUE[rarityOf(c)] * HOLO_DUST_FACTOR
    }
  return dust
}

/** Date locale aaaa-mm-jj. */
export function dayKey(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
