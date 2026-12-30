// Règles des cartes à collectionner : Boosters gagnés, tirage, recyclage et fabrication. Sans accès au disque
// ni au réseau (voir cardSeries.ts pour la création des Séries) : tout se teste avec un hasard fourni.
import type { Game } from '@shared/types'
import {
  craftCost,
  DUST_VALUE,
  HOLO_CHANCE,
  HOLO_DUST_FACTOR,
  HOUR_MILESTONES,
  MISSING_WEIGHT,
  PACK_SECONDS,
  PACK_SIZE,
  PROGRESS_MIN_CARDS,
  PROGRESS_STEPS,
  RARITIES,
  RARITY_WEIGHTS,
  dayKey,
  ownedCount,
  rarityOf,
  seriesComplete,
  type CardDef,
  type CardSeries,
  type CardsData,
  type CardsSummary,
  type DrawnCard,
  type Pack,
  type PackReason,
  type Rarity
} from '@shared/cards'

/** Hasard entre 0 (inclus) et 1 (exclu). */
export type Rand = () => number

export const newCardsData = (now: number): CardsData => ({ enabledAt: now, dust: 0, opened: 0, packs: [], owned: {}, series: {}, playPacks: {}, milestones: [] })

/** Données d'un ancien fichier (ou d'un import) complétées des champs manquants. */
export function cardsFromRaw(raw: Partial<CardsData> | undefined): CardsData | undefined {
  if (!raw || typeof raw !== 'object' || typeof raw.enabledAt !== 'number') return undefined
  return { ...newCardsData(raw.enabledAt), ...raw }
}

type Pause = { from: number; to: number }

/**
 * Temps de jeu suivi par AppJeux depuis `since` (secondes) : seules les Sessions des parties lancées depuis
 * AppJeux comptent (pas celles retrouvées dans les journaux d'un jeu, comme le temps Steam), sans les périodes où
 * les cartes étaient désactivées.
 */
export function playedSince(g: Pick<Game, 'sessions'>, since: number, pauses: Pause[] = []): number {
  let ms = 0
  for (const s of g.sessions) {
    if (s.source) continue
    const start = Math.max(s.start, since)
    if (s.end <= start) continue
    ms += s.end - start
    for (const p of pauses) ms -= Math.max(0, Math.min(s.end, p.to) - Math.max(start, p.from))
  }
  return Math.max(0, Math.floor(ms / 1000))
}

/** Périodes de désactivation, y compris celle en cours. */
const pausesOf = (c: CardsData, now: number): Pause[] => [...(c.pauses ?? []), ...(c.pausedAt != null ? [{ from: c.pausedAt, to: now }] : [])]
const pausedAt = (c: CardsData, t: number, now: number) => pausesOf(c, now).some((p) => t >= p.from && t < p.to)

/** Temps déjà compté vers le prochain Booster du jeu. */
export const progressSec = (c: CardsData, g: Pick<Game, 'sessions'>, now = Date.now()) => playedSince(g, c.enabledAt, pausesOf(c, now)) % PACK_SECONDS

/** Cartes désactivées : une période commence, où rien n'est compté. */
export function pauseCards(c: CardsData, now: number): void {
  c.pausedAt ??= now
}

/** Cartes réactivées : la période de désactivation est fermée. */
export function resumeCards(c: CardsData, now: number): void {
  if (c.pausedAt == null) return
  if (now > c.pausedAt) (c.pauses ??= []).push({ from: c.pausedAt, to: now })
  delete c.pausedAt
}

/**
 * Identité d'un jeu qui survit à son retrait : un jeu retiré puis remis reçoit un nouvel identifiant, mais
 * garde son Dossier d'installation, son Fichier de jeu ou son numéro de Plateforme.
 */
export function gameKey(g: Pick<Game, 'id' | 'folder' | 'platform' | 'platformId' | 'emulation'>): string {
  if (g.emulation) return `emu:${g.emulation.system}:${(g.emulation.titleId ?? g.emulation.file).toLowerCase()}`
  if (g.platform) return `${g.platform}:${(g.platformId ?? g.folder).toLowerCase()}`
  return `pc:${(g.folder || g.id).toLowerCase().replace(/[\\/]+$/, '')}`
}

let packSeq = 0
const packId = (now: number) => `${now.toString(36)}-${(packSeq++).toString(36)}`

function addPack(c: CardsData, now: number, reason: PackReason, gameId?: string): void {
  c.packs.push(gameId ? { id: packId(now), gameId, reason, at: now } : { id: packId(now), reason, at: now })
}

/** Récompense un jalon une seule fois ; renvoie vrai s'il est nouveau. */
function milestone(c: CardsData, key: string): boolean {
  if (c.milestones.includes(key)) return false
  c.milestones.push(key)
  return true
}

/**
 * Donne les Boosters gagnés depuis la dernière fois : heures jouées, jalons, Séries complétées. Le calcul part
 * toujours des données (Sessions, statuts, cartes possédées) : le refaire ne donne jamais deux fois la même
 * chose. Renvoie vrai si un Booster a été ajouté.
 */
export function reconcileCards(c: CardsData, games: Game[], now: number): boolean {
  const before = c.packs.length
  const pauses = pausesOf(c, now)
  for (const g of games) {
    const key = gameKey(g)
    const sec = playedSince(g, c.enabledAt, pauses)
    const earned = Math.floor(sec / PACK_SECONDS)
    const given = c.playPacks[g.id] ?? 0
    // Série déjà complète : un Booster général plutôt qu'un Booster de doublons.
    const done = !!c.series[g.id] && seriesComplete(c.series[g.id], c.owned)
    for (let i = given; i < earned; i++) addPack(c, now, 'playtime', done ? undefined : g.id)
    if (earned > given) c.playPacks[g.id] = earned
    for (const h of HOUR_MILESTONES) if (sec >= h * 3600 && milestone(c, `hours:${h}:${key}`)) addPack(c, now, 'hours')
    // Jeu ajouté ou terminé pendant que les cartes étaient désactivées : rien.
    if (g.addedAt >= c.enabledAt && !pausedAt(c, g.addedAt, now) && milestone(c, `added:${key}`)) addPack(c, now, 'added')
    const finishedAt = g.finishedAt ?? 0
    if (g.finished && finishedAt >= c.enabledAt && !pausedAt(c, finishedAt, now) && milestone(c, `finished:${key}`)) addPack(c, now, 'finished')
  }
  for (const s of Object.values(c.series)) {
    if (s.cards.length >= PROGRESS_MIN_CARDS) {
      const pct = (ownedCount(s, c.owned) / s.cards.length) * 100
      for (const step of PROGRESS_STEPS) if (pct >= step && milestone(c, `progress:${step}:${s.gameId}`)) addPack(c, now, 'progress')
    }
    if (seriesComplete(s, c.owned) && milestone(c, `complete:${s.gameId}`)) {
      addPack(c, now, 'complete')
      addPack(c, now, 'complete')
    }
  }
  return c.packs.length > before
}

export function cardsSummary(c: CardsData, now: number): CardsSummary {
  return { pending: c.packs.length, daily: c.lastDaily !== dayKey(now), dust: c.dust }
}

/** Récupère le Booster du jour ; faux s'il l'a déjà été aujourd'hui (les jours manqués ne se cumulent pas). */
export function claimDaily(c: CardsData, now: number): boolean {
  const day = dayKey(now)
  if (c.lastDaily === day) return false
  c.lastDaily = day
  addPack(c, now, 'daily')
  return true
}

export function giveDebugPacks(c: CardsData, count: number, now: number, gameId?: string): void {
  for (let i = 0; i < Math.max(0, Math.min(100, Math.floor(count))); i++) addPack(c, now, 'debug', gameId)
}

/** Rareté tirée selon les chances, parmi `allowed`. */
function rollRarity(rand: Rand, allowed: Rarity[]): Rarity {
  const total = allowed.reduce((t, r) => t + RARITY_WEIGHTS[r], 0)
  let x = rand() * total
  for (const r of allowed) {
    x -= RARITY_WEIGHTS[r]
    if (x < 0) return r
  }
  return allowed[allowed.length - 1]
}

/** Rareté présente la plus proche (à égalité, la plus commune) : une Série réduite n'a pas toutes les raretés. */
function nearest(r: Rarity, available: Set<Rarity>): Rarity {
  const i = RARITIES.indexOf(r)
  for (let d = 0; d < RARITIES.length; d++) {
    for (const j of [i - d, i + d]) if (j >= 0 && j < RARITIES.length && available.has(RARITIES[j])) return RARITIES[j]
  }
  return r
}

interface PoolCard {
  card: CardDef
  series: CardSeries
}

export interface PackOptions {
  /** Boosters de test : rareté et version holo de la dernière carte, pour voir chaque effet à coup sûr. */
  rarity?: Rarity
  holo?: boolean
  /** Compteur de pitié atteint : une carte jamais obtenue au moins, si la réserve en contient. */
  guaranteeNew?: boolean
  /** Booster d'un jeu : les cartes manquantes sortent plus souvent. */
  favorMissing?: boolean
}

/** Tirage dans une rareté : poids MISSING_WEIGHT pour une carte manquante si `favor`, 1 sinon. */
function pickFrom(bucket: PoolCard[], c: CardsData, rand: Rand, favor: boolean): PoolCard {
  if (!favor) return bucket[Math.floor(rand() * bucket.length)]
  const weight = (p: PoolCard) => (c.owned[p.card.id] ? 1 : MISSING_WEIGHT)
  let x = rand() * bucket.reduce((t, p) => t + weight(p), 0)
  for (const p of bucket) {
    x -= weight(p)
    if (x < 0) return p
  }
  return bucket[bucket.length - 1]
}

/**
 * Tire les cartes d'un Booster dans les Séries données (celle du jeu, ou toutes celles de la Bibliothèque) et
 * les ajoute à la collection. Au moins une carte Rare ou mieux, si la réserve en contient.
 */
export function openPack(c: CardsData, pool: CardSeries[], rand: Rand, now: number, force: PackOptions = {}): DrawnCard[] {
  const byRarity = new Map<Rarity, PoolCard[]>()
  for (const s of pool)
    for (const card of s.cards) {
      const r = rarityOf(card)
      byRarity.set(r, [...(byRarity.get(r) ?? []), { card, series: s }])
    }
  const available = new Set(byRarity.keys())
  if (!available.size) throw new Error('Aucune carte à tirer pour ce Booster')
  const rarities = Array.from({ length: PACK_SIZE }, () => nearest(rollRarity(rand, RARITIES), available))
  const better = RARITIES.slice(1).filter((r) => available.has(r))
  if (better.length && !rarities.some((r) => r !== 'common')) rarities[PACK_SIZE - 1] = rollRarity(rand, better)
  if (force.rarity) rarities[PACK_SIZE - 1] = nearest(force.rarity, available)
  // Pitié : la dernière carte est prise parmi celles jamais obtenues (rareté tirée parmi celles qui en ont).
  let guaranteed: PoolCard | undefined
  if (force.guaranteeNew) {
    const missing = [...byRarity.values()].flat().filter((p) => !c.owned[p.card.id])
    if (missing.length) {
      const r = rollRarity(rand, RARITIES.filter((x) => missing.some((p) => rarityOf(p.card) === x)))
      const choices = missing.filter((p) => rarityOf(p.card) === r)
      guaranteed = choices[Math.floor(rand() * choices.length)]
      rarities[PACK_SIZE - 1] = r
    }
  }

  const out: DrawnCard[] = []
  const picked = new Set<string>()
  for (const [slot, r] of rarities.entries()) {
    const bucket = byRarity.get(r)!
    // Une même carte deux fois dans un Booster seulement si sa rareté n'en offre pas assez d'autres.
    const favor = !!force.favorMissing
    let pick = slot === PACK_SIZE - 1 && guaranteed ? guaranteed : pickFrom(bucket, c, rand, favor)
    for (let tries = 0; picked.has(pick.card.id) && tries < 4; tries++) pick = pickFrom(bucket, c, rand, favor)
    picked.add(pick.card.id)
    const holo = rand() < HOLO_CHANCE || (!!force.holo && slot === PACK_SIZE - 1)
    const owned = (c.owned[pick.card.id] ??= { n: 0, h: 0, firstAt: now })
    const isNew = holo ? owned.h === 0 : owned.n === 0
    if (holo) owned.h++
    else owned.n++
    out.push({ card: pick.card, gameId: pick.series.gameId, title: pick.series.title, holo, isNew })
  }
  c.opened++
  return out
}

/** Booster en attente retiré de la liste. */
export function takePack(c: CardsData, id?: string): Pack {
  const i = id ? c.packs.findIndex((p) => p.id === id) : 0
  const pack = c.packs[i]
  if (i < 0 || !pack) throw new Error('Booster introuvable')
  c.packs.splice(i, 1)
  return pack
}

/** Recycle tous les doublons (un exemplaire de chaque version est gardé) ; renvoie la Poussière gagnée. */
export function recycleDuplicates(c: CardsData, series: CardSeries[]): number {
  let dust = 0
  for (const s of series)
    for (const card of s.cards) {
      const o = c.owned[card.id]
      if (!o) continue
      const value = DUST_VALUE[rarityOf(card)]
      dust += Math.max(0, o.n - 1) * value + Math.max(0, o.h - 1) * value * HOLO_DUST_FACTOR
      o.n = Math.min(o.n, 1)
      o.h = Math.min(o.h, 1)
    }
  c.dust += dust
  return dust
}

/** Fabrique une carte manquante (version normale) avec de la Poussière. */
export function craftCard(c: CardsData, card: CardDef, now: number): void {
  if (c.owned[card.id]) throw new Error('Carte déjà possédée')
  const cost = craftCost(rarityOf(card))
  if (c.dust < cost) throw new Error(`Il faut ${cost} de Poussière`)
  c.dust -= cost
  c.owned[card.id] = { n: 1, h: 0, firstAt: now }
}
