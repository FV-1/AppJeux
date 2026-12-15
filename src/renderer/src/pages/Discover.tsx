import { useEffect, useMemo, useRef, useState } from 'react'
import type { DiscoverItem, DiscoverState } from '@shared/types'
import { isMajorDiscover, isMajorSwitch, matchesDiscoverFilter, PC_FILTERS, SWITCH_FILTERS, pcSeries, switchSeries } from '@shared/discoverFilters'
import { normalizeGenres } from '@shared/genres'
import { verdict } from '@shared/compat'
import { useApp } from '../lib/app'
import { Cover } from '../components/common'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { useHardware } from '../components/FicheParts'
import { ActiveFilters, activeCount, FiltersButton, passes, type Facet, type Selection } from '../components/Filters'
import { Lottery, type LotteryEntry } from '../components/Lottery'
import { toggleWish } from '../lib/wishlist'
import { DeviceIcon } from '../components/DeviceIcon'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
const PAGE = 60
type Platform = 'pc' | 'switch'
type Sort = 'az' | 'za' | 'major'
type View = { q: string; filter: string; sort: Sort; sel: Selection; shown: number; scroll: number }
const initial = (): View => ({ q: '', filter: 'Tous', sort: 'az', sel: {}, shown: PAGE, scroll: 0 })
const remembered: Record<Platform, View> = { pc: initial(), switch: initial() }
let rememberedPlatform: Platform = 'pc'
const GENRE_FACET: Facet<DiscoverItem> = { key: 'genre', label: 'Genre', values: i => normalizeGenres(i.genres) }
const PC_FACETS: Facet<DiscoverItem>[] = [GENRE_FACET, { key: 'series', label: 'Licence', values: pcSeries }]
const SWITCH_FACETS: Facet<DiscoverItem>[] = [GENRE_FACET, { key: 'series', label: 'Licence', values: switchSeries }]

export function Discover() {
  const [d, setD] = useState<DiscoverState | null>(null)
  const [platform, setPlatform] = useState<Platform>(rememberedPlatform)
  useEffect(() => {
    void window.api.discoverState().then(setD)
    return window.api.onDiscover(setD)
  }, [])
  return <div className={'page discover-page' + (platform === 'switch' ? ' discover-switch' : '')}>
    <div className="page-head"><div><h1>Découvrir</h1><div className="sub">Ton catalogue PC et Nintendo Switch</div></div></div>
    <div className="seg seg-fit" role="radiogroup" aria-label="Plateforme">
      {([['pc', 'PC'], ['switch', 'Nintendo Switch']] as const).map(([key, label]) => <button key={key} role="radio" aria-checked={platform === key} className={'seg-tab' + (platform === key ? ' on' : '')} style={{ height: 34, padding: '0 14px' }} onClick={() => { rememberedPlatform = key; setPlatform(key) }}>{label}</button>)}
    </div>
    {d ? <Catalogue key={platform} d={d} platform={platform} /> : <p className="muted">Chargement…</p>}
  </div>
}

function Catalogue({ d, platform }: { d: DiscoverState; platform: Platform }) {
  const { state: app, go } = useApp()
  const [view, setView] = useState<View>(() => ({ ...remembered[platform] }))
  const [lottery, setLottery] = useState(false)
  const { q, filter, sort, sel, shown } = view
  const patch = (value: Partial<View>) => setView(v => ({ ...v, shown: PAGE, ...value }))
  const facets = platform === 'switch' ? SWITCH_FACETS : PC_FACETS
  const filters = platform === 'switch' ? SWITCH_FILTERS : PC_FILTERS
  useEffect(() => { remembered[platform] = view }, [platform, view])
  useEffect(() => {
    const main = document.querySelector('.main')
    if (main) requestAnimationFrame(() => main.scrollTo({ top: remembered[platform].scroll }))
    return () => { remembered[platform] = { ...remembered[platform], scroll: main?.scrollTop ?? 0 } }
  }, [platform])
  const wishlist = useMemo(() => new Set(app.settings.wishlist ?? []), [app.settings.wishlist])
  const items = useMemo(() => d.items.filter(i => platform === 'switch' ? i.system === 'switch' : !i.system), [d.items, platform])
  const owned = useMemo(() => new Set(app.games.filter(g => !g.emulation).map(g => g.fiche?.steamAppId).filter(Boolean)), [app.games])
  const hw = useHardware()
  const list = useMemo(() => {
    const term = q.trim().toLocaleLowerCase('fr')
    const list = items.filter(i => (!term || `${i.name ?? ''} ${i.title}`.toLocaleLowerCase('fr').includes(term)) && passes(i, facets, sel) && matchesDiscoverFilter(i, filter, wishlist))
    const az = (a: DiscoverItem, b: DiscoverItem) => (a.name ?? a.title).localeCompare(b.name ?? b.title, 'fr')
    return list.sort((a, b) => sort === 'major' ? Number(isMajorDiscover(b)) - Number(isMajorDiscover(a)) || az(a, b) : sort === 'za' ? az(b, a) : az(a, b))
  }, [items, q, facets, sel, filter, wishlist, sort])
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver(e => e[0]?.isIntersecting && setView(v => ({ ...v, shown: v.shown + PAGE })), { root: document.querySelector('.main'), rootMargin: '900px' })
    io.observe(el)
    return () => io.disconnect()
  }, [list.length, shown])
  const home = filter === 'Tous' && !q.trim() && !activeCount(sel) && sort === 'az'
  const rows = useMemo(() => {
    if (platform === 'switch') return [{ key: 'major', title: 'Grandes licences', items: items.filter(isMajorSwitch).slice(0, 24) }]
    const mine = new Map<string, number>()
    for (const g of app.games) for (const genre of normalizeGenres(g.fiche?.genres)) mine.set(genre, (mine.get(genre) ?? 0) + 1 + Math.sqrt(g.playtimeSec / 3600))
    const frequency = new Map<string, number>()
    for (const i of items) for (const genre of normalizeGenres(i.genres)) frequency.set(genre, (frequency.get(genre) ?? 0) + 1)
    // Score calculé une fois par jeu (et non à chaque comparaison du tri).
    const scores = new Map<DiscoverItem, number>()
    const score = (i: DiscoverItem) => {
      let s = scores.get(i)
      if (s !== undefined) return s
      const genres = normalizeGenres(i.genres)
      s = genres.length ? genres.reduce((sum, genre) => sum + (mine.get(genre) ?? 0) * Math.log(1 + items.length / (frequency.get(genre) ?? 1)), 0) / Math.sqrt(genres.length) : 0
      scores.set(i, s)
      return s
    }
    const available = items.filter(i => i.appId && !owned.has(i.appId) && !i.comingSoon)
    const disk = hw && [...hw.disks].sort((a, b) => b.freeGb - a.freeGb)[0]
    return [
      { key: 'wish', title: 'Ta liste de souhaits', items: items.filter(i => !!i.appId && wishlist.has(i.appId)) },
      { key: 'genres', title: 'Pour toi', items: available.filter(i => score(i) > 0).sort((a, b) => score(b) - score(a)).slice(0, 30) },
      { key: 'compat', title: 'Compatibles avec ton PC', items: hw ? available.filter(i => i.requirements && recommended(i, hw, disk)).sort((a, b) => score(b) - score(a)).slice(0, 30) : [] }
    ].filter(row => row.items.length)
  }, [platform, items, app.games, wishlist, owned, hw])
  const counts = useMemo(() => new Map(filters.map((value) => [value, items.filter((i) => matchesDiscoverFilter(i, value, wishlist)).length])), [filters, items, wishlist])
  const draw = (i: DiscoverItem) => <DiscoverTile key={i.title} item={i} owned={!!i.appId && owned.has(i.appId)} wished={!!i.appId && wishlist.has(i.appId)} />
  const resolving = platform === 'pc' && d.busy && d.resolved < d.total
  return <>
    {resolving && <p className="muted">Identification des jeux PC sur Steam… {d.resolved} / {d.total}</p>}
    <div className="row wrap">
      <label className="row search-field" style={{ flex: '1 1 280px', maxWidth: 380, height: 44, padding: '0 14px', borderRadius: 'var(--r-m)', background: 'var(--panel2)', border: '1px solid var(--control-line)' }}><Icon name="search" size={17} /><input aria-label="Rechercher un jeu" placeholder={platform === 'switch' ? 'Rechercher un jeu Switch' : 'Rechercher un jeu PC'} value={q} onChange={e => patch({ q: e.target.value })} style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)' }} /></label>
      <FiltersButton items={items} facets={facets} sel={sel} onChange={sel => patch({ sel })} />
      <Select prefix="Trier par" ariaLabel="Trier les jeux" width={290} value={sort} onChange={sort => patch({ sort })} options={[{ value: 'az', label: 'Nom (A → Z)' }, { value: 'za', label: 'Nom (Z → A)' }, { value: 'major', label: 'Grandes licences en premier' }]} />
      <button className="btn lottery-btn" onClick={() => setLottery(true)}><Icon name="dice" size={17} /> Au hasard</button>
    </div>
    <div className="row wrap" role="group" aria-label={platform === 'switch' ? 'Filtres Switch' : 'Filtres PC'} style={{ gap: 8 }}>
      {filters.map(value => <button key={value} className={'chip' + (filter === value ? ' on' : '')} aria-pressed={filter === value} title={value === 'Exclusivités Switch' ? 'Jeux identifiés uniquement sur Nintendo Switch par IGDB' : value === 'Grandes licences' ? platform === 'switch' ? 'Mario, Zelda, Pokémon, LEGO et autres grandes séries' : 'GTA, Assassin’s Creed, Call of Duty, LEGO et autres grandes séries' : value === 'AAA' ? 'Sélection de grandes productions PC : GTA, Cyberpunk 2077, Elden Ring…' : undefined} onClick={() => patch({ filter: value })}>{value}<span className="dim"> {counts.get(value)}</span></button>)}
    </div>
    <ActiveFilters facets={facets} sel={sel} onChange={sel => patch({ sel })} shown={`${list.length} jeu${list.length > 1 ? 'x' : ''}`} />
    {home && rows.map(row => <section key={row.key} className="strip-sec"><h2 className="sec">{row.title}</h2><div className="strip">{row.items.map(draw)}</div></section>)}
    {home && <h2 className="sec">Tous les jeux {platform === 'switch' ? 'Switch' : 'PC'}</h2>}
    {list.length ? <><div className="grid">{list.slice(0, shown).map(draw)}</div>{shown < list.length && <div ref={sentinel}><button className="btn btn-sm" onClick={() => setView(v => ({ ...v, shown: v.shown + PAGE }))}>Afficher plus ({list.length - shown} restants)</button></div>}</> : <div className="empty"><strong>Aucun jeu ne correspond</strong><span>Change de filtre ou de recherche.</span></div>}
    {lottery && <Lottery pools={[{ key: 'shown', label: 'Selon tes filtres', entries: drawable(list) }, ...(home ? rows.map(row => ({ key: row.key, label: row.title, entries: drawable(row.items) })) : [])]} onClose={() => setLottery(false)} actions={w => <button className="btn btn-primary" onClick={() => { const i = items.find(i => i.title === w.id); if (i) { setLottery(false); go({ page: 'discoverGame', title: i.title, appId: i.appId }) } }}>Voir la fiche</button>} />}
  </>
}

/** Verdict « Recommandé » par jeu, gardé d'une visite à l'autre tant que le PC et le disque ne changent pas (≈ 100 ms de calcul sinon). */
const recCache = { key: '', map: new Map<string, boolean>() }
function recommended(i: DiscoverItem, hw: NonNullable<ReturnType<typeof useHardware>>, disk?: { freeGb: number; ssd?: boolean } | null): boolean {
  const key = JSON.stringify(hw)
  if (recCache.key !== key) recCache.key = key, recCache.map.clear()
  const id = `${i.appId}\u0000${i.title}`
  let rec = recCache.map.get(id)
  if (rec === undefined) {
    rec = verdict(i.requirements!, hw, { freeGb: disk?.freeGb, ssd: disk?.ssd }).level === 'rec'
    recCache.map.set(id, rec)
  }
  return rec
}

function drawable(items: DiscoverItem[]): LotteryEntry[] {
  return items.filter(i => !!i.appId || i.notFound).map(i => ({ id: i.title, title: i.name ?? i.title, cover: i.cover, fallback: i.header, meta: i.system ? 'Nintendo Switch' : 'PC' }))
}

export function DiscoverStatus({ item: i }: { item: DiscoverItem }) {
  if (!i.appId && !i.notFound) return <span className="tile-meta">Identification…</span>
  if (i.comingSoon) return <span className="tile-meta">À venir</span>
  return null
}

function DiscoverTile({ item: i, owned, wished }: { item: DiscoverItem; owned: boolean; wished: boolean }) {
  const { state, go, run } = useApp()
  return <article className="tile tile-open discover-download-tile">
    {i.appId && !owned && <button className={'fav' + (wished ? ' on' : '')} aria-label={wished ? 'Retirer de la liste de souhaits' : 'Ajouter à la liste de souhaits'} aria-pressed={wished} onClick={() => run(toggleWish(i.appId!, state.settings.wishlist ?? []), wished ? undefined : 'Ajouté à ta liste de souhaits')}><Icon name="heart" size={16} /></button>}
    <button className="discover-open" disabled={!i.appId && !i.notFound} onClick={() => go({ page: 'discoverGame', appId: i.appId, title: i.title })}>
      <span className="cover-wrap"><Cover src={i.cover ?? (i.appId && !i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined)} fallback={i.header ?? (i.appId ? `${STEAM_CDN}/${i.appId}/header.jpg` : undefined)} title={i.name ?? i.title} /><DeviceIcon system={i.system ?? 'pc'} className="badge-platform" /></span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}><span className="tile-name">{i.name ?? i.title}</span><span className="row wrap" style={{ gap: 6 }}><DiscoverStatus item={i} />{owned && <span className="pill">Dans ta bibliothèque</span>}</span></span>
    </button>
  </article>
}
