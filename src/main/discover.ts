// Onglet Découvrir : une liste de titres rapprochée des pages Steam officielles (prix, promos, gratuits).
import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DiscoverDetails, DiscoverItem, DiscoverState, Settings } from '@shared/types'
import titles from './decouvrir-titres.json'
import { sameGame, similarity, steamRequirements, titleVariants } from './naming'
import { sanitizeHtml } from './sanitize'
import { debugFetch } from './debugLog'
import { htmlToText, igdbLookup, sgdbArt, steamArt, steamTrailersFrom, type SteamArt, type SteamMovie } from './sources'

const UA = { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }
const STORE = 'https://store.steampowered.com/api'
/** Steam limite à environ 200 requêtes par 5 minutes : on reste en dessous. */
const SPACING_MS = 1600

const cacheFile = () => join(app.getPath('userData'), 'decouvrir.json')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Price {
  final: number
  initial: number
  /** Fourni par appdetails, mais pas par la recherche : on le recalcule alors. */
  discount_percent?: number
}

async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await debugFetch(url, { headers: UA, signal: AbortSignal.timeout(15000) }, 'Découvrir / Steam')
    if (res.status === 429 && attempt < 3) {
      await sleep(60_000) // trop de requêtes : Steam demande d'attendre
      continue
    }
    if (!res.ok) throw new Error(`Steam : ${res.status}`)
    return (await res.json()) as T
  }
}

const discountOf = (final: number, initial: number) => (initial > final ? Math.round((1 - final / initial) * 100) : 0)

const toPrice = (p?: Price) =>
  p ? { final: p.final, initial: p.initial, discount: p.discount_percent ?? discountOf(p.final, p.initial) } : undefined

/** Version de la recherche des noms : la relever relance la recherche des jeux restés introuvables. */
const MATCHING = 2

export class Discover {
  private items: DiscoverItem[]
  private busy = false
  private pricesAt?: number
  private details = new Map<number, DiscoverDetails>()
  private others = new Map<string, DiscoverDetails>()
  private listeners = new Set<(s: DiscoverState) => void>()

  constructor(private settings: () => Settings) {
    const cached = new Map<string, DiscoverItem>()
    if (existsSync(cacheFile())) {
      try {
        const c = JSON.parse(readFileSync(cacheFile(), 'utf8')) as { items: DiscoverItem[]; pricesAt?: number; matching?: number }
        for (const it of c.items) {
          if (it.price && it.price.discount == null) it.price.discount = discountOf(it.price.final, it.price.initial)
          // Recherche des noms améliorée depuis : les jeux restés introuvables sont cherchés à nouveau.
          if ((c.matching ?? 1) < MATCHING && it.notFound) {
            it.notFound = undefined
            it.otherChecked = undefined
          }
          cached.set(it.title, it)
        }
        this.pricesAt = c.pricesAt
      } catch {
        // cache illisible : on repart de zéro
      }
    }
    this.items = (titles as string[]).map((title) => cached.get(title) ?? { title })
  }

  onChange(fn: (s: DiscoverState) => void): void {
    this.listeners.add(fn)
  }

  state(): DiscoverState {
    return {
      items: this.items,
      resolved: this.items.filter(isResolved).length,
      detailed: this.items.filter((i) => i.detailsChecked).length,
      withSteam: this.items.filter((i) => i.appId).length,
      total: this.items.length,
      busy: this.busy,
      pricesAt: this.pricesAt
    }
  }

  private emit(): void {
    const s = this.state()
    for (const fn of this.listeners) fn(s)
  }

  private async save(): Promise<void> {
    // Fichier temporaire puis renommage : une coupure pendant l'écriture ne laisse pas un cache tronqué.
    const tmp = cacheFile() + '.tmp'
    await writeFile(tmp, JSON.stringify({ items: this.items, pricesAt: this.pricesAt, matching: MATCHING }), 'utf8')
    await rename(tmp, cacheFile())
  }

  /** Rapproche progressivement chaque titre de sa page Steam (une seule fois, résultat mis en cache). */
  async resolveAll(): Promise<void> {
    if (this.busy) return
    this.busy = true
    this.emit()
    try {
      let sinceSave = 0
      for (const item of this.items) {
        if (!this.needsWork(item)) continue
        try {
          await this.resolve(item)
        } catch (err) {
          console.warn('Découvrir : échec pour', item.title, err)
          continue
        }
        this.emit()
        if (++sinceSave >= 10) {
          sinceSave = 0
          await this.save()
        }
        await sleep(SPACING_MS)
      }
      await this.fillArt()
      if (!this.pricesAt) this.pricesAt = Date.now()
      await this.save()
    } finally {
      this.busy = false
      this.emit()
    }
    void this.fillDetails()
  }

  /**
   * Visuels Steam à leur adresse réelle (les jeux récents n'ont plus rien à l'ancienne adresse),
   * puis SteamGridDB pour les jeux qui n'ont toujours pas de jaquette.
   */
  private async fillArt(): Promise<void> {
    const todo = this.items.filter((i) => i.appId && !i.artChecked)
    if (!todo.length) return
    for (let i = 0; i < todo.length; i += 50) {
      const chunk = todo.slice(i, i + 50)
      const art = await steamArt(chunk.map((x) => x.appId!))
      for (const item of chunk) {
        const a = art.get(item.appId!)
        item.cover = a?.cover
        item.header = a?.header ?? a?.capsule
      }
      this.emit()
      await sleep(SPACING_MS)
    }
    const s = this.settings()
    for (const item of todo) {
      if (!item.cover && s.steamGridDbKey) item.cover = (await sgdbArt(s, item.name ?? item.title, item.appId)).cover
      item.artChecked = true
    }
    this.emit()
  }

  /**
   * Genres et config requise de chaque jeu Steam (une requête par jeu, au rythme autorisé, une seule
   * fois) : ils servent aux rangées « Dans tes genres » et « Compatibles avec ton PC ».
   */
  private detailing = false
  private async fillDetails(): Promise<void> {
    if (this.detailing) return
    this.detailing = true
    try {
      await this.fillDetailsNow()
    } finally {
      this.detailing = false
    }
  }

  private async fillDetailsNow(): Promise<void> {
    const todo = this.items.filter((i) => i.appId && !i.detailsChecked)
    let sinceSave = 0
    for (const item of todo) {
      try {
        const r = await getJson<Record<string, { success: boolean; data?: { genres?: { description: string }[]; pc_requirements?: unknown } }>>(
          `${STORE}/appdetails?appids=${item.appId}&filters=basic,genres&l=french&cc=FR`
        )
        const d = r[String(item.appId)]?.data
        item.genres = d?.genres?.map((g) => g.description) ?? []
        item.requirements = steamRequirements(d?.pc_requirements)
        item.detailsChecked = true
      } catch (err) {
        console.warn('Découvrir : détails indisponibles pour', item.title, err)
      }
      this.emit()
      if (++sinceSave >= 20) {
        sinceSave = 0
        await this.save()
      }
      await sleep(SPACING_MS)
    }
    if (todo.length) await this.save()
  }

  private hasOtherSources(): boolean {
    const s = this.settings()
    return !!(s.igdbClientId && s.igdbClientSecret) || !!s.steamGridDbKey
  }

  /** À chercher sur Steam, ou absent de Steam mais pas encore cherché ailleurs. */
  private needsWork(item: DiscoverItem): boolean {
    return !isResolved(item) || (!!item.notFound && !item.otherChecked && this.hasOtherSources())
  }

  private async resolve(item: DiscoverItem): Promise<void> {
    if (!isResolved(item)) await this.searchSteam(item)
    if (item.notFound && !item.otherChecked && this.hasOtherSources()) await this.lookupOther(item)
  }

  /**
   * Jeu introuvable par la recherche Steam : IGDB l'identifie souvent quand même. S'il connaît
   * son numéro Steam (jeu retiré de la vente, ou nom écrit autrement), on retrouve la page Steam ;
   * sinon on garde au moins le vrai nom et une jaquette.
   */
  private async lookupOther(item: DiscoverItem): Promise<void> {
    const s = this.settings()
    const info = await igdbLookup(s, item.title).catch(() => null)
    if (info?.steamAppId) {
      const d = await this.fetchDetails(info.steamAppId).catch(() => null)
      if (d) {
        item.notFound = false
        item.appId = info.steamAppId
        item.name = d.name
        item.price = d.price
        item.free = d.free
        item.comingSoon = d.comingSoon
        item.delisted = d.delisted
        item.otherChecked = true
        return
      }
    }
    item.name = info?.name ?? item.name
    item.igdbId = info?.igdbId
    item.cover = (await sgdbArt(s, info?.name ?? item.title)).cover ?? info?.cover
    item.otherChecked = true
  }

  private async searchSteam(item: DiscoverItem): Promise<void> {
    // Le nom du catalogue porte souvent une mention d'édition (« ALL DLC », « Remake »…) : plusieurs essais.
    let best: { i: { type: string; id: number; name: string; price?: Price } } | undefined
    for (const [n, { term, strict }] of titleVariants(item.title).entries()) {
      if (n) await sleep(SPACING_MS)
      const r = await getJson<{ items?: { type: string; id: number; name: string; price?: Price }[] }>(
        `${STORE}/storesearch/?term=${encodeURIComponent(term)}&l=french&cc=FR`
      )
      const apps = (r.items ?? []).filter((i) => i.type === 'app')
      const ranked = apps.map((i) => ({ i, score: similarity(term, i.name) })).sort((a, b) => b.score - a.score)
      best = ranked.find(({ i }) => sameGame(term, i.name, false, strict)) ?? (apps[0] && sameGame(term, apps[0].name, true, strict) ? { i: apps[0] } : undefined)
      if (best) break
    }
    if (!best) {
      item.notFound = true
      return
    }
    item.appId = best.i.id
    item.name = best.i.name
    item.price = toPrice(best.i.price)
    if (!item.price) {
      // Sans prix : gratuit, ou pas encore sorti. Seule la page détaillée le dit.
      await sleep(SPACING_MS)
      const d = await this.fetchDetails(best.i.id)
      item.free = d?.free ?? false
      item.comingSoon = d?.comingSoon ?? false
      item.price = d?.price
    }
  }

  /** Met à jour prix et promos de tous les jeux trouvés, par lots. */
  async refreshPrices(): Promise<void> {
    if (this.busy) return
    this.busy = true
    this.emit()
    try {
      const found = this.items.filter((i) => i.appId)
      for (let i = 0; i < found.length; i += 50) {
        const chunk = found.slice(i, i + 50)
        const ids = chunk.map((x) => x.appId).join(',')
        const r = await getJson<Record<string, { success: boolean; data?: { price_overview?: Price } | [] }>>(
          `${STORE}/appdetails?appids=${ids}&filters=price_overview&cc=FR`
        )
        for (const item of chunk) {
          const e = r[String(item.appId)]
          if (!e?.success) continue
          const p = Array.isArray(e.data) ? undefined : e.data?.price_overview
          if (p) item.price = toPrice(p)
          else if (item.price) item.price = undefined // n'est plus vendu, ou devenu gratuit
        }
        this.emit()
        await sleep(SPACING_MS)
      }
      this.pricesAt = Date.now()
      await this.save()
    } finally {
      this.busy = false
      this.emit()
    }
  }

  async fetchDetails(appId: number): Promise<DiscoverDetails | null> {
    const cached = this.details.get(appId)
    if (cached) return cached
    const r = await getJson<Record<string, { success: boolean; data?: SteamApp }>>(`${STORE}/appdetails?appids=${appId}&l=french&cc=FR`)
    const d = r[String(appId)]?.data
    if (!d) return null
    const cdn = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`
    const art = (await steamArt([appId]).catch(() => new Map<number, SteamArt>())).get(appId)
    const free = !!d.is_free
    const comingSoon = !!d.release_date?.coming_soon
    const details: DiscoverDetails = {
      appId,
      onSteam: true,
      source: 'steam',
      // Ni prix, ni gratuit, ni à venir : la page existe encore mais le jeu n'est plus vendu.
      delisted: !d.price_overview && !free && !comingSoon,
      name: d.name,
      summary: htmlToText(d.short_description) ?? '',
      description: htmlToText(d.about_the_game),
      descriptionHtml: sanitizeHtml(d.about_the_game),
      genres: d.genres?.map((g) => g.description) ?? [],
      categories: d.categories?.map((c) => c.description) ?? [],
      developers: d.developers ?? [],
      publishers: d.publishers ?? [],
      releaseDate: d.release_date?.date,
      header: d.header_image,
      cover: art?.cover ?? `${cdn}/library_600x900.jpg`,
      hero: art?.hero ?? `${cdn}/library_hero.jpg`,
      logo: `${cdn}/logo.png`,
      screenshots: (d.screenshots ?? []).slice(0, 12).map((s) => s.path_full),
      trailers: steamTrailersFrom(d.movies),
      requirements: steamRequirements(d.pc_requirements),
      metacritic: d.metacritic ? { score: d.metacritic.score, url: d.metacritic.url } : undefined,
      reviews: d.recommendations?.total,
      // « Français<strong>*</strong>, Anglais… » : on retire les astérisques et la légende.
      languages: htmlToText(d.supported_languages?.replace(/<strong>\*<\/strong>/g, '').replace(/<br>.*$/s, '')),
      website: d.website ?? undefined,
      requiredAge: Number(d.required_age) || undefined,
      free,
      comingSoon,
      price: toPrice(d.price_overview)
    }
    this.details.set(appId, details)
    return details
  }

  /** Page d'un jeu absent de Steam, assemblée depuis IGDB (textes, médias) et SteamGridDB (visuels). */
  async fetchOther(title: string): Promise<DiscoverDetails> {
    const cached = this.others.get(title)
    if (cached) return cached
    const s = this.settings()
    const info = await igdbLookup(s, title).catch(() => null)
    // IGDB connaît sa page Steam : fiche Steam complète (médias, config requise) plutôt que le minimum d'IGDB.
    if (info?.steamAppId) {
      const steam = await this.fetchDetails(info.steamAppId).catch(() => null)
      if (steam) {
        this.others.set(title, steam)
        return steam
      }
    }
    const art = await sgdbArt(s, info?.name ?? title)
    const details: DiscoverDetails = {
      onSteam: false,
      source: info ? 'igdb' : 'none',
      igdbSlug: info?.slug,
      rating: info?.rating,
      platforms: info?.platforms ?? [],
      name: info?.name ?? title,
      summary: info?.summary ?? '',
      description: [info?.summary, info?.storyline].filter(Boolean).join('\n\n') || undefined,
      genres: info?.genres ?? [],
      categories: [],
      developers: info?.developers ?? [],
      publishers: info?.publishers ?? [],
      releaseDate: info?.releaseDate,
      cover: art.cover ?? info?.cover,
      hero: art.hero ?? info?.hero,
      logo: art.logo,
      screenshots: info?.screenshots ?? [],
      trailers: info?.videos ?? [],
      website: info?.website,
      free: false,
      comingSoon: false
    }
    this.others.set(title, details)
    return details
  }
}

interface SteamApp {
  name: string
  is_free?: boolean
  short_description?: string
  about_the_game?: string
  genres?: { description: string }[]
  categories?: { description: string }[]
  developers?: string[]
  publishers?: string[]
  pc_requirements?: unknown
  metacritic?: { score: number; url?: string }
  recommendations?: { total: number }
  supported_languages?: string
  website?: string | null
  required_age?: number | string
  release_date?: { coming_soon?: boolean; date?: string }
  header_image?: string
  screenshots?: { path_full: string }[]
  movies?: SteamMovie[]
  price_overview?: Price
}

const isResolved = (i: DiscoverItem) => !!i.appId || !!i.notFound
