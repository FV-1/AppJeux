// Séries de cartes : composées une fois par jeu (IGDB, wiki Fandom, sinon visuels de la Fiche), puis figées.
// Une Série d'une version précédente est complétée : des cartes s'ajoutent, aucune n'est retirée.
import { basename } from 'node:path'
import type { Game } from '@shared/types'
import { CARD_KINDS, KIND_RARITY, RARITIES, SERIES_VERSION, type CardDef, type CardKind, type CardSeries } from '@shared/cards'
import type { WikiEntry, WikiFamilies } from './fandom'
import type { CardArt } from './sources'

/** Cartes au plus par famille. */
export const SERIES_LIMITS: Record<CardKind, number> = { cover: 1, scene: 4, artwork: 6, character: 80, boss: 40, enemy: 60, item: 60, weapon: 60, spell: 40, card: 100 }
/** Au-delà, les familles les plus nombreuses sont réduites : une Série doit rester faisable. */
export const SERIES_MAX = 250
/** Série réduite (jeu inconnu d'IGDB et sans wiki) : jaquette, bannière, et quelques captures. */
const REDUCED_SCENES = 3
const DESCRIPTION_MAX = 600

export const gameTitle = (g: Pick<Game, 'customName' | 'fiche' | 'folder'>) => g.customName ?? g.fiche?.title ?? basename(g.folder)

const clip = (text: string | undefined) => {
  const t = text?.trim()
  if (!t) return undefined
  return t.length > DESCRIPTION_MAX ? t.slice(0, DESCRIPTION_MAX - 1).trimEnd() + '…' : t
}

const nameKey = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

/** Carte en préparation ; `weight` : importance de sa page de wiki (retirée de la Série finale). */
type Draft = Omit<CardDef, 'id' | 'n'> & { weight?: number }

/**
 * Une famille sans doublon de nom, bornée. Un doublon venu du wiki prête son importance à la carte gardée (un
 * personnage IGDB reçoit celle de sa page de wiki).
 */
function family(kind: CardKind, entries: { name: string; remote?: string; description?: string; weight?: number }[]): Draft[] {
  const byName = new Map<string, Draft>()
  for (const e of entries) {
    const k = nameKey(e.name)
    const known = byName.get(k)
    if (known) {
      known.weight ??= e.weight
      continue
    }
    if (!k || !e.remote) continue
    byName.set(k, { kind, name: e.name, remote: e.remote, ...(e.description ? { description: clip(e.description) } : {}), ...(e.weight ? { weight: e.weight } : {}) })
  }
  return [...byName.values()].slice(0, SERIES_LIMITS[kind])
}

/** Part des cartes d'une famille qui montent d'une rareté (pages les plus longues) ou en descendent d'une. */
const IMPORTANT_SHARE = 0.1
const MINOR_SHARE = 0.4
/** Familles trop petites pour être classées : toutes à la rareté de leur famille. */
const RANKED_MIN = 5

/**
 * Rareté propre à chaque carte d'après l'importance de sa page : dans chaque famille, les 10 % de pages les plus
 * longues montent d'une rareté (personnages principaux), les 40 % les plus courtes en descendent d'une
 * (figurants). Seules les cartes du wiki sont classées ; scènes, artworks et jaquette gardent leur rareté.
 */
export function rankByImportance(cards: Draft[]): void {
  const ranked = cards.filter((c) => c.weight).sort((a, b) => b.weight! - a.weight!)
  if (ranked.length < RANKED_MIN) return
  const top = Math.max(1, Math.round(ranked.length * IMPORTANT_SHARE))
  const bottom = Math.round(ranked.length * MINOR_SHARE)
  ranked.forEach((c, i) => {
    const base = RARITIES.indexOf(KIND_RARITY[c.kind])
    const shift = i < top ? 1 : i >= ranked.length - bottom ? -1 : 0
    const r = RARITIES[Math.max(0, Math.min(RARITIES.length - 1, base + shift))]
    if (r !== KIND_RARITY[c.kind]) c.rarity = r
  })
}

/** Réduit les familles les plus nombreuses jusqu'à SERIES_MAX cartes en tout. */
function capTotal(groups: Map<CardKind, Draft[]>): void {
  let total = [...groups.values()].reduce((t, g) => t + g.length, 0)
  while (total > SERIES_MAX) {
    const biggest = [...groups.values()].reduce((a, b) => (b.length > a.length ? b : a))
    biggest.pop()
    total--
  }
}

const wikiEntries = (list: WikiEntry[] | undefined) => (list ?? []).map((e) => ({ name: e.name, remote: e.image, description: e.description, weight: e.weight }))

/**
 * Série d'un jeu. `art` : visuels IGDB ; `wiki` : familles du wiki Fandom. Sans l'un ni l'autre, Série réduite
 * à la jaquette et aux visuels de la Fiche. Les captures de la Fiche, déjà en cache, passent avant celles
 * d'IGDB ; les personnages IGDB avant ceux du wiki. Null si le jeu n'a aucune image.
 */
export function assembleSeries(g: Game, art: CardArt | undefined, wiki: { wiki: string; families: WikiFamilies } | null | undefined, now: number): CardSeries | null {
  const title = gameTitle(g)
  const f = g.fiche
  const fam = wiki?.families ?? {}
  const reduced = !art && !Object.values(fam).some((l) => l?.length)
  const groups = new Map<CardKind, Draft[]>()
  const shots = [...new Set([...(f?.screenshots ?? []), ...(art?.screenshots ?? [])])]
  groups.set('scene', family('scene', shots.slice(0, reduced ? REDUCED_SCENES : undefined).map((remote, i) => ({ name: `Scène n°${i + 1}`, remote }))))
  const artworks = art?.artworks.length ? art.artworks : f?.hero ? [f.hero] : []
  groups.set('artwork', family('artwork', artworks.slice(0, reduced ? 1 : undefined).map((remote, i) => ({ name: `Artwork n°${i + 1}`, remote }))))
  groups.set('character', family('character', [...(art?.characters ?? []).map((c) => ({ name: c.name, remote: c.image, description: c.description })), ...wikiEntries(fam.character)]))
  for (const kind of ['boss', 'enemy', 'item', 'weapon', 'spell', 'card'] as const) groups.set(kind, family(kind, wikiEntries(fam[kind])))
  // Un boss est aussi un personnage sur certains wikis : il reste boss.
  const bosses = new Set(groups.get('boss')!.map((c) => nameKey(c.name)))
  groups.set('character', groups.get('character')!.filter((c) => !bosses.has(nameKey(c.name))))
  groups.set('cover', f?.cover ? [{ kind: 'cover', name: title, remote: f.cover, ...(f.summary ? { description: clip(f.summary) } : {}) }] : [])
  capTotal(groups)
  for (const cards of groups.values()) rankByImportance(cards)
  const drafts = CARD_KINDS.flatMap((k) => groups.get(k) ?? [])
  if (!drafts.length) return null
  // Identifiant : famille et rang dans la famille ; numéro : de la plus commune à la plus rare.
  const rank: Partial<Record<CardKind, number>> = {}
  return {
    gameId: g.id,
    title,
    createdAt: now,
    v: SERIES_VERSION,
    ...(wiki ? { wiki: wiki.wiki } : {}),
    ...(reduced ? { reduced: true } : {}),
    cards: drafts.map(({ weight: _weight, ...c }, i) => {
      const k = (rank[c.kind] = (rank[c.kind] ?? 0) + 1)
      return { ...c, id: `${g.id}:${c.kind}:${k}`, n: i + 1 }
    })
  }
}

/**
 * Complète une Série existante avec une Série recomposée : chaque carte déjà là est gardée (son identifiant,
 * donc les exemplaires possédés, ne change pas) et prend la rareté recalculée de sa carte recomposée ; les
 * nouvelles reçoivent les rangs suivants de leur famille. La numérotation est refaite, de la plus commune à la
 * plus rare. `keep` (changement de wiki) : seules les anciennes cartes qu'il accepte sont gardées (celles
 * possédées), les autres venaient peut-être du mauvais wiki.
 */
export function mergeSeries(old: CardSeries, fresh: CardSeries, keep?: (card: CardDef) => boolean): CardSeries {
  const rarityOfFresh = new Map(fresh.cards.map((c) => [`${c.kind}:${nameKey(c.name)}`, c.rarity]))
  const cards = old.cards
    .filter((c) => !keep || keep(c))
    .map(({ rarity: _old, ...c }) => {
      const r = c.kind === 'scene' || c.kind === 'artwork' || c.kind === 'cover' ? undefined : rarityOfFresh.get(`${c.kind}:${nameKey(c.name)}`)
      return r ? { ...c, rarity: r } : c
    })
  const known = new Set(cards.map((c) => `${c.kind}:${nameKey(c.name)}`))
  const images = new Set(cards.map((c) => c.remote).filter(Boolean))
  const rank: Partial<Record<CardKind, number>> = {}
  // Rangs comptés sur toutes les anciennes cartes, même écartées : un identifiant n'est jamais réutilisé.
  for (const c of old.cards) rank[c.kind] = Math.max(rank[c.kind] ?? 0, Number(c.id.split(':').pop()) || 0)
  for (const c of fresh.cards) {
    // Scènes et artworks portent un nom générique : reconnus à leur image.
    const generic = c.kind === 'scene' || c.kind === 'artwork' || c.kind === 'cover'
    if (generic ? images.has(c.remote) || (c.kind === 'cover' && cards.some((x) => x.kind === 'cover')) : known.has(`${c.kind}:${nameKey(c.name)}`)) continue
    const k = (rank[c.kind] = (rank[c.kind] ?? 0) + 1)
    cards.push({ ...c, id: `${old.gameId}:${c.kind}:${k}` })
  }
  const order = (c: CardDef) => CARD_KINDS.indexOf(c.kind)
  const sorted = cards.map((c, i) => ({ c, i })).sort((a, b) => order(a.c) - order(b.c) || a.i - b.i)
  const scenes = { scene: 0, artwork: 0 }
  return {
    ...old,
    v: fresh.v,
    ...(fresh.wiki ? { wiki: fresh.wiki } : {}),
    reduced: old.reduced && fresh.reduced ? true : undefined,
    cards: sorted.map(({ c }, i) => {
      // « Scène n°3 » suit la nouvelle numérotation de sa famille.
      const name = c.kind === 'scene' || c.kind === 'artwork' ? `${c.kind === 'scene' ? 'Scène' : 'Artwork'} n°${++scenes[c.kind]}` : c.name
      return { ...c, name, n: i + 1 }
    })
  }
}
