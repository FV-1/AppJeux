// Cartes à collectionner : Séries créées à la demande, ouverture des Boosters, recyclage et fabrication.
import type { Game } from '@shared/types'
import { duplicatesDust, ownedCount, PITY_AFTER, SERIES_VERSION, seriesComplete, type AlbumSeries, type WikiPreview, type CardDef, type CardsAlbum, type GameCards, type SeriesSummary, type TestPackOptions, type CardsDebugAction, type CardSeries, type DrawnCard, type Pack } from '@shared/cards'
import { cardsSummary, claimDaily, craftCard, giveDebugPacks, openPack, progressSec, recycleDuplicates, takePack } from './cards'
import { assembleSeries, gameTitle, mergeSeries } from './cardSeries'
import { debugLog } from './debugLog'
import { normalizeWiki, previewWiki, wikiFamilies } from './fandom'
import { CARD_ART_PREFIX, cacheCardImage, pruneCardImages, removeCardImage, removeCardImages } from './images'
import type { Library } from './library'
import { hasIgdb } from '@shared/relay'
import { igdbCardArt, IgdbKeysRefused, type CardArt } from './sources'

/** Délai avant de réessayer un jeu dont la Série n'a pas pu être créée (IGDB injoignable, aucune image). */
const RETRY_MS = 10 * 60_000

export class CardsService {
  /** Création de Séries en cours : une seule à la fois (IGDB limite le nombre de requêtes). */
  private building: Promise<void> | null = null
  private failedAt = new Map<string, number>()
  /** Ouvertures, fabrications et recyclages faits l'un après l'autre. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly library: Library) {}

  private get data() {
    return this.library.cards()
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.catch(() => undefined).then(job)
    this.queue = run.catch(() => undefined)
    return run
  }

  /**
   * Crée les Séries manquantes des jeux donnés (par défaut toute la Bibliothèque) et complète celles d'une
   * version précédente ; une Série n'est créée qu'une fois.
   */
  async ensureSeries(games: Game[] = this.library.games): Promise<void> {
    while (this.building) await this.building
    const now = Date.now()
    const missing = games.filter((g) => g.fiche && this.needsBuild(g) && now - (this.failedAt.get(g.id) ?? 0) > RETRY_MS)
    if (!missing.length) return
    this.building = this.build(missing).finally(() => {
      this.building = null
      this.progress = null
    })
    await this.building
  }

  /** Avancement de la création en cours (affiché dans l'album). */
  private progress: { done: number; total: number } | null = null

  /** Clés IGDB refusées par Twitch : les Séries sont créées sans IGDB jusqu'à ce que les clés changent. */
  private refusedKeys: string | null = null

  private get igdbKeys() {
    const s = this.library.settings
    return `${s.igdbClientId}:${s.igdbClientSecret}`
  }

  private get igdbUsable() {
    return hasIgdb(this.library.settings) && this.igdbKeys !== this.refusedKeys
  }

  /** Série absente, d'une version précédente, ou créée sans IGDB alors qu'IGDB est maintenant utilisable. */
  private needsBuild(g: Game): boolean {
    const s = this.data.series[g.id]
    return !s || (s.v ?? 1) < SERIES_VERSION || (!!s.noIgdb && this.igdbUsable)
  }

  /**
   * Visuels IGDB des jeux ; null sans IGDB (clés absentes ou refusées : Séries créées sans lui), 'error' si
   * IGDB est injoignable (les jeux sont alors réessayés plus tard).
   */
  private async igdbArt(games: Game[]): Promise<Map<string, CardArt> | null | 'error'> {
    if (!this.igdbUsable) return null
    try {
      return await igdbCardArt(
        this.library.settings,
        games.map((g) => ({ key: g.id, title: gameTitle(g), steamAppId: g.fiche?.steamAppId, igdbId: g.fiche?.igdbId }))
      )
    } catch (error) {
      if (error instanceof IgdbKeysRefused) {
        this.refusedKeys = this.igdbKeys
        debugLog.event('warn', 'Cartes', 'Clés IGDB refusées : Séries de cartes créées sans IGDB', error)
        return null
      }
      for (const g of games) this.failedAt.set(g.id, Date.now())
      debugLog.event('warn', 'Cartes', 'Séries de cartes non créées (IGDB)', error)
      return 'error'
    }
  }

  private async build(games: Game[]): Promise<void> {
    this.progress = { done: 0, total: games.length }
    const art = await this.igdbArt(games)
    // IGDB injoignable : réessayé plus tard plutôt que figé sans ses personnages.
    if (art === 'error') return
    // Jeu par jeu (le wiki demande plusieurs requêtes) : l'album se remplit au fur et à mesure.
    for (const g of games) {
      if (this.needsBuild(g)) await this.buildGame(g, art?.get(g.id), undefined, art === null)
      this.progress = { done: this.progress.done + 1, total: games.length }
    }
  }

  /**
   * Crée ou complète la Série d'un jeu. Le wiki est celui choisi à la main, sinon celui de la Série existante
   * (ses cartes ne changent pas de langue), sinon celui retrouvé d'après le titre. `keep` : voir mergeSeries.
   */
  private async buildGame(g: Game, art: CardArt | undefined, keep?: (card: CardDef) => boolean, noIgdb = false): Promise<void> {
    const c = this.data
    const old = c.series[g.id]
    const override = c.wikiOverrides?.[g.id]
    let wiki: Awaited<ReturnType<typeof wikiFamilies>> | undefined
    try {
      wiki = await wikiFamilies(gameTitle(g), { wiki: override !== undefined ? override : keep ? undefined : old?.wiki })
    } catch (error) {
      debugLog.event('warn', 'Cartes', `Wiki de ${gameTitle(g)} injoignable`, error)
    }
    const now = Date.now()
    const fresh = assembleSeries(g, art, wiki, now)
    if (!fresh) {
      this.failedAt.set(g.id, now)
      return
    }
    // Wiki injoignable : Série gardée à l'ancienne version, complétée à une prochaine tentative.
    if (wiki === undefined) {
      fresh.v = old?.v
      this.failedAt.set(g.id, now)
    }
    const series = old ? mergeSeries(old, fresh, keep) : fresh
    if (noIgdb) series.noIgdb = true
    else delete series.noIgdb
    c.series[g.id] = series
    this.library.changed()
  }

  /** Aperçu d'un wiki avant de le choisir pour un jeu. */
  previewWiki(input: string): Promise<WikiPreview> {
    return previewWiki(input)
  }

  /**
   * Wiki d'un jeu choisi à la main (`null` : aucun wiki, `undefined` : retour à la recherche automatique). La
   * Série est refaite : les cartes déjà possédées restent, les autres viennent du nouveau wiki.
   */
  setWiki(gameId: string, input: string | null | undefined): Promise<void> {
    return this.serial(async () => {
      const g = this.library.game(gameId)
      const wiki = typeof input === 'string' ? normalizeWiki(input) : input
      if (typeof input === 'string' && !wiki) throw new Error('Adresse de wiki Fandom invalide (ex. hades, zelda/fr ou https://hades.fandom.com)')
      const c = this.data
      const overrides = (c.wikiOverrides ??= {})
      if (wiki === undefined) delete overrides[gameId]
      else overrides[gameId] = wiki
      while (this.building) await this.building
      const art = await this.igdbArt([g])
      if (art === 'error') throw new Error('IGDB injoignable : réessaie dans un instant')
      this.failedAt.delete(gameId)
      await this.buildGame(g, art?.get(g.id), (card) => !!c.owned[card.id], art === null)
      void this.pruneImages()
    })
  }

  /** Supprime les images de cartes que plus aucune carte n'utilise (Série refaite, collection remise à zéro). */
  async pruneImages(): Promise<number> {
    const used = new Set(Object.values(this.data.series).flatMap((s) => s.cards.map((c) => c.image).filter(Boolean)))
    return pruneCardImages((url) => used.has(url)).catch(() => 0)
  }

  /** Séries des jeux encore dans la Bibliothèque : la réserve des Boosters généraux. */
  private libraryPool(): CardSeries[] {
    const c = this.data
    return this.library.games.map((g) => c.series[g.id]).filter((s): s is CardSeries => !!s?.cards.length)
  }

  private albumSeries(s: CardSeries): AlbumSeries {
    const g = this.library.games.find((x) => x.id === s.gameId)
    return { ...s, archived: !g, progressSec: g ? progressSec(this.data, g) : 0 }
  }

  /** Image locale des cartes obtenues qui n'en ont pas encore (l'adresse d'origine reste en secours). */
  private async cacheImages(cards: CardDef[]): Promise<void> {
    await Promise.all(
      [...new Set(cards)].filter((c) => !c.image && c.remote).map(async (c) => {
        c.image = (await cacheCardImage(c.id, c.remote!, c.kind).catch(() => undefined)) ?? c.image
      })
    )
  }

  private normalizing = false

  /**
   * Remet au format commun les images de cartes enregistrées avant lui, une à une avec une pause (le calcul
   * occupe le processus principal). L'ancienne copie est supprimée une fois la nouvelle écrite.
   */
  async normalizeCached(): Promise<number> {
    if (this.normalizing) return 0
    this.normalizing = true
    let done = 0
    try {
      for (const s of Object.values(this.data.series))
        for (const card of s.cards) {
          if (!card.image || card.image.includes(`/${CARD_ART_PREFIX}`)) continue
          const old = card.image
          const fresh = (await cacheCardImage(card.id, old, card.kind).catch(() => undefined)) ?? (card.remote ? await cacheCardImage(card.id, card.remote, card.kind).catch(() => undefined) : undefined)
          if (!fresh?.includes(`/${CARD_ART_PREFIX}`)) continue
          card.image = fresh
          await removeCardImage(old)
          if (++done % 20 === 0) this.library.changed()
          await new Promise((r) => setTimeout(r, 40))
        }
      if (done) this.library.changed()
    } finally {
      this.normalizing = false
    }
    return done
  }

  private emptyPoolMessage(): string {
    if (!this.library.games.some((g) => g.fiche)) return "Aucune carte pour l'instant : les jeux de la Bibliothèque n'ont pas encore de Fiche"
    if (this.failedAt.size) return "Aucune carte pour l'instant : IGDB est injoignable, les Séries seront créées dans quelques minutes"
    return "Aucune carte pour l'instant : aucune image trouvée pour les jeux de la Bibliothèque"
  }

  album(): CardsAlbum {
    // Séries manquantes créées en arrière-plan : l'album se complète à la relecture suivante.
    void this.ensureSeries().catch(() => undefined)
    const c = this.data
    const all = Object.values(c.series)
    const series = all
      .map((s): SeriesSummary => {
        const { archived, progressSec } = this.albumSeries(s)
        const cover = s.cards.find((x) => x.kind === 'cover') ?? s.cards[s.cards.length - 1]
        const image = cover?.image ?? cover?.remote
        // Jaquette animée (WebP, APNG de plusieurs Mo) : l'album montre son aperçu fixe, comme la bibliothèque.
        // Animée, chacune de ses images se redécodait en continu et faisait saccader le défilement de l'album.
        const f = this.library.games.find((g) => g.id === s.gameId)?.fiche
        const still = f?.animated?.cover && image === f.cover ? f.posters?.cover : undefined
        return { gameId: s.gameId, title: s.title, archived, progressSec, reduced: s.reduced, wiki: s.wiki, total: s.cards.length, owned: ownedCount(s, c.owned), complete: seriesComplete(s, c.owned), cover: still ?? image }
      })
      .sort((a, b) => Number(a.archived) - Number(b.archived) || a.title.localeCompare(b.title, 'fr'))
    const stats = {
      owned: series.reduce((t, s) => t + s.owned, 0),
      total: series.reduce((t, s) => t + s.total, 0),
      holos: all.reduce((t, s) => t + s.cards.filter((x) => c.owned[x.id]?.h).length, 0),
      complete: series.filter((s) => s.complete).length,
      duplicatesDust: duplicatesDust(all, c.owned)
    }
    return { series, stats, packs: c.packs, dust: c.dust, opened: c.opened, daily: cardsSummary(c, Date.now()).daily, building: !!this.building, ...(this.progress ? { buildProgress: this.progress } : {}) }
  }

  async game(gameId: string): Promise<GameCards> {
    const g = this.library.games.find((x) => x.id === gameId)
    // Pas d'attente derrière une création de toute la Bibliothèque : la Série se relira plus tard.
    if (g && !this.building) await this.ensureSeries([g]).catch(() => undefined)
    const c = this.data
    const s = c.series[gameId]
    if (!s && !g) throw new Error('Jeu inconnu')
    const owned = Object.fromEntries((s?.cards ?? []).filter((card) => c.owned[card.id]).map((card) => [card.id, c.owned[card.id]]))
    return { series: s && this.albumSeries(s), owned, packs: c.packs.filter((p) => p.gameId === gameId).length, dust: c.dust, building: !!this.building, ...(c.wikiOverrides && gameId in c.wikiOverrides ? { wikiOverride: c.wikiOverrides[gameId] } : {}) }
  }

  open(packId?: string): Promise<{ pack: Pack; cards: DrawnCard[] }> {
    return this.serial(async () => {
      const c = this.data
      const pack = packId ? c.packs.find((p) => p.id === packId) : c.packs[0]
      if (!pack) throw new Error('Booster introuvable')
      const game = pack.gameId ? this.library.games.find((g) => g.id === pack.gameId) : undefined
      if (game) await this.ensureSeries([game])
      // Booster d'un jeu dont la Série est complète ou impossible à créer : Booster général.
      const own = pack.gameId ? c.series[pack.gameId] : undefined
      let pool = own?.cards.length && !seriesComplete(own, c.owned) ? [own] : this.libraryPool()
      if (!pool.length) {
        await this.ensureSeries()
        pool = this.libraryPool()
      }
      if (!pool.length) throw new Error(this.emptyPoolMessage())
      takePack(c, pack.id)
      const ownedBefore = new Set(Object.keys(c.owned))
      // Pitié : après PITY_AFTER Boosters sans carte nouvelle, le suivant en garantit une. Un Booster de jeu
      // favorise ses cartes manquantes.
      const cards = openPack(c, pool, Math.random, Date.now(), { guaranteeNew: (c.dry ?? 0) >= PITY_AFTER, favorMissing: pool.length === 1 })
      c.dry = cards.some((d) => !ownedBefore.has(d.card.id)) ? 0 : (c.dry ?? 0) + 1
      await this.cacheImages(cards.map((d) => d.card))
      this.library.changed()
      return { pack, cards: cards.map((d) => ({ ...d, card: { ...d.card } })) }
    })
  }

  /**
   * Booster de test : aucun Booster en attente consommé. Sans `keep`, le tirage se fait sur une copie de la
   * collection (rien n'est gardé, mais NOUVEAU reste juste).
   */
  testOpen(o: TestPackOptions = {}): Promise<{ pack: Pack; cards: DrawnCard[] }> {
    return this.serial(async () => {
      const c = this.data
      const game = o.gameId ? this.library.games.find((g) => g.id === o.gameId) : undefined
      if (game) await this.ensureSeries([game])
      let pool = o.gameId && c.series[o.gameId]?.cards.length ? [c.series[o.gameId]] : this.libraryPool()
      if (!pool.length) {
        await this.ensureSeries()
        pool = this.libraryPool()
      }
      if (!pool.length) throw new Error(this.emptyPoolMessage())
      const now = Date.now()
      const target = o.keep ? c : { ...c, owned: structuredClone(c.owned) }
      const cards = openPack(target, pool, Math.random, now, { rarity: o.rarity, holo: o.holo })
      if (o.keep) {
        await this.cacheImages(cards.map((d) => d.card))
        this.library.changed()
      }
      const pack: Pack = { id: `test-${now.toString(36)}`, reason: 'debug', at: now, ...(o.gameId ? { gameId: o.gameId } : {}) }
      return { pack, cards: cards.map((d) => ({ ...d, card: { ...d.card } })) }
    })
  }

  claimDaily(): boolean {
    const ok = claimDaily(this.data, Date.now())
    if (ok) this.library.changed()
    return ok
  }

  recycle(): Promise<number> {
    return this.serial(async () => {
      const dust = recycleDuplicates(this.data, Object.values(this.data.series))
      if (dust) this.library.changed()
      return dust
    })
  }

  craft(cardId: string): Promise<void> {
    return this.serial(async () => {
      const card = Object.values(this.data.series)
        .flatMap((s) => s.cards)
        .find((x) => x.id === cardId)
      if (!card) throw new Error('Carte inconnue')
      craftCard(this.data, card, Date.now())
      await this.cacheImages([card])
      this.library.changed()
    })
  }

  debug(action: CardsDebugAction, arg?: string | number): Promise<void> {
    return this.serial(async () => {
      if (action === 'give') {
        giveDebugPacks(this.data, Number(arg) || 10, Date.now())
        this.library.changed()
      } else if (action === 'add') {
        const gameId = arg ? String(arg) : undefined
        if (gameId && !this.data.series[gameId]) throw new Error('Série introuvable')
        giveDebugPacks(this.data, 1, Date.now(), gameId)
        this.library.changed()
      } else if (action === 'reset') {
        this.failedAt.clear()
        this.library.resetCards()
        await removeCardImages().catch(() => undefined)
      } else if (action === 'regen') {
        const g = this.library.game(String(arg))
        delete this.data.series[g.id]
        this.failedAt.delete(g.id)
        await this.ensureSeries([g])
        this.library.changed()
        void this.pruneImages()
      } else throw new Error('Action inconnue')
    })
  }
}
