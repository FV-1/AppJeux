// Jeux gratuits : offres du moment relevées chez Epic (API publique de la boutique), Steam (recherche des jeux à
// -100 %) et GamerPower (GOG, Itch.io, IndieGala…). Aucune clé ni compte : récupérer un jeu se fait sur le site.
import { existsSync, readFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { FREE_SOURCES, isClaimable, isEnded, titleKey, type FreeGame, type FreeGamesState, type FreeSource } from '@shared/freeGames'
import { debugFetch, debugLog } from './debugLog'

const UA = { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }
const MINUTE = 60_000
const EVERY = 15 * MINUTE
/** Vérification demandée par l'ouverture de la page ou le retour sur AppJeux : pas plus souvent. */
const RECENT = 5 * MINUTE

const EPIC_STORE = 'https://store.epicgames.com/fr'
const URLS: Record<FreeSource, string> = {
  epic: 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=fr&country=FR&allowCountries=FR',
  steam: 'https://store.steampowered.com/search/results/?query&start=0&count=50&maxprice=free&specials=1&category1=998&infinite=1&cc=fr&l=french',
  gamerpower: 'https://www.gamerpower.com/api/giveaways?platform=pc&type=game'
}

const offerId = (store: string, title: string) => `${store}:${titleKey(title)}`
const https = (url: unknown): string | undefined => (typeof url === 'string' && /^https:\/\//.test(url) ? url : undefined)

interface EpicOffer { startDate: string; endDate: string; discountSetting?: { discountPercentage?: number } }
interface EpicGroup { promotionalOffers?: EpicOffer[] }
interface EpicElement {
  title: string
  description?: string
  productSlug?: string | null
  keyImages?: { type: string; url: string }[]
  catalogNs?: { mappings?: { pageSlug?: string }[] | null }
  offerMappings?: { pageSlug?: string }[] | null
  price?: { totalPrice?: { originalPrice?: number; fmtPrice?: { originalPrice?: string } } }
  promotions?: { promotionalOffers?: EpicGroup[]; upcomingPromotionalOffers?: EpicGroup[] } | null
}

export function parseEpic(json: unknown, now: number): FreeGame[] {
  const elements = (json as { data?: { Catalog?: { searchStore?: { elements?: EpicElement[] } } } })?.data?.Catalog?.searchStore?.elements
  if (!Array.isArray(elements)) throw new Error('Epic : réponse inattendue')
  const games: FreeGame[] = []
  for (const e of elements) {
    // Les simples remises passent par la même liste : seules celles à 0 % du prix sont des jeux offerts.
    const offer = [...(e.promotions?.promotionalOffers ?? []), ...(e.promotions?.upcomingPromotionalOffers ?? [])]
      .flatMap((g) => g.promotionalOffers ?? [])
      .filter((o) => o.discountSetting?.discountPercentage === 0 && Date.parse(o.endDate) > now)
      .sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate))[0]
    if (!offer) continue
    const mystery = /^mystery game/i.test(e.title)
    // « [] » : valeur vide renvoyée telle quelle par Epic.
    const slug = [e.offerMappings?.[0]?.pageSlug, e.catalogNs?.mappings?.[0]?.pageSlug, e.productSlug?.replace(/\/home$/, '')].find((s) => s && s !== '[]')
    const image = (type: string) => https(e.keyImages?.find((k) => k.type === type)?.url)
    const price = e.price?.totalPrice
    games.push({
      id: offerId('Epic Games', e.title),
      title: mystery ? 'Jeu mystère' : e.title,
      store: 'Epic Games',
      source: 'epic',
      url: slug && !mystery ? `${EPIC_STORE}/p/${slug}` : `${EPIC_STORE}/free-games`,
      image: image('OfferImageWide') ?? image('DieselStoreFrontWide') ?? image('Thumbnail') ?? https(e.keyImages?.[0]?.url),
      // Epic recopie le titre quand le jeu n'a pas de présentation.
      description: e.description && e.description !== e.title ? e.description : undefined,
      worth: price?.originalPrice ? price.fmtPrice?.originalPrice : undefined,
      start: Date.parse(offer.startDate),
      end: Date.parse(offer.endDate),
      ...(mystery && { mystery })
    })
  }
  return games
}

const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()

export function parseSteam(json: unknown): FreeGame[] {
  const html = (json as { results_html?: unknown })?.results_html
  if (typeof html !== 'string') throw new Error('Steam : réponse inattendue')
  const games: FreeGame[] = []
  for (const row of html.split(/<a\s/).slice(1)) {
    const appId = /data-ds-appid="(\d+)"/.exec(row)?.[1]
    const title = /class="title">([^<]+)</.exec(row)?.[1]
    // La recherche laisse passer des jeux seulement soldés : -100 % exigé.
    if (!appId || !title || !/data-discount="100"/.test(row)) continue
    const name = decode(title)
    games.push({
      id: offerId('Steam', name),
      title: name,
      store: 'Steam',
      source: 'steam',
      appId: Number(appId),
      url: `https://store.steampowered.com/app/${appId}`,
      image: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
      imageFallback: https(decode(/<img src="([^"]+)"/.exec(row)?.[1] ?? '')),
      worth: /discount_original_price">([^<]+)</.exec(row)?.[1].replace('€', ' €').replace(/\s+/g, ' ').trim()
    })
  }
  return games
}

interface GamerPowerItem { title: string; description?: string; worth?: string; image?: string; thumbnail?: string; open_giveaway_url?: string; gamerpower_url?: string; platforms?: string; end_date?: string; status?: string }

/** Noms de boutique tels qu'écrits par GamerPower, ramenés à un seul. */
const STORES: [RegExp, string][] = [
  [/epic/i, 'Epic Games'], [/steam/i, 'Steam'], [/gog/i, 'GOG'], [/itch/i, 'Itch.io'], [/indiegala/i, 'IndieGala'],
  [/ubisoft|uplay/i, 'Ubisoft'], [/origin|\bea\b/i, 'EA'], [/prime|amazon/i, 'Prime Gaming'], [/stove/i, 'Stove']
]

export function parseGamerPower(json: unknown): FreeGame[] {
  // Sans aucune offre, l'API renvoie un objet avec un message au lieu d'une liste.
  if (!Array.isArray(json)) {
    if (json && typeof json === 'object' && 'status_message' in json) return []
    throw new Error('GamerPower : réponse inattendue')
  }
  const games: FreeGame[] = []
  for (const x of json as GamerPowerItem[]) {
    const url = https(x.open_giveaway_url) ?? https(x.gamerpower_url)
    if (!x.title || !url || (x.status && x.status !== 'Active')) continue
    // « Memoria (GOG) Giveaway », « Dwarven Realms (Steam) Key Giveaway »
    const m = /^(.*?)\s*(?:\(([^()]*)\))?\s*((?:\w+ )?key )?giveaway\s*$/i.exec(x.title)
    const title = decode(m?.[1] || x.title)
    const named = m?.[2] ?? ''
    const store = STORES.find(([re]) => re.test(named))?.[1] ?? (named || STORES.find(([re]) => re.test(x.platforms ?? ''))?.[1] || 'Autre site')
    const price = /^\$([\d.,]+)$/.exec(x.worth ?? '')?.[1]
    const end = Date.parse((x.end_date ?? '').replace(' ', 'T') + 'Z')
    games.push({
      id: offerId(store, title),
      title,
      store,
      source: 'gamerpower',
      url,
      description: x.description ? decode(x.description) : undefined,
      image: https(x.image) ?? https(x.thumbnail),
      worth: price && Number(price) ? `${price.replace('.', ',')} $` : undefined,
      ...(Number.isFinite(end) && { end, endDayOnly: true }),
      ...(m?.[3] && { key: true })
    })
  }
  return games
}

const PARSERS: Record<FreeSource, (json: unknown, now: number) => FreeGame[]> = { epic: parseEpic, steam: parseSteam, gamerpower: parseGamerPower }

/** Réunit les sources : la boutique elle-même l'emporte sur GamerPower, qui ne fait que compléter ce qui lui manque. */
export function mergeOffers(lists: FreeGame[][]): FreeGame[] {
  const byId = new Map<string, FreeGame>()
  for (const g of lists.flat()) {
    const known = byId.get(g.id)
    if (!known) byId.set(g.id, { ...g })
    else {
      known.worth ??= g.worth
      known.image ??= g.image
      known.description ??= g.description
      if (known.end === undefined && g.end !== undefined) Object.assign(known, { end: g.end, endDayOnly: g.endDayOnly })
    }
  }
  return [...byId.values()]
}

interface Saved { sources: Partial<Record<FreeSource, FreeGame[]>>; seen: string[]; checkedAt?: number }

export class FreeGames {
  private saved: Saved = { sources: {}, seen: [] }
  private failed: FreeSource[] = []
  private running: Promise<FreeGamesState> | null = null
  private triedAt = 0
  private timer?: ReturnType<typeof setTimeout>
  private writing: Promise<void> = Promise.resolve()

  constructor(private file: string, private onChange: (s: FreeGamesState) => void) {
    if (!existsSync(file)) return
    try {
      const c = JSON.parse(readFileSync(file, 'utf8')) as Saved
      if (c.sources && Array.isArray(c.seen)) this.saved = c
    } catch {
      // fichier illisible : tout est relu en ligne
    }
  }

  state(): FreeGamesState {
    const now = Date.now()
    const items = mergeOffers(FREE_SOURCES.map((s) => this.saved.sources[s] ?? [])).filter((g) => !isEnded(g, now))
    const seen = new Set(this.saved.seen)
    return {
      items,
      fresh: items.filter((g) => isClaimable(g, now) && !seen.has(g.id)).map((g) => g.id),
      checkedAt: this.saved.checkedAt,
      busy: !!this.running,
      failed: this.failed
    }
  }

  /** Vérifie maintenant, puis toutes les 15 min et juste après chaque début ou fin d'offre connu. */
  start(): void {
    void this.refresh(true)
  }

  stop(): void {
    clearTimeout(this.timer)
  }

  refresh(force = false): Promise<FreeGamesState> {
    if (this.running) return this.running
    if (!force && Date.now() - this.triedAt < RECENT) return Promise.resolve(this.state())
    this.triedAt = Date.now()
    this.running = this.load().finally(() => {
      this.running = null
      this.schedule()
      this.onChange(this.state())
    }).then(() => this.state())
    this.onChange(this.state())
    return this.running
  }

  /** La page a montré les offres : elles ne comptent plus comme nouvelles. */
  markSeen(): void {
    const { fresh } = this.state()
    if (!fresh.length) return
    this.remember(fresh)
    void this.save()
    this.onChange(this.state())
  }

  private remember(ids: string[]): void {
    this.saved.seen = [...new Set([...this.saved.seen, ...ids])].slice(-1000)
  }

  private async load(): Promise<void> {
    const failed: FreeSource[] = []
    await Promise.all(
      FREE_SOURCES.map(async (source) => {
        try {
          const res = await debugFetch(URLS[source], { headers: UA, signal: AbortSignal.timeout(15_000) }, 'Jeux gratuits')
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const now = Date.now()
          const games = PARSERS[source](await res.json(), now)
          // Premier relevé d'une source : tout y serait « nouveau », on n'annonce que ce qui arrivera ensuite.
          if (!this.saved.sources[source]) this.remember(games.filter((g) => isClaimable(g, now)).map((g) => g.id))
          this.saved.sources[source] = games
        } catch (err) {
          failed.push(source)
          debugLog.event('warn', 'Jeux gratuits', `Source indisponible : ${source}`, String(err))
        }
      })
    )
    this.failed = FREE_SOURCES.filter((s) => failed.includes(s))
    if (failed.length < FREE_SOURCES.length) this.saved.checkedAt = Date.now()
    await this.save()
  }

  private schedule(): void {
    clearTimeout(this.timer)
    const now = Date.now()
    // 20 s de marge : la boutique met un instant à publier le jeu suivant.
    const changes = this.state().items.flatMap((g) => [g.start, g.endDayOnly ? undefined : g.end]).filter((t): t is number => !!t && t > now).map((t) => t - now + 20_000)
    this.timer = setTimeout(() => void this.refresh(true), Math.max(MINUTE, Math.min(EVERY, ...changes)))
  }

  /** Écritures l'une après l'autre, par fichier temporaire puis renommage. */
  private save(): Promise<void> {
    this.writing = this.writing.then(async () => {
      await writeFile(this.file + '.tmp', JSON.stringify(this.saved), 'utf8')
      await rename(this.file + '.tmp', this.file)
    }).catch((err) => debugLog.event('warn', 'Jeux gratuits', 'Enregistrement impossible', String(err)))
    return this.writing
  }
}
