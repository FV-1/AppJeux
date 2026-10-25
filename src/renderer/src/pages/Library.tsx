import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { PLATFORM_NAMES, type Game } from '@shared/types'

const STATES: [string, string, (g: Game) => boolean][] = [
  ['fav', 'Favoris', (g) => g.favorite],
  ['never', 'Jamais joués', (g) => !g.playtimeSec],
  ['started', 'Commencés', (g) => g.playtimeSec > 0 && !g.finished],
  ['finished', 'Terminés', (g) => !!g.finished],
  ['missing', 'Introuvables', (g) => !!g.missing]
]
import { useApp } from '../lib/app'
import { displayName, playtime, size } from '../lib/format'
import { GameTile, PlayButton } from '../components/common'
import { Lottery, type LotteryEntry, type LotteryPool } from '../components/Lottery'
import { heroOf, visual } from '../lib/visual'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { ActiveFilters, FiltersButton, passes, type Facet, type Selection } from '../components/Filters'
import { AzRail, BannerView, firstOfLetter, letterOf, ListView, type Sort } from '../components/LibraryViews'
import { CollectionGamesPicker } from '../components/CollectionMenu'
import { SteamOwnedSection } from '../components/SteamOwned'
import { confirmAction } from '../components/Dialog'
import { normalizeGenres } from '@shared/genres'


/** Familles de filtres : plusieurs valeurs d'une famille s'additionnent, les familles se combinent. */
const FACETS: Facet<Game>[] = [
  { key: 'platform', label: 'Plateforme', values: (g) => [g.platform ? PLATFORM_NAMES[g.platform] : 'Hors plateforme'] },
  { key: 'genre', label: 'Genre', values: (g) => normalizeGenres(g.fiche?.genres) },
  { key: 'mode', label: 'Mode de jeu', values: (g) => g.fiche?.modes ?? [] },
  { key: 'theme', label: 'Thème', values: (g) => g.fiche?.themes ?? [] },
  { key: 'state', label: 'État', values: (g) => STATES.filter(([, , f]) => f(g)).map(([, label]) => label), order: STATES.map(([, label]) => label) }
]

export function Library({ query = '', collectionId }: { query?: string; collectionId?: string }) {
  const { state, go, run } = useApp()
  const [q, setQ] = useState(query)
  const [sel, setSel] = useState<Selection>({})
  const [sort, setSort] = useState<Sort>('recent')
  // 1 : ordre naturel du critère (A → Z, plus joué d'abord…) ; -1 : inversé.
  const [dir, setDir] = useState<1 | -1>(1)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const view = state.settings.libraryView
  const [renaming, setRenaming] = useState(false)
  const [picking, setPicking] = useState(false)
  const [lottery, setLottery] = useState(false)
  useEffect(() => setQ(query), [query])

  const collection = collectionId ? state.collections.find((c) => c.id === collectionId) : undefined
  const games = useMemo(
    () => (collectionId ? state.games.filter((g) => g.collectionIds?.includes(collectionId)) : state.games),
    [state.games, collectionId]
  )

  // La frappe reste fluide : la grille filtrée suit dès que le navigateur a le temps.
  const term = useDeferredValue(q).trim().toLowerCase()
  const searched = useMemo(() => games.filter((g) => !term || displayName(g).toLowerCase().includes(term)), [games, term])

  const list = useMemo(() => {
    const l = searched.filter((g) => passes(g, FACETS, sel))
    const by: Record<Sort, (a: (typeof l)[0], b: (typeof l)[0]) => number> = {
      recent: (a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.addedAt - a.addedAt,
      az: (a, b) => displayName(a).localeCompare(displayName(b), 'fr'),
      time: (a, b) => b.playtimeSec - a.playtimeSec,
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      added: (a, b) => b.addedAt - a.addedAt,
      platform: (a, b) =>
        (a.platform ? PLATFORM_NAMES[a.platform] : '~').localeCompare(b.platform ? PLATFORM_NAMES[b.platform] : '~', 'fr') ||
        displayName(a).localeCompare(displayName(b), 'fr')
    }
    return l.sort((a, b) => by[sort](a, b) * dir)
  }, [searched, sel, sort, dir])

  const maxPlaytime = Math.max(0, ...games.map((g) => g.playtimeSec))
  const letters = useMemo(() => new Set(list.map(letterOf)), [list])

  // Saut à une lettre : on trie d'abord de A à Z, puis on fait défiler jusqu'au premier jeu de la lettre.
  useEffect(() => {
    if (!jumpTo) return
    const el = document.querySelector(`.main [data-letter="${jumpTo}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setJumpTo(null)
  }, [jumpTo, list])

  const pickLetter = (l: string) => {
    if (sort !== 'az' || dir !== 1) {
      setSort('az')
      setDir(1)
    }
    setJumpTo(l)
  }

  const sortBy = (key: Sort) => {
    if (key === sort) setDir((d) => (d === 1 ? -1 : 1))
    else {
      setSort(key)
      setDir(1)
    }
  }

  const firsts = useMemo(() => firstOfLetter(list), [list])
  const totalBytes = games.reduce((a, g) => a + (g.sizeBytes ?? 0), 0)

  if (collectionId && !collection)
    return (
      <div className="page">
        <div className="empty">
          <strong>Cette collection n'existe plus</strong>
          <button className="btn" onClick={() => go({ page: 'library' })}>
            Toute la bibliothèque
          </button>
        </div>
      </div>
    )

  return (
    <div className="page">
      <div className="page-head">
        <div>
          {collection && (
            <button className="btn btn-sm" style={{ marginBottom: 12 }} onClick={() => go({ page: 'library' })}>
              <Icon name="back" size={15} /> Toute la bibliothèque
            </button>
          )}
          {collection && renaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const name = new FormData(e.currentTarget).get('name')
                void run(window.api.renameCollection(collection.id, String(name ?? '')))
                setRenaming(false)
              }}
            >
              <input name="name" className="input" autoFocus defaultValue={collection.name} onBlur={(e) => e.currentTarget.form?.requestSubmit()} style={{ fontSize: 24, height: 52, fontWeight: 700 }} />
            </form>
          ) : (
            <h1>{collection ? collection.name : 'Bibliothèque'}</h1>
          )}
          <div className="sub">
            {games.length} jeu{games.length > 1 ? 'x' : ''} · {size(totalBytes)}
            {collection
              ? ' · Collection'
              : ` · ${state.settings.libraryFolders.length} Dossier${state.settings.libraryFolders.length > 1 ? 's' : ''} de bibliothèque`}
          </div>
        </div>
        {collection ? (
          <div className="row wrap">
            <button className="btn btn-primary" onClick={() => setPicking(true)}>
              <Icon name="plus" size={16} /> Ajouter des jeux
            </button>
            <button className="btn" onClick={() => setRenaming(true)}>
              Renommer
            </button>
            <button
              className="btn btn-danger"
              onClick={async () => {
                if (!(await confirmAction({ title: 'Supprimer la collection', message: `Supprimer la collection « ${collection.name} » ?`, detail: 'Les jeux restent dans ta bibliothèque.', confirm: 'Supprimer', tone: 'danger' }))) return
                await run(window.api.deleteCollection(collection.id), 'Collection supprimée')
                go({ page: 'library' })
              }}
            >
              <Icon name="trash" size={16} /> Supprimer
            </button>
          </div>
        ) : (
        <div className="row wrap">
          <button className="btn" disabled={state.scanning} onClick={() => run(window.api.scan())}>
            <Icon name="refresh" size={16} className={state.scanning ? 'spin' : ''} />
            {state.scanning ? 'Scan en cours…' : 'Rescanner'}
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              const id = await run(window.api.addGameManually())
              if (id) go({ page: 'game', id })
            }}
          >
            <Icon name="plus" size={16} /> Ajouter un jeu
          </button>
        </div>
        )}
      </div>

      <div className="row wrap">
        <label className="row search-field" style={{ flex: '1 1 280px', maxWidth: 380, height: 44, padding: '0 14px', borderRadius: 11, background: 'var(--panel2)', border: '1px solid var(--control-line)', color: '#8b93a7' }}>
          <Icon name="search" size={17} />
          <input
            aria-label="Rechercher dans la bibliothèque"
            placeholder="Rechercher dans la bibliothèque"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)' }}
          />
        </label>
        <FiltersButton items={searched} facets={FACETS} sel={sel} onChange={setSel} />
        <Select
          prefix="Trier par"
          ariaLabel="Trier les jeux"
          width={290}
          value={sort}
          onChange={(v) => {
            setSort(v)
            setDir(1)
          }}
          options={[
            { value: 'recent', label: 'Joués récemment' },
            { value: 'az', label: 'Nom (A → Z)' },
            { value: 'time', label: 'Temps de jeu' },
            { value: 'size', label: 'Poids' },
            { value: 'added', label: 'Ajout le plus récent' },
            { value: 'platform', label: 'Plateforme' }
          ]}
        />
        <button className="btn lottery-btn" onClick={() => setLottery(true)} title="Tirer un jeu au sort">
          <Icon name="dice" size={17} /> Au hasard
        </button>
        <div className="view-switch" role="radiogroup" aria-label="Affichage">
          {(
            [
              ['grid', 'grid', 'Grille de jaquettes'],
              ['list', 'list', 'Liste'],
              ['banners', 'banners', 'Bannières']
            ] as const
          ).map(([v, icon, label]) => (
            <button
              key={v}
              role="radio"
              aria-checked={view === v}
              aria-label={label}
              title={label}
              className={view === v ? 'on' : ''}
              onClick={() => run(window.api.updateSettings({ libraryView: v }))}
            >
              <Icon name={icon} size={18} />
            </button>
          ))}
        </div>
      </div>

      <ActiveFilters facets={FACETS} sel={sel} onChange={setSel} shown={`${list.length} jeu${list.length > 1 ? 'x' : ''} affiché${list.length > 1 ? 's' : ''}`} />

      {list.length ? (
        <div className="lib-body">
          <div className="grow">
            {view === 'list' ? (
              <ListView games={list} sort={sort} dir={dir} onSort={sortBy} />
            ) : view === 'banners' ? (
              <BannerView games={list} />
            ) : (
              <div className="grid">
                {list.map((g) => (
                  <GameTile key={g.id} game={g} maxPlaytime={maxPlaytime} letter={firsts.has(g.id) ? letterOf(g) : undefined} />
                ))}
              </div>
            )}
          </div>
          {list.length > 12 && <AzRail available={letters} onPick={pickLetter} />}
        </div>
      ) : (
        <div className="empty">
          <strong>{games.length ? 'Aucun jeu ne correspond' : collection ? 'Cette collection est vide' : 'Aucun jeu pour le moment'}</strong>
          <span>
            {games.length
              ? 'Change de filtre ou de recherche.'
              : collection
                ? 'Choisis les jeux à ranger dans cette collection.'
                : 'Ajoute un Dossier de bibliothèque dans Paramètres.'}
          </span>
          {!games.length && collection && (
            <button className="btn btn-primary" onClick={() => setPicking(true)}>
              <Icon name="plus" size={16} /> Ajouter des jeux
            </button>
          )}
        </div>
      )}
      {/* Jeux Steam possédés mais pas installés : seulement sans filtre de genre, mode, thème ou état (ils n'en ont pas). */}
      {!collection && (!sel.platform?.length || sel.platform.includes('Steam')) && !['genre', 'mode', 'theme', 'state'].some((k) => sel[k]?.length) && <SteamOwnedSection term={term} view={view} />}
      {picking && collection && <CollectionGamesPicker collectionId={collection.id} onClose={() => setPicking(false)} />}
      {lottery && (
        <Lottery
          pools={lotteryPools(list, games, collection ? 'Cette collection' : term || Object.values(sel).some((v) => v?.length) ? 'Selon tes filtres' : 'Toute la bibliothèque')}
          onClose={() => setLottery(false)}
          actions={(w) => (
            <>
              {/* Le clic lance le jeu (PlayButton) puis ferme la loterie. */}
              {state.games.some((g) => g.id === w.id) && (
                <span onClickCapture={() => setLottery(false)}>
                  <PlayButton game={state.games.find((g) => g.id === w.id)!} />
                </span>
              )}
              <button
                className="btn"
                onClick={() => {
                  setLottery(false)
                  go({ page: 'game', id: w.id })
                }}
              >
                Voir la fiche
              </button>
            </>
          )}
        />
      )}
    </div>
  )
}

const lotteryEntry = (g: Game): LotteryEntry => ({
  id: g.id,
  title: displayName(g),
  cover: visual(g, 'cover'),
  fallback: heroOf(g),
  meta: [g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Jamais joué', g.platform ? PLATFORM_NAMES[g.platform] : undefined].filter(Boolean).join(' · ')
})

/** Tirages proposés : la vue affichée, puis des raccourcis (jamais joués, commencés, favoris). Les Jeux introuvables en sont exclus. */
function lotteryPools(shown: Game[], all: Game[], shownLabel: string): LotteryPool[] {
  const ok = all.filter((g) => !g.missing)
  return [
    { key: 'shown', label: shownLabel, entries: shown.filter((g) => !g.missing).map(lotteryEntry) },
    { key: 'never', label: 'Jamais joués', entries: ok.filter((g) => !g.playtimeSec).map(lotteryEntry) },
    { key: 'started', label: 'Commencés, pas finis', entries: ok.filter((g) => g.playtimeSec > 0 && !g.finished).map(lotteryEntry) },
    { key: 'fav', label: 'Favoris', entries: ok.filter((g) => g.favorite).map(lotteryEntry) }
  ]
}
