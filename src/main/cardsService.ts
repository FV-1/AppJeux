// Cartes à collectionner : Séries créées à la demande, ouverture des Boosters, recyclage et fabrication.
import type { Game } from '@shared/types'
import { duplicatesDust, ownedCount, SERIES_VERSION, seriesComplete, type AlbumSeries, type CardDef, type CardsAlbum, type GameCards, type SeriesSummary, type TestPackOptions, type CardsDebugAction, type CardSeries, type DrawnCard, type Pack } from '@shared/cards'
import { cardsSummary, claimDaily, craftCard, giveDebugPacks, openPack, progressSec, recycleDuplicates, takePack } from './cards'
import { assembleSeries, gameTitle, mergeSeries } from './cardSeries'
import { debugLog } from './debugLog'
import { wikiFamilies } from './fandom'
import { CARD_ART_PREFIX, cacheCardImage, removeCardImage, removeCardImages } from './images'
import type { Library } from './library'
import { igdbCardArt, type CardArt } from './sources'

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
    const stale = (g: Game) => (this.data.series[g.id]?.v ?? 1) < SERIES_VERSION
    const missing = games.filter((g) => g.fiche && (!this.data.series[g.id] || stale(g)) && now - (this.failedAt.get(g.id) ?? 0) > RETRY_MS)
    if (!missing.length) return
    this.building = this.build(missing).finally(() => (this.building = null))
    await this.building
  }

  private async build(games: Game[]): Promise<void> {
    let art: Map<string, CardArt> | null
    try {
      art = await igdbCardArt(
        this.library.settings,
        games.map((g) => ({ key: g.id, title: gameTitle(g), steamAppId: g.fiche?.steamAppId, igdbId: g.fiche?.igdbId }))
      )
    } catch (error) {
      // IGDB injoignable : réessayé plus tard plutôt que figé en Série réduite.
      for (const g of games) this.failedAt.set(g.id, Date.now())
      debugLog.event('warn', 'Cartes', 'Séries de cartes non créées (IGDB)', error)
      return
    }
    const c = this.data
    // Jeu par jeu (le wiki demande plusieurs requêtes) : l'album se remplit au fur et à mesure.
    for (const g of games) {
      const old = c.series[g.id]
      if (old && (old.v ?? 1) >= SERIES_VERSION) continue
      let wiki: Awaited<ReturnType<typeof wikiFamilies>> | undefined
      try {
        wiki = await wikiFamilies(gameTitle(g))
      } catch (error) {
        debugLog.event('warn', 'Cartes', `Wiki de ${gameTitle(g)} injoignable`, error)
      }
      const now = Date.now()
      const fresh = assembleSeries(g, art?.get(g.id), wiki, now)
      if (!fresh) {
        this.failedAt.set(g.id, now)
        continue
      }
      // Wiki injoignable : Série gardée à l'ancienne version, complétée à une prochaine tentative.
      if (wiki === undefined) {
        fresh.v = old?.v
        this.failedAt.set(g.id, now)
      }
      c.series[g.id] = old ? mergeSeries(old, fresh) : fresh
      this.library.changed()
    }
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

  album(): CardsAlbum {
    // Séries manquantes créées en arrière-plan : l'album se complète à la relecture suivante.
    void this.ensureSeries().catch(() => undefined)
    const c = this.data
    const all = Object.values(c.series)
    const series = all
      .map((s): SeriesSummary => {
        const { archived, progressSec } = this.albumSeries(s)
        const cover = s.cards.find((x) => x.kind === 'cover') ?? s.cards[s.cards.length - 1]
        return { gameId: s.gameId, title: s.title, archived, progressSec, reduced: s.reduced, wiki: s.wiki, total: s.cards.length, owned: ownedCount(s, c.owned), complete: seriesComplete(s, c.owned), cover: cover?.image ?? cover?.remote }
      })
      .sort((a, b) => Number(a.archived) - Number(b.archived) || a.title.localeCompare(b.title, 'fr'))
    const stats = {
      owned: series.reduce((t, s) => t + s.owned, 0),
      total: series.reduce((t, s) => t + s.total, 0),
      holos: all.reduce((t, s) => t + s.cards.filter((x) => c.owned[x.id]?.h).length, 0),
      complete: series.filter((s) => s.complete).length,
      duplicatesDust: duplicatesDust(all, c.owned)
    }
    return { series, stats, packs: c.packs, dust: c.dust, opened: c.opened, daily: cardsSummary(c, Date.now()).daily, building: !!this.building }
  }

  async game(gameId: string): Promise<GameCards> {
    const g = this.library.games.find((x) => x.id === gameId)
    // Pas d'attente derrière une création de toute la Bibliothèque : la Série se relira plus tard.
    if (g && !this.building) await this.ensureSeries([g]).catch(() => undefined)
    const c = this.data
    const s = c.series[gameId]
    if (!s && !g) throw new Error('Jeu inconnu')
    const owned = Object.fromEntries((s?.cards ?? []).filter((card) => c.owned[card.id]).map((card) => [card.id, c.owned[card.id]]))
    return { series: s && this.albumSeries(s), owned, packs: c.packs.filter((p) => p.gameId === gameId).length, dust: c.dust, building: !!this.building }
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
      if (!pool.length) throw new Error("Aucune carte pour l'instant : les jeux de la Bibliothèque n'ont pas encore de Fiche")
      takePack(c, pack.id)
      const cards = openPack(c, pool, Math.random, Date.now())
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
      if (!pool.length) throw new Error("Aucune carte pour l'instant : les jeux de la Bibliothèque n'ont pas encore de Fiche")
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
      } else throw new Error('Action inconnue')
    })
  }
}
