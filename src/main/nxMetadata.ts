import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import type { DiscoverDetails, DiscoverItem, Settings, Trailer, VisualKind, SgdbImage } from '@shared/types'
import { igdbLookup, igdbById, searchMatches, sgdbAssets, sgdbArt, steamTrailers, steamAboutHtml, type IgdbInfo } from './sources'
import { setRemoteImage } from './images'
import { nxDetails, nxItems, nxEntries, nxTitle } from './nxCatalogue'

type Art = Awaited<ReturnType<typeof sgdbArt>>
type Cached = { checkedAt: number; info: IgdbInfo | null; art?: Art; artCheckedAt?: number; movies?: Trailer[]; moviesCheckedAt?: number; manualIgdbId?: number; customArt?: Art; presentationHtml?: string; presentationCheckedAt?: number }
const EDITING = { byId: igdbById, search: searchMatches, assets: sgdbAssets, saveImage: setRemoteImage }
const TTL = 7 * 24 * 60 * 60 * 1000

export function enrichNx(base: DiscoverDetails, info: IgdbInfo): DiscoverDetails {
  return { ...base, source: 'igdb', presentationSource: 'igdb', name: info.name, summary: info.summary ?? '', storyline: info.storyline,
    description: [info.summary, info.storyline].filter(Boolean).join('\n\n') || undefined,
    cover: info.cover ?? base.cover, hero: info.hero, header: info.hero ?? base.header,
    screenshots: info.screenshots, trailers: info.videos, igdbId: info.igdbId, igdbSlug: info.slug, rating: info.rating,
    genres: info.genres.length ? info.genres : base.genres,
    developers: info.developers.length ? info.developers : base.developers,
    publishers: info.publishers.length ? info.publishers : base.publishers,
    releaseDate: info.releaseDate ?? base.releaseDate, website: info.website }
}

function detailsOf(base: DiscoverDetails, saved?: Cached): DiscoverDetails {
  const d = saved?.info ? enrichNx(base, saved.info) : base
  return { ...d, ...(saved?.presentationHtml ? { presentationSource: 'steam' as const, descriptionHtml: saved.presentationHtml } : {}), cover: saved?.customArt?.cover ?? saved?.art?.cover ?? d.cover, hero: saved?.customArt?.hero ?? saved?.art?.hero ?? d.hero,
    header: saved?.customArt?.hero ?? saved?.art?.hero ?? d.header, logo: saved?.customArt?.logo ?? saved?.art?.logo,
    trailers: [...(saved?.movies ?? []), ...d.trailers] }
}

/** Cache separe de Steam : les titres et liens NX restent stables lorsque le nom IGDB change. */
export class NxMetadata {
  private cache = new Map<string, Cached>()
  private pending = new Map<string, Promise<DiscoverDetails>>()
  private queue: Promise<unknown> = Promise.resolve()
  private running = false
  private retryAfter = 0
  private file: string
  constructor(private settings: () => Settings, private changed: () => void, folder = app.getPath('userData'), private lookup = igdbLookup, private artwork = sgdbArt, private movies = steamTrailers, private editing = EDITING, private about = steamAboutHtml) {
    this.file = join(folder, 'nxarchive-igdb.json')
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8'))
      if (data.version === 1 || data.version === 2) for (const [title, value] of Object.entries(data.entries)) {
        const c = value as Cached
        if (typeof c?.checkedAt === 'number' && (c.info === null || (typeof c.info?.name === 'string' && [c.info.screenshots, c.info.videos, c.info.genres, c.info.developers, c.info.publishers].every(Array.isArray)))) this.cache.set(title, { ...c, checkedAt: data.version === 1 ? 0 : c.checkedAt })
      }
    } catch { /* Premier lancement ou cache illisible. */ }
  }
  items(): DiscoverItem[] {
    return nxItems.map(item => {
      const saved = this.cache.get(item.title)
      const info = saved?.info
      return { ...item, name: info?.name ?? item.name, cover: saved?.customArt?.cover ?? saved?.art?.cover ?? info?.cover ?? item.cover,
        header: saved?.customArt?.hero ?? saved?.art?.hero ?? info?.hero ?? item.header, genres: info?.genres ?? item.genres, igdbId: info?.igdbId,
        switchExclusive: !!info?.platforms?.length && info.platforms.every(p => p === 'Nintendo Switch') }
    })
  }
  async get(title: string, fetchPresentation = true): Promise<DiscoverDetails | undefined> {
    const base = nxDetails(title)
    if (!base) return
    const saved = this.cache.get(title)
    const settings = this.settings()
    const stale = (at?: number) => !at || Date.now() - at >= TTL
    const needInfo = !!(settings.igdbClientId && settings.igdbClientSecret) && stale(saved?.checkedAt)
    const needArt = !!settings.steamGridDbKey && stale(saved?.artCheckedAt)
    const needMovies = !!saved?.info?.steamAppId && stale(saved?.moviesCheckedAt)
    const needPresentation = fetchPresentation && !!saved?.info?.steamAppId && stale(saved?.presentationCheckedAt)
    if (Date.now() < this.retryAfter || (!needInfo && !needArt && !needMovies && !needPresentation)) return detailsOf(base, saved)
    const existing = this.pending.get(title)
    if (existing) {
      const result = await existing
      // L'ouverture d'une fiche peut suivre un enrichissement de grille, qui ne charge pas le texte Steam.
      return fetchPresentation && this.cache.get(title)?.info?.steamAppId && !this.cache.get(title)?.presentationCheckedAt
        ? this.get(title, true) : result
    }
    const task = this.queue.then(async () => {
      try {
        const entry = nxEntries.find(e => nxTitle(e.title) === title)!
        const next: Cached = { checkedAt: 0, info: null, ...this.cache.get(title) }
        if (needInfo) {
          try {
            const info = next.manualIgdbId ? await this.editing.byId(this.settings(), next.manualIgdbId, [130]) : await this.lookup(this.settings(), entry.title, [130])
            if (next.manualIgdbId && !info) throw new Error('Fiche IGDB choisie temporairement indisponible')
            next.info = info
            next.checkedAt = Date.now()
          } catch (error) {
            this.retryAfter = Date.now() + 60_000
            console.warn('IGDB Switch :', title, error)
          }
        }
        if (needArt) {
          const art = await this.artwork(this.settings(), next.info?.name ?? entry.title, next.info?.steamAppId)
          next.art = { ...next.art, ...Object.fromEntries(Object.entries(art).filter(([, value]) => !!value)) }
          next.artCheckedAt = Date.now()
        }
        // L'identifiant Steam doit venir de la correspondance IGDB Switch, jamais d'une recherche PC approximative.
        if (next.info?.steamAppId && stale(next.moviesCheckedAt)) {
          const trailers = await this.movies(next.info.steamAppId)
          if (trailers.length) next.movies = trailers.map(t => ({ ...t, name: `${t.name} · Steam (version PC)` }))
          next.moviesCheckedAt = Date.now()
        }
        if (fetchPresentation && next.info?.steamAppId && stale(next.presentationCheckedAt)) {
          const html = await this.about(next.info.steamAppId)
          if (html) next.presentationHtml = html
          next.presentationCheckedAt = Date.now()
        }
        await this.commit(title, next)
        return detailsOf(base, next)
      } finally { await new Promise(r => setTimeout(r, 350)) }
    })
    this.pending.set(title, task)
    this.queue = task.catch(() => undefined)
    try { return await task } catch (error) {
      this.retryAfter = Date.now() + 60_000
      console.warn('IGDB Switch :', title, error)
      return detailsOf(base, saved)
    } finally { this.pending.delete(title) }
  }
  private base(title: string): DiscoverDetails {
    if (typeof title !== 'string') throw new Error('Jeu Switch inconnu')
    const base = nxDetails(title)
    if (!base) throw new Error('Jeu Switch inconnu')
    return base
  }
  private kind(kind: VisualKind): void {
    if (!['cover', 'hero', 'logo'].includes(kind)) throw new Error('Type de visuel inconnu')
  }
  private async commit(title: string, next: Cached): Promise<void> {
    const snapshot = new Map(this.cache).set(title, next)
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(this.file + '.tmp', JSON.stringify({ version: 2, entries: Object.fromEntries(snapshot) }), 'utf8')
    await rename(this.file + '.tmp', this.file)
    this.cache.set(title, next)
    this.changed()
  }
  private edit<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation)
    this.queue = result.catch(() => undefined)
    return result
  }
  search(title: string, query: string) {
    this.base(title)
    if (typeof query !== 'string' || !query.trim() || query.length > 200) throw new Error('Recherche invalide')
    const s = this.settings()
    if (!s.igdbClientId || !s.igdbClientSecret) throw new Error('Ajoute tes clés IGDB dans Paramètres › Clés API')
    return this.editing.search(s, query.trim(), { igdbPlatforms: [130] })
  }
  rematch(title: string, id: number): Promise<DiscoverDetails> {
    const base = this.base(title)
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Identifiant IGDB invalide')
    return this.edit(async () => {
      const info = await this.editing.byId(this.settings(), id, [130])
      if (!info) throw new Error('Cette fiche IGDB n’est pas disponible pour Nintendo Switch')
      const old = this.cache.get(title)
      const next: Cached = { checkedAt: Date.now(), info, manualIgdbId: id, customArt: old?.customArt }
      next.art = await this.artwork(this.settings(), info.name, info.steamAppId)
      next.artCheckedAt = Date.now()
      if (info.steamAppId) next.movies = (await this.movies(info.steamAppId)).map(t => ({ ...t, name: `${t.name} · Steam (version PC)` }))
      next.moviesCheckedAt = Date.now()
      await this.commit(title, next)
      return detailsOf(base, next)
    })
  }
  assets(title: string, kind: VisualKind): Promise<SgdbImage[]> {
    const base = this.base(title)
    this.kind(kind)
    const info = this.cache.get(title)?.info
    return this.editing.assets(this.settings(), kind, info?.name ?? base.name, info?.steamAppId, false)
  }
  chooseImage(title: string, kind: VisualKind, assetId: number): Promise<DiscoverDetails> {
    const base = this.base(title)
    this.kind(kind)
    if (!Number.isSafeInteger(assetId) || assetId <= 0) throw new Error('Visuel invalide')
    return this.edit(async () => {
      const asset = (await this.assets(title, kind)).find(image => image.id === assetId)
      if (!asset || asset.animated) throw new Error('Ce visuel n’est plus disponible pour ce jeu')
      const url = new URL(asset.url)
      if (url.protocol !== 'https:' || !url.hostname.endsWith('.steamgriddb.com')) throw new Error('Adresse SteamGridDB invalide')
      const imageKey = 'nx-' + createHash('sha256').update(title).digest('hex').slice(0, 24)
      const local = await this.editing.saveImage(imageKey, kind, asset.url)
      const next: Cached = { checkedAt: 0, info: null, ...this.cache.get(title) }
      next.customArt = { ...next.customArt, [kind]: local }
      await this.commit(title, next)
      return detailsOf(base, next)
    })
  }
  async fill(): Promise<void> {
    const s = this.settings()
    if (this.running || (!(s.igdbClientId && s.igdbClientSecret) && !s.steamGridDbKey)) return
    this.running = true
    try { for (const item of nxItems) { if (Date.now() < this.retryAfter) break; await this.get(item.title, false) } }
    finally { this.running = false }
  }
}
