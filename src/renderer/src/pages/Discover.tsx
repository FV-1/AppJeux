import { useEffect, useMemo, useRef, useState } from 'react'
import type { DiscoverItem, DiscoverState } from '@shared/types'
import { useApp } from '../lib/app'
import { ago } from '../lib/format'
import { Cover } from '../components/common'
import { useHardware } from '../components/FicheParts'
import { verdict, type Level } from '@shared/compat'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { ActiveFilters, activeCount, FiltersButton, passes, type Facet, type Selection } from '../components/Filters'
import { normalizeGenres } from '@shared/genres'
import { Lottery, type LotteryEntry, type LotteryPool } from '../components/Lottery'
import { toggleWish } from '../lib/wishlist'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

type Filter = 'Tous' | 'Liste de souhaits' | 'Gratuits' | 'En promo' | 'Payants' | 'À venir' | 'Pas sur Steam'
type Sort = 'az' | 'prix' | 'prix-desc' | 'promo'

function kindOf(i: DiscoverItem): Filter {
  if (i.notFound || i.delisted) return 'Pas sur Steam'
  if (i.comingSoon) return 'À venir'
  if (i.free) return 'Gratuits'
  if (i.price && i.price.discount > 0) return 'En promo'
  return 'Payants'
}

/** Jeux de la grille affichés d'abord, puis par paquets en descendant (858 jaquettes d'un coup alourdissaient la page). */
const PAGE = 60

let remembered: { q: string; filter: Filter; sort: Sort; scroll: number; sel: Selection; shown: number } = { q: '', filter: 'Tous', sort: 'az', scroll: 0, sel: {}, shown: PAGE }

/** Filtres par genre (genres Steam, lus en arrière-plan). */
const FACETS: Facet<DiscoverItem>[] = [{ key: 'genre', label: 'Genre', values: (i) => normalizeGenres(i.genres) }]

export function Discover() {
  const { state: app } = useApp()
  const [d, setD] = useState<DiscoverState | null>(null)
  const { go } = useApp()
  const [q, setQ] = useState(remembered.q)
  const [filter, setFilter] = useState<Filter>(remembered.filter)
  const [sort, setSort] = useState<Sort>(remembered.sort)
  const [sel, setSel] = useState<Selection>(remembered.sel)
  const [lottery, setLottery] = useState(false)
  const [shown, setShown] = useState(remembered.shown)
  // Retrouver la même recherche et le même défilement en revenant d'une page de jeu.
  useEffect(() => {
    remembered = { ...remembered, q, filter, sort, sel, shown }
  }, [q, filter, sort, sel, shown])
  const wishlist = useMemo(() => new Set(app.settings.wishlist ?? []), [app.settings.wishlist])
  useEffect(() => {
    const main = document.querySelector('.main')
    if (main && remembered.scroll) requestAnimationFrame(() => main.scrollTo({ top: remembered.scroll }))
    return () => {
      remembered.scroll = main?.scrollTop ?? 0
    }
  }, [])

  useEffect(() => {
    void window.api.discoverState().then(setD)
    return window.api.onDiscover(setD)
  }, [])

  const owned = useMemo(() => new Set(app.games.map((g) => g.fiche?.steamAppId).filter(Boolean)), [app.games])

  // Verdict de compatibilité de chaque jeu dont la config requise est connue.
  const hw = useHardware()
  const levels = useMemo(() => {
    const m = new Map<string, Level>()
    if (!hw) return m
    const disk = [...hw.disks].sort((a, b) => b.freeGb - a.freeGb)[0]
    for (const i of d?.items ?? []) if (i.requirements) m.set(i.title, verdict(i.requirements, hw, { freeGb: disk?.freeGb, ssd: disk?.ssd }).level)
    return m
  }, [d, hw])

  // Tes genres : ceux de ta bibliothèque, pondérés par le temps passé à y jouer (racine : un jeu de 300 h ne
  // doit pas écraser tous les autres) et par leur rareté dans le catalogue (« Action » est partout, « Rogue-like » non).
  const genreWeights = useMemo(() => {
    const mine = new Map<string, number>()
    for (const g of app.games) for (const x of normalizeGenres(g.fiche?.genres)) mine.set(x, (mine.get(x) ?? 0) + 1 + Math.sqrt(g.playtimeSec / 3600))
    const freq = new Map<string, number>()
    const items = d?.items ?? []
    for (const i of items) for (const x of normalizeGenres(i.genres)) freq.set(x, (freq.get(x) ?? 0) + 1)
    const n = Math.max(1, items.length)
    const w = new Map<string, number>()
    for (const [x, v] of mine) w.set(x, v * Math.log(1 + n / (freq.get(x) ?? 1)))
    return w
  }, [app.games, d])

  const rows = useMemo(() => {
    const items = (d?.items ?? []).filter((i) => i.appId && !i.delisted && !owned.has(i.appId))
    const genreScore = (i: DiscoverItem) => {
      const gs = normalizeGenres(i.genres)
      return gs.length ? gs.reduce((n, x) => n + (genreWeights.get(x) ?? 0), 0) / Math.sqrt(gs.length) : 0
    }
    const top = [...genreWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x]) => x)
    const wished = (d?.items ?? []).filter((i) => i.appId && wishlist.has(i.appId))
    return [
      { key: 'wish', title: 'Ta liste de souhaits', hint: 'Une alerte te prévient quand un de ces jeux passe en promo', items: wished.sort((a, b) => (b.price?.discount ?? 0) - (a.price?.discount ?? 0)) },
      { key: 'promo', title: 'En promo', hint: 'Les plus grosses réductions', items: items.filter((i) => i.price && i.price.discount > 0).sort((a, b) => b.price!.discount - a.price!.discount) },
      {
        key: 'genres',
        title: 'Pour toi',
        hint: top.length ? `D'après tes genres : ${top.join(' · ')}` : undefined,
        // Les 30 jeux qui collent le mieux, pas tous ceux qui partagent un genre.
        items: items
          .filter((i) => !i.comingSoon && genreScore(i) > 0)
          .sort((a, b) => genreScore(b) - genreScore(a))
          .slice(0, 30)
      },
      {
        key: 'compat',
        title: 'Compatibles avec ton PC',
        hint: 'Ton PC atteint la config recommandée',
        items: items.filter((i) => levels.get(i.title) === 'rec' && !i.comingSoon).sort((a, b) => (b.price?.discount ?? 0) - (a.price?.discount ?? 0) || genreScore(b) - genreScore(a))
      },
      { key: 'free', title: 'Gratuits', hint: undefined, items: items.filter((i) => i.free) }
    ].filter((r) => r.items.length)
  }, [d, owned, genreWeights, levels, wishlist])
  const home = filter === 'Tous' && !q.trim() && sort === 'az' && !activeCount(sel)

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const i of d?.items ?? []) if (i.appId || i.notFound) c[kindOf(i)] = (c[kindOf(i)] ?? 0) + 1
    if (c['En promo']) c['Payants'] = (c['Payants'] ?? 0) + c['En promo']
    c['Liste de souhaits'] = (d?.items ?? []).filter((i) => i.appId && wishlist.has(i.appId)).length
    return c
  }, [d, wishlist])

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    const l = (d?.items ?? []).filter((i) => {
      if (term && !(i.name ?? i.title).toLowerCase().includes(term)) return false
      if (!passes(i, FACETS, sel)) return false
      if (filter === 'Tous') return true
      if (filter === 'Liste de souhaits') return !!i.appId && wishlist.has(i.appId)
      if (filter === 'Payants') return !!i.price && !i.free
      return kindOf(i) === filter
    })
    const price = (i: DiscoverItem) => (i.free ? 0 : i.price?.final ?? Number.POSITIVE_INFINITY)
    const by: Record<Sort, (a: DiscoverItem, b: DiscoverItem) => number> = {
      az: (a, b) => (a.name ?? a.title).localeCompare(b.name ?? b.title, 'fr'),
      prix: (a, b) => price(a) - price(b),
      'prix-desc': (a, b) => (b.price?.final ?? -1) - (a.price?.final ?? -1),
      promo: (a, b) => (b.price?.discount ?? 0) - (a.price?.discount ?? 0)
    }
    return l.sort(by[sort])
  }, [d, q, filter, sort, sel, wishlist])

  // Nouvelle recherche ou nouveau filtre : on repart du premier paquet.
  const firstFilter = useRef(true)
  useEffect(() => {
    if (firstFilter.current) {
      firstFilter.current = false
      return
    }
    setShown(PAGE)
  }, [q, filter, sort, sel])
  // Paquet suivant quand le bas de la grille approche.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setShown((n) => n + PAGE), { root: document.querySelector('.main'), rootMargin: '900px' })
    io.observe(el)
    return () => io.disconnect()
  }, [list.length, shown])

  if (!d) return <div className="page muted">Chargement…</div>
  const resolving = d.busy && d.resolved < d.total

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Découvrir</h1>
          <div className="sub">
            {d.total} jeux · prix et promos de la boutique Steam
            {d.pricesAt ? ` · mis à jour ${ago(d.pricesAt).toLowerCase()}` : ''}
          </div>
        </div>
        <div className="row wrap">
          <button className="btn lottery-btn" onClick={() => setLottery(true)} title="Tirer un jeu au sort">
            <Icon name="dice" size={17} /> Au hasard
          </button>
          <button className="btn" disabled={d.busy} onClick={() => window.api.discoverRefreshPrices()}>
            <Icon name="refresh" size={16} className={d.busy ? 'spin' : ''} />
            {d.busy && !resolving ? 'Mise à jour des prix…' : 'Actualiser les prix'}
          </button>
        </div>
      </div>

      {resolving && (
        <div className="card" style={{ gap: 10 }}>
          <div className="row between">
            <b>Recherche des jeux sur Steam…</b>
            <span className="muted">
              {d.resolved} / {d.total}
            </span>
          </div>
          <div className="bar">
            <i style={{ width: `${Math.round((d.resolved / d.total) * 100)}%` }} />
          </div>
          <span className="dim" style={{ fontSize: 12.5 }}>
            Faite une seule fois, au rythme autorisé par Steam (environ 20 minutes). Les jeux apparaissent au fur et à mesure.
          </span>
        </div>
      )}

      <div className="row wrap">
        <label className="row search-field" style={{ flex: '1 1 280px', maxWidth: 380, height: 44, padding: '0 14px', borderRadius: 11, background: 'var(--panel2)', border: '1px solid var(--control-line)', color: '#8b93a7' }}>
          <Icon name="search" size={17} />
          <input
            aria-label="Rechercher un jeu"
            placeholder="Rechercher un jeu"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)' }}
          />
        </label>
        <FiltersButton items={d.items} facets={FACETS} sel={sel} onChange={setSel} />
        <Select
          prefix="Trier par"
          ariaLabel="Trier les jeux"
          width={290}
          value={sort}
          onChange={setSort}
          options={[
            { value: 'az', label: 'Nom (A → Z)' },
            { value: 'prix', label: 'Prix croissant' },
            { value: 'prix-desc', label: 'Prix décroissant' },
            { value: 'promo', label: 'Plus grosses promos' }
          ]}
        />
      </div>

      <div className="row wrap" role="group" aria-label="Filtres" style={{ gap: 8 }}>
        {(['Tous', 'Liste de souhaits', 'Gratuits', 'En promo', 'Payants', 'À venir', 'Pas sur Steam'] as Filter[]).filter((f) => f !== 'Liste de souhaits' || counts[f] || filter === f).map((f) => (
          <button key={f} className={'chip' + (filter === f ? ' on' : '')} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f}
            {f !== 'Tous' && counts[f] ? <span className="dim"> {counts[f]}</span> : null}
          </button>
        ))}
      </div>
      <ActiveFilters facets={FACETS} sel={sel} onChange={setSel} shown={`${list.length} jeu${list.length > 1 ? 'x' : ''}`} />

      {home && d.detailed < d.withSteam && (
        <span className="dim" style={{ fontSize: 12.5 }}>
          Analyse des genres et des configs requises en arrière-plan : {d.detailed} / {d.withSteam}. Les rangées se complètent au fur et à mesure.
        </span>
      )}

      {home &&
        rows.map((r) => (
          <section key={r.key} className="strip-sec">
            <div className="row" style={{ gap: 14, alignItems: 'baseline' }}>
              <h2 className="sec">{r.title}</h2>
              {r.hint && <span className="muted" style={{ fontSize: 13 }}>{r.hint}</span>}
              <span className="dim" style={{ fontSize: 13 }}>{r.items.length}</span>
            </div>
            <div className="strip">
              {r.items.slice(0, 16).map((i) => (
                <DiscoverTile key={i.title} item={i} owned={false} level={levels.get(i.title)} wished={!!i.appId && wishlist.has(i.appId)} />
              ))}
            </div>
          </section>
        ))}
      {home && <h2 className="sec">Tous les jeux</h2>}

      {list.length ? (
        <>
          <div className="grid">
            {list.slice(0, shown).map((i) => (
              <DiscoverTile key={i.title} item={i} owned={!!i.appId && owned.has(i.appId)} level={levels.get(i.title)} wished={!!i.appId && wishlist.has(i.appId)} />
            ))}
          </div>
          {shown < list.length && (
            <div ref={sentinel} className="row" style={{ justifyContent: 'center' }}>
              <button className="btn btn-sm" onClick={() => setShown((n) => n + PAGE)}>
                Afficher plus ({list.length - shown} restants)
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="empty">
          <strong>Aucun jeu ne correspond</strong>
          <span>{resolving ? 'La recherche sur Steam est encore en cours.' : 'Change de filtre ou de recherche.'}</span>
        </div>
      )}
      {lottery && (
        <Lottery
          pools={[
            { key: 'shown', label: home ? 'Tout le catalogue' : 'Selon tes filtres', entries: drawable(list) },
            ...rows.map((r): LotteryPool => ({ key: r.key, label: r.title, entries: drawable(r.items) }))
          ]}
          onClose={() => setLottery(false)}
          actions={(w) => (
            <button
              className="btn btn-primary"
              onClick={() => {
                setLottery(false)
                go({ page: 'discoverGame', appId: Number(w.id), title: w.title })
              }}
            >
              Voir la fiche
            </button>
          )}
        />
      )}

    </div>
  )
}

/** Jeux qu'on peut tirer au sort : trouvés sur Steam et encore en vente (leur fiche s'ouvre). */
function drawable(items: DiscoverItem[]): LotteryEntry[] {
  return items
    .filter((i) => i.appId && !i.delisted && !i.notFound)
    .map((i) => ({
      id: String(i.appId),
      title: i.name ?? i.title,
      cover: i.cover ?? (!i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined),
      fallback: i.header ?? `${STEAM_CDN}/${i.appId}/header.jpg`,
      meta: i.comingSoon ? 'À venir' : i.free ? 'Gratuit' : i.price ? (i.price.discount > 0 ? `-${i.price.discount} % · ${euros(i.price.final)}` : euros(i.price.final)) : undefined
    }))
}

/** Prix Steam d'un jeu. `withPrice: false` : seulement son état (gratuit, à venir…), sans montant. */
export function PriceTag({ item: i, withPrice = true }: { item: DiscoverItem; withPrice?: boolean }) {
  if (!i.appId && !i.notFound) return <span className="tile-meta">Recherche…</span>
  if (i.notFound) return <span className="tile-meta">Pas sur Steam</span>
  if (i.delisted) return <span className="tile-meta">Plus en vente sur Steam</span>
  if (i.comingSoon) return <span className="pill" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>À venir</span>
  if (i.free) return <span className="pill ok">Gratuit</span>
  if (!withPrice) return null
  if (!i.price) return <span className="tile-meta">Prix indisponible</span>
  if (i.price.discount > 0)
    return (
      <span className="row" style={{ gap: 6 }}>
        <span className="pill ok">-{i.price.discount} %</span>
        <span style={{ fontWeight: 800 }}>{euros(i.price.final)}</span>
        <s className="dim" style={{ fontSize: 12 }}>
          {euros(i.price.initial)}
        </s>
      </span>
    )
  return <span style={{ fontWeight: 700, color: 'var(--soft)' }}>{euros(i.price.final)}</span>
}

function DiscoverTile({ item: i, owned, level, wished }: { item: DiscoverItem; owned: boolean; level?: Level; wished: boolean }) {
  const { state, go, run } = useApp()
  const open = !!(i.appId || i.notFound)
  return (
    <article className="tile tile-open discover-download-tile">
      {i.appId && !owned && (
        <button
          className={'fav' + (wished ? ' on' : '')}
          aria-label={wished ? 'Retirer de la liste de souhaits' : 'Ajouter à la liste de souhaits'}
          title={wished ? 'Retirer de la liste de souhaits' : 'Ajouter à la liste de souhaits (alerte en cas de promo)'}
          aria-pressed={wished}
          onClick={() => run(toggleWish(i.appId!, state.settings.wishlist ?? [], state.settings.wishlistSeen ?? {}, i.price?.discount ?? 0), wished ? undefined : 'Ajouté à ta liste de souhaits')}
        >
          <Icon name="heart" size={16} />
        </button>
      )}
    <button
      className="discover-open"
      disabled={!open}
      onClick={() => go({ page: 'discoverGame', appId: i.appId, title: i.title })}
      style={{ cursor: open ? 'pointer' : 'default' }}
    >
      <span className="cover-wrap">
        <Cover
          src={i.cover ?? (i.appId && !i.artChecked ? `${STEAM_CDN}/${i.appId}/library_600x900.jpg` : undefined)}
          fallback={i.header ?? (i.appId ? `${STEAM_CDN}/${i.appId}/header.jpg` : undefined)}
          title={i.name ?? i.title}
        />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
        <span className="tile-name">{i.name ?? i.title}</span>
        <span className="row wrap" style={{ gap: 6 }}>
          <PriceTag item={i} withPrice={false} />
          {owned && <span className="pill" style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}>Dans ta bibliothèque</span>}
        </span>
      </span>
    </button>
    </article>
  )
}
