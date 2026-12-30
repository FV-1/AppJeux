import { NxMetadata } from './nxMetadata'
// Onglet Découvrir : une liste de titres rapprochée des pages Steam officielles (fiches, genres et médias).
import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DiscoverDetails, DiscoverItem, DiscoverState, Settings } from '@shared/types'
import titles from '../../data/decouvrir-titres.json'
import { sameGame, similarity, steamRequirements, titleVariants } from './naming'
import { sanitizeHtml } from './sanitize'
import { catalogueInfo } from './catalogueInfos'
import { playModes } from '@shared/genres'
import { titleKey, type FreeGame } from '@shared/freeGames'
import { debugFetch } from './debugLog'
import { htmlToText, igdbLookup, isGeneratedSteamCover, sgdbArt, steamArt, steamTrailersFrom, type SteamArt, type SteamMovie } from './sources'
import { hasIgdb, hasSgdb } from '@shared/relay'
import { lookupMetascore } from './metacritic'

const UA = { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }
const STORE = 'https://store.steampowered.com/api'
/** Steam limite à environ 200 requêtes par 5 minutes : on reste en dessous. */
const SPACING_MS = 1600
/** Pages Metacritic lues en arrière-plan : une à la fois, sans presser le site. */
const METACRITIC_SPACING_MS = 1200

const cacheFile = () => join(app.getPath('userData'), 'decouvrir.json')
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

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

/** Version de la recherche des noms : la relever relance la recherche des jeux restés introuvables. */
const MATCHING = 2
/** Version de la recherche des visuels : la relever revérifie ceux de tous les jeux (2 : DLC remplacés par leur jeu). */
const ART = 2

export class Discover {
  private nx: NxMetadata
  private items: DiscoverItem[]
  private busy = false
  private details = new Map<number, DiscoverDetails>()
  private others = new Map<string, DiscoverDetails>()
  private offers = new Map<string, DiscoverDetails>()
  private listeners = new Set<(s: DiscoverState) => void>()

  constructor(private settings: () => Settings) {
    this.nx = new NxMetadata(settings, () => this.emit())
    const cached = new Map<string, DiscoverItem>()
    if (existsSync(cacheFile())) {
      try {
        const c = JSON.parse(readFileSync(cacheFile(), 'utf8')) as { items: (DiscoverItem & { price?: unknown })[]; matching?: number; art?: number }
        const hadPrices = 'pricesAt' in c || c.items.some(it => 'price' in it)
        for (const it of c.items) {
          delete it.price
          // Recherche des noms améliorée depuis : les jeux restés introuvables sont cherchés à nouveau.
          if ((c.matching ?? 1) < MATCHING && it.notFound) {
            it.notFound = undefined
            it.otherChecked = undefined
          }
          // Jaquette fabriquée par Steam (image horizontale sur un fond étiré) : visuels cherchés à nouveau.
          if (isGeneratedSteamCover(it.cover)) {
            it.cover = undefined
            it.artChecked = undefined
          }
          // Aucun visuel : la requête Steam avait échoué (réseau, limite de requêtes). Cherchés à nouveau.
          if (it.appId && it.artChecked && !it.cover && !it.header) it.artChecked = undefined
          if ((c.art ?? 1) < ART) it.artChecked = undefined
          cached.set(it.title, it)
        }
        if (hadPrices) {
          writeFileSync(cacheFile() + '.tmp', JSON.stringify({ items: c.items, matching: c.matching }), 'utf8')
          renameSync(cacheFile() + '.tmp', cacheFile())
        }
      } catch {
        // cache illisible : on repart de zéro
      }
    }
    this.items = (titles as string[]).map((title) => {
      const item = cached.get(title) ?? { title }
      const info = catalogueInfo(title)
      return { ...item, vr: info?.vr, vrOnly: info?.vrOnly, addedAt: info?.addedAt, version: info?.version }
    })
  }

  onChange(fn: (s: DiscoverState) => void): void {
    this.listeners.add(fn)
  }

  state(): DiscoverState {
    return {
      items: [...this.items, ...this.nx.items()],
      resolved: this.items.filter(isResolved).length,
      detailed: this.items.filter((i) => i.detailsChecked).length,
      withSteam: this.items.filter((i) => i.appId).length,
      total: this.items.length,
      busy: this.busy,
      scored: this.items.filter((i) => i.metascoreChecked).length,
      scorable: this.items.filter((i) => i.appId || i.notFound).length
    }
  }

  private emit(): void {
    const s = this.state()
    for (const fn of this.listeners) fn(s)
  }

  private async save(): Promise<void> {
    // Fichier temporaire puis renommage : une coupure pendant l'écriture ne laisse pas un cache tronqué.
    const tmp = cacheFile() + '.tmp'
    await writeFile(tmp, JSON.stringify({ items: this.items, matching: MATCHING, art: ART }), 'utf8')
    await rename(tmp, cacheFile())
  }

  /** Rapproche progressivement chaque titre de sa page Steam (une seule fois, résultat mis en cache). */
  async resolveAll(): Promise<void> {
    void this.nx.fill().catch(err => console.warn('IGDB Switch :', err))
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
      await this.save()
    } finally {
      this.busy = false
      this.emit()
    }
    void this.fillDetails().then(() => this.fillMetascores())
  }

  /**
   * Visuels Steam à leur adresse réelle (les jeux récents n'ont plus rien à l'ancienne adresse).
   * Sans vraie jaquette Steam : SteamGridDB, puis l'affiche verticale de la boutique Steam.
   */
  private async fillArt(): Promise<void> {
    const todo = this.items.filter((i) => i.appId && !i.artChecked)
    if (!todo.length) return
    const portraits = new Map<DiscoverItem, string>()
    /** Jeux dont Steam a donné les visuels : les autres (requête échouée) seront cherchés au prochain passage. */
    const answered: DiscoverItem[] = []
    /** Titres reconnus comme un DLC, un artbook ou une bande-son : repris avec leur jeu de base. */
    const switched = new Set<DiscoverItem>()
    // Les DLC passés à leur jeu de base sont repris à la fin de la file.
    for (const queue = [...todo]; queue.length; ) {
      const chunk = queue.splice(0, 50)
      const art = await steamArt(chunk.map((x) => x.appId!))
      for (const item of chunk) {
        const a = art.get(item.appId!)
        if (!a) continue
        if (a.parent && !switched.has(item)) {
          switched.add(item)
          this.useBaseGame(item, a.parent)
          queue.push(item)
          continue
        }
        if (switched.has(item) && a.name) item.name = a.name
        item.cover = a.cover
        item.header = a.header ?? a.capsule
        if (a.portrait) portraits.set(item, a.portrait)
        answered.push(item)
      }
      this.emit()
      await sleep(SPACING_MS)
    }
    const s = this.settings()
    for (const item of answered) {
      if (!item.cover && hasSgdb(s)) item.cover = (await sgdbArt(s, item.name ?? item.title, item.appId).catch(() => ({ cover: undefined }))).cover
      if (!item.cover) item.cover = portraits.get(item)
      item.artChecked = true
    }
    this.emit()
  }

  /** Remplace un contenu additionnel par son jeu de base : nom, détails et visuels sont repris de celui-ci. */
  private useBaseGame(item: DiscoverItem, appId: number): void {
    item.appId = appId
    item.name = undefined
    item.cover = undefined
    item.header = undefined
    item.genres = undefined
    item.modes = undefined
    item.requirements = undefined
    item.detailsChecked = undefined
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
    // Les façons de jouer (Solo, Multijoueur, Coop) sont venues après les genres : relues une fois pour les jeux déjà vus.
    const todo = this.items.filter((i) => i.appId && (!i.detailsChecked || !i.modes))
    let sinceSave = 0
    for (const item of todo) {
      try {
        const r = await getJson<Record<string, { success: boolean; data?: { genres?: { description: string }[]; categories?: { description: string }[]; pc_requirements?: unknown } }>>(
          `${STORE}/appdetails?appids=${item.appId}&filters=basic,genres,categories&l=french&cc=FR`
        )
        const d = r[String(item.appId)]?.data
        item.genres = d?.genres?.map((g) => g.description) ?? []
        item.modes = playModes(d?.categories?.map((c) => c.description))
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

  /**
   * Metascore de chaque jeu PC identifié, lu sur sa page Metacritic (une seule fois, en arrière-plan, une page par
   * seconde environ) : il sert au tri « Score Metacritic ». Un site injoignable laisse le jeu à reprendre plus tard.
   */
  private scoring = false
  private async fillMetascores(): Promise<void> {
    if (this.scoring) return
    this.scoring = true
    try {
      const todo = this.items.filter((i) => !i.metascoreChecked && (i.appId || i.notFound))
      let sinceSave = 0
      let failures = 0
      for (const item of todo) {
        const found = await lookupMetascore(item.name ?? item.title)
        if (found === undefined) {
          // Plusieurs échecs d'affilée : site en panne ou qui refuse, on s'arrête jusqu'à la prochaine visite.
          if (++failures >= 5) break
        } else {
          failures = 0
          if (found && item.metascore == null) item.metascore = found.score
          item.metascoreChecked = true
          this.emit()
          if (++sinceSave >= 20) {
            sinceSave = 0
            await this.save()
          }
        }
        await sleep(METACRITIC_SPACING_MS)
      }
      if (todo.length) await this.save()
    } finally {
      this.scoring = false
    }
  }

  private hasOtherSources(): boolean {
    const s = this.settings()
    return hasIgdb(s) || hasSgdb(s)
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
    let best: { i: { type: string; id: number; name: string } } | undefined
    for (const [n, { term, strict }] of titleVariants(item.title).entries()) {
      if (n) await sleep(SPACING_MS)
      const r = await getJson<{ items?: { type: string; id: number; name: string }[] }>(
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
    await sleep(SPACING_MS)
    const d = await this.fetchDetails(best.i.id)
    item.free = d?.free ?? false
    item.comingSoon = d?.comingSoon ?? false
  }

  async fetchDetails(appId: number): Promise<DiscoverDetails | null> {
    const cached = this.details.get(appId)
    if (cached) return cached
    const r = await getJson<Record<string, { success: boolean; data?: SteamApp }>>(`${STORE}/appdetails?appids=${appId}&l=french&cc=FR&filters=basic,genres,categories,developers,publishers,release_date,header_image,screenshots,movies,pc_requirements,metacritic,recommendations,supported_languages,website,required_age,is_free,about_the_game,short_description`)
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
      cover: art?.cover ?? art?.portrait ?? `${cdn}/library_600x900.jpg`,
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
      comingSoon
    }
    this.details.set(appId, details)
    // La note de la fiche Steam fait foi pour le tri : c'est celle affichée sur la fiche.
    const item = details.metacritic && this.items.find((i) => i.appId === appId)
    if (item && item.metascore !== details.metacritic!.score) {
      item.metascore = details.metacritic!.score
      item.metascoreChecked = true
      this.emit() // enregistré avec la prochaine sauvegarde du catalogue
    }
    return details
  }

  /**
   * Fiche d'un jeu offert. Beaucoup sont de petits jeux au nom courant : il faut un nom identique et un prix
   * proche, pour ne pas montrer la fiche d'un homonyme (« Memoria »). Sans correspondance, la fiche reprend le texte et l'image de l'offre.
   */
  async fetchOffer(offer: FreeGame): Promise<DiscoverDetails> {
    const cached = this.offers.get(offer.id)
    if (cached) return cached
    const same = (name: string) => titleKey(name) === titleKey(offer.title)
    let failed = false
    const attempt = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => ((failed = true), null))
    const steam = async (id?: number) => (id ? attempt(this.fetchDetails(id)) : null)

    let appId = offer.appId
    if (!appId) {
      const r = await attempt(getJson<{ items?: { type: string; id: number; name: string; price?: { initial: number } }[] }>(`${STORE}/storesearch/?term=${encodeURIComponent(offer.title)}&l=french&cc=FR`))
      // Le prix le plus proche d'abord ; un jeu sans prix (pas encore sorti) ne passe qu'en dernier.
      appId = r?.items
        ?.filter((i) => i.type === 'app' && same(i.name) && (!i.price || closePrice(offer.worth, i.price.initial)))
        .sort((a, b) => priceGap(offer.worth, a.price?.initial) - priceGap(offer.worth, b.price?.initial))[0]?.id
    }
    let details = await steam(appId)
    if (!details) {
      const s = this.settings()
      // 6 : PC (Windows) chez IGDB.
      const found = await attempt(igdbLookup(s, offer.title, [6]))
      let info = found && same(found.name) ? found : null
      if (info?.steamAppId) {
        const id = info.steamAppId
        const r = await attempt(getJson<Record<string, { data?: { price_overview?: { initial: number } } }>>(`${STORE}/appdetails?appids=${id}&filters=price_overview&cc=FR`))
        const initial = r?.[String(id)]?.data?.price_overview?.initial
        if (initial !== undefined && closePrice(offer.worth, initial)) details = await steam(id)
        else info = null
      }
      details ??= {
        onSteam: false,
        source: info ? 'igdb' : 'offer',
        igdbSlug: info?.slug,
        rating: info?.rating,
        platforms: info?.platforms ?? [],
        name: offer.title,
        summary: info?.summary ?? offer.description ?? '',
        description: [info?.summary, info?.storyline].filter(Boolean).join('\n\n') || offer.description,
        genres: info?.genres ?? [],
        categories: [],
        developers: info?.developers ?? [],
        publishers: info?.publishers ?? [],
        releaseDate: info?.releaseDate,
        cover: info?.cover,
        hero: info?.hero ?? offer.image,
        header: offer.image,
        screenshots: info?.screenshots ?? [],
        trailers: info?.videos ?? [],
        website: info?.website,
        free: false,
        comingSoon: false
      }
    }
    // Une source en panne : fiche partielle, cherchée à nouveau à la prochaine ouverture.
    if (!failed) this.offers.set(offer.id, details)
    return details
  }

  /** Page d'un jeu absent de Steam, assemblée depuis IGDB (textes, médias) et SteamGridDB (visuels). */
  async fetchOther(title: string): Promise<DiscoverDetails> {
    const nx = await this.nx.get(title)
    if (nx) return nx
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

/** Écart entre le prix habituel de l'offre (« 19,99 $ ») et un prix Steam en centimes ; euros et dollars se valent à peu près. */
function priceGap(worth: string | undefined, cents: number | undefined): number {
  const offer = Number(/\d+(?:[.,]\d+)?/.exec(worth ?? '')?.[0].replace(',', '.'))
  if (cents === undefined) return Infinity
  return Number.isFinite(offer) ? Math.abs(offer - cents / 100) : 0
}

/** Même jeu vendu ailleurs : à 3 € près, ou à moins de 60 % d'écart. */
function closePrice(worth: string | undefined, cents: number): boolean {
  const gap = priceGap(worth, cents)
  return gap <= 3 || gap <= 0.6 * (cents / 100)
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
}

const isResolved = (i: DiscoverItem) => !!i.appId || !!i.notFound
