import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { PLATFORM_NAMES, STATUS_NAMES, type Game, type GameStatus } from '@shared/types'
import { releaseKey } from '@shared/dates'
import { useApp } from '../lib/app'
import { displayName, size } from '../lib/format'
import { GameTile, PlayButton } from '../components/common'
import { Lottery } from '../components/Lottery'
import { lotteryPools } from '../lib/lottery'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { ActiveFilters, activeCount, FiltersButton, passes, type Selection } from '../components/Filters'
import { AzRail, BannerView, firstOfLetter, letterOf, ListView, type Sort } from '../components/LibraryViews'
import { CollectionGamesPicker } from '../components/CollectionMenu'
import { SteamOwnedSection } from '../components/SteamOwned'
import { confirmAction } from '../components/Dialog'
import { FACETS, LOCAL_FACETS, matchesSearch } from '../lib/libraryFacets'
import { STATUS_ORDER } from '../components/GameStatus'
import { removeWithUndo } from '../lib/remove'

/** Tri, sens, filtres et recherche de chaque vue (Bibliothèque, chaque Collection), gardés pendant la session. */
const memory = new Map<string, { sort: Sort; dir: 1 | -1; sel: Selection; q: string }>()

const sameSel = (a: Selection, b: Selection) =>
  JSON.stringify(Object.entries(a).filter(([, v]) => v.length).sort()) === JSON.stringify(Object.entries(b).filter(([, v]) => v.length).sort())

export function Library({ query, collectionId }: { query?: string; collectionId?: string }) {
  const { state, go, run, toast } = useApp()
  const collection = collectionId ? state.collections.find((c) => c.id === collectionId) : undefined
  const smart = !!collection?.rules
  const key = collectionId ?? 'all'
  const saved = memory.get(key)
  const [q, setQ] = useState(query ?? saved?.q ?? (smart ? collection!.rules!.q ?? '' : ''))
  const [sel, setSel] = useState<Selection>(saved?.sel ?? (smart ? (collection!.rules!.sel as Selection) : {}))
  const [sort, setSort] = useState<Sort>(saved?.sort ?? 'recent')
  // 1 : ordre naturel du critère (A → Z, plus joué d'abord…) ; -1 : inversé.
  const [dir, setDir] = useState<1 | -1>(saved?.dir ?? 1)
  const [jumpTo, setJumpTo] = useState<string | null>(null)
  const view = state.settings.libraryView
  const [renaming, setRenaming] = useState(false)
  const [picking, setPicking] = useState(false)
  const [lottery, setLottery] = useState(false)
  // Sélection multiple : Ctrl-clic sur un jeu, ou mode « Sélectionner » où chaque clic coche.
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (query !== undefined) setQ(query)
  }, [query])
  useEffect(() => {
    memory.set(key, { sort, dir, sel, q })
  }, [key, sort, dir, sel, q])

  // Collection automatique : tous les jeux passent par ses règles (les filtres affichés) ; sinon ceux qu'elle porte.
  const games = useMemo(
    () => (collectionId && !smart ? state.games.filter((g) => g.collectionIds?.includes(collectionId)) : state.games),
    [state.games, collectionId, smart]
  )

  // La frappe reste fluide : la grille filtrée suit dès que le navigateur a le temps.
  const term = useDeferredValue(q).trim().toLowerCase()
  const searched = useMemo(() => games.filter((g) => matchesSearch(g, term, state.collections)), [games, term, state.collections])

  const list = useMemo(() => {
    const l = searched.filter((g) => passes(g, FACETS, sel))
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      recent: (a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.addedAt - a.addedAt,
      az: (a, b) => displayName(a).localeCompare(displayName(b), 'fr'),
      time: (a, b) => b.playtimeSec - a.playtimeSec,
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      added: (a, b) => b.addedAt - a.addedAt,
      rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || displayName(a).localeCompare(displayName(b), 'fr'),
      release: (a, b) => releaseKey(b.fiche?.releaseDate) - releaseKey(a.fiche?.releaseDate),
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

  const sortBy = (k: Sort) => {
    if (k === sort) setDir((d) => (d === 1 ? -1 : 1))
    else {
      setSort(k)
      setDir(1)
    }
  }

  const firsts = useMemo(() => firstOfLetter(list), [list])
  const totalBytes = list.reduce((a, g) => a + (g.sizeBytes ?? 0), 0)

  // Sélection : Ctrl-clic (ou clic en mode Sélectionner) sur un jeu le coche au lieu d'ouvrir sa Fiche.
  const lastPicked = useRef<string | null>(null)
  const onPickCapture = (e: MouseEvent) => {
    if (!selecting && !e.ctrlKey && !e.metaKey && !(e.shiftKey && picked.size)) return
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')
    if (!el?.dataset.id) return
    e.preventDefault()
    e.stopPropagation()
    const id = el.dataset.id
    setPicked((p) => {
      const next = new Set(p)
      // Maj-clic : toute la plage depuis le dernier jeu coché.
      if (e.shiftKey && lastPicked.current) {
        const a = list.findIndex((g) => g.id === lastPicked.current)
        const b = list.findIndex((g) => g.id === id)
        if (a >= 0 && b >= 0) for (const g of list.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(g.id)
      } else if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    lastPicked.current = id
    setSelecting(true)
  }
  const clearPicked = () => {
    setPicked(new Set())
    setSelecting(false)
  }
  useEffect(() => {
    if (!selecting) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && clearPicked()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [selecting])
  // Jeux cochés qui ne sont plus affichés (filtre, retrait) : décochés.
  const pickedShown = useMemo(() => list.filter((g) => picked.has(g.id)), [list, picked])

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

  const rulesChanged = smart && (!sameSel(sel, collection!.rules!.sel as Selection) || q.trim() !== (collection!.rules!.q ?? ''))
  const filtered = activeCount(sel) > 0 || !!term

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
            <h1>
              {collection ? collection.name : 'Bibliothèque'}
              {smart && (
                <span className="pill" style={{ marginLeft: 12, verticalAlign: 'middle', fontSize: 12 }} title="Ses jeux sont ceux qui passent ses filtres">
                  <Icon name="sliders" size={12} /> Automatique
                </span>
              )}
            </h1>
          )}
          <div className="sub">
            {list.length} jeu{list.length > 1 ? 'x' : ''} · {size(totalBytes)}
            {collection
              ? smart
                ? ' · Collection automatique'
                : ' · Collection'
              : ` · ${state.settings.libraryFolders.length} Dossier${state.settings.libraryFolders.length > 1 ? 's' : ''} de bibliothèque`}
          </div>
        </div>
        {collection ? (
          <div className="row wrap">
            {smart ? (
              rulesChanged && (
                <button
                  className="btn btn-primary"
                  onClick={() => run(window.api.setCollectionRules(collection.id, { sel, q: q.trim() || undefined }), 'Règles de la collection enregistrées')}
                >
                  <Icon name="check" size={16} /> Enregistrer les règles
                </button>
              )
            ) : (
              <button className="btn btn-primary" onClick={() => setPicking(true)}>
                <Icon name="plus" size={16} /> Ajouter des jeux
              </button>
            )}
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
            {filtered && (
              <button
                className="btn"
                title="Une collection qui garde ces filtres et se remplit toute seule"
                onClick={async () => {
                  // Nom tiré des filtres ; « Renommer » sur la page de la collection pour le changer.
                  const label = suggestName(sel, q)
                  const id = await run(window.api.createCollection(label, { sel, q: q.trim() || undefined }), `Collection « ${label} » créée`)
                  if (id) go({ page: 'library', collectionId: id })
                }}
              >
                <Icon name="plus" size={16} /> Collection automatique
              </button>
            )}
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

      <div className="lib-toolbar">
        <label className="row search-field lib-search">
          <Icon name="search" size={17} />
          <input aria-label="Rechercher dans la bibliothèque" placeholder="Nom, genre, studio, collection, notes…" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && (
            <button className="search-clear" aria-label="Effacer la recherche" onClick={() => setQ('')}>
              <Icon name="x" size={14} />
            </button>
          )}
        </label>
        <FiltersButton items={searched} facets={FACETS} sel={sel} onChange={setSel} />
        <Select
          prefix="Trier par"
          ariaLabel="Trier les jeux"
          value={sort}
          onChange={(v) => {
            setSort(v)
            setDir(1)
          }}
          options={[
            { value: 'recent', label: 'Joués récemment' },
            { value: 'az', label: 'Nom (A → Z)' },
            { value: 'time', label: 'Temps de jeu' },
            { value: 'rating', label: 'Ma note' },
            { value: 'release', label: 'Date de sortie' },
            { value: 'size', label: 'Poids' },
            { value: 'added', label: 'Ajout le plus récent' },
            { value: 'platform', label: 'Plateforme' }
          ]}
        />
        <div className="lib-toolbar-end">
          <button className={'btn lottery-btn' + (selecting ? ' active' : '')} onClick={() => (selecting ? clearPicked() : setSelecting(true))} title="Choisir plusieurs jeux (ou Ctrl-clic sur un jeu)">
            <Icon name="check" size={17} /> <span className="hide-narrow">{selecting ? 'Terminer' : 'Sélectionner'}</span>
          </button>
          <button className="btn lottery-btn" onClick={() => setLottery(true)} title="Tirer un jeu au sort">
            <Icon name="dice" size={17} /> <span className="hide-narrow">Au hasard</span>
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
      </div>

      <ActiveFilters facets={FACETS} sel={sel} onChange={setSel} shown={`${list.length} jeu${list.length > 1 ? 'x' : ''} affiché${list.length > 1 ? 's' : ''}`} />

      {list.length ? (
        <div className={'lib-body' + (selecting ? ' selecting' : '')} onClickCapture={onPickCapture}>
          <div className="grow">
            {view === 'list' ? (
              <ListView games={list} sort={sort} dir={dir} onSort={sortBy} picked={picked} />
            ) : view === 'banners' ? (
              <BannerView games={list} picked={picked} />
            ) : (
              <div className="grid">
                {list.map((g) => (
                  <GameTile key={g.id} game={g} maxPlaytime={maxPlaytime} letter={firsts.has(g.id) ? letterOf(g) : undefined} selected={picked.has(g.id)} />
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
              ? smart
                ? 'Aucun jeu ne passe les règles de cette collection pour le moment.'
                : 'Change de filtre ou de recherche.'
              : collection
                ? 'Choisis les jeux à ranger dans cette collection.'
                : 'Ajoute un Dossier de bibliothèque dans Paramètres.'}
          </span>
          {!games.length && collection && !smart && (
            <button className="btn btn-primary" onClick={() => setPicking(true)}>
              <Icon name="plus" size={16} /> Ajouter des jeux
            </button>
          )}
        </div>
      )}
      {/* Jeux Steam possédés mais pas installés : seulement sans filtre propre aux jeux installés (ils n'en ont pas). */}
      {!collection && (!sel.platform?.length || sel.platform.includes('Steam')) && !LOCAL_FACETS.some((k) => sel[k]?.length) && <SteamOwnedSection term={term} view={view} />}
      {picking && collection && <CollectionGamesPicker collectionId={collection.id} onClose={() => setPicking(false)} />}
      {selecting && <SelectionBar ids={pickedShown.map((g) => g.id)} games={pickedShown} onAll={() => setPicked(new Set(list.map((g) => g.id)))} onClear={clearPicked} collectionId={collection && !smart ? collection.id : undefined} onToast={toast} />}
      {lottery && (
        <Lottery
          pools={lotteryPools(list, games, collection ? 'Cette collection' : filtered ? 'Selon tes filtres' : 'Toute la bibliothèque')}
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

/** Nom proposé pour une collection automatique, d'après ses filtres. */
function suggestName(sel: Selection, q: string): string {
  const values = Object.values(sel).flat()
  const parts = [...values.slice(0, 3), q.trim() ? `« ${q.trim()} »` : ''].filter(Boolean)
  return parts.join(' · ') || 'Ma sélection'
}

/** Barre d'actions de la sélection multiple. */
function SelectionBar({ ids, games, onAll, onClear, collectionId, onToast }: { ids: string[]; games: Game[]; onAll: () => void; onClear: () => void; collectionId?: string; onToast: ReturnType<typeof useApp>['toast'] }) {
  const { state, run } = useApp()
  const [menu, setMenu] = useState<'coll' | 'status' | null>(null)
  const n = ids.length
  const none = n === 0
  const allFav = n > 0 && games.every((g) => g.favorite)
  const manual = state.collections.filter((c) => !c.rules)
  const batch = (op: Parameters<typeof window.api.batchGames>[1], msg: string) => {
    setMenu(null)
    return run(window.api.batchGames(ids, op), msg)
  }
  return (
    <div className="selection-bar fade-in" role="toolbar" aria-label="Jeux sélectionnés">
      <b>
        {n} jeu{n > 1 ? 'x' : ''} sélectionné{n > 1 ? 's' : ''}
      </b>
      <button className="link" onClick={onAll}>
        Tout sélectionner
      </button>
      <span className="grow" />
      <button className="btn btn-sm" disabled={none} onClick={() => batch({ favorite: !allFav }, allFav ? 'Retirés des favoris' : 'Ajoutés aux favoris')}>
        <Icon name="heart" size={15} /> {allFav ? 'Retirer des favoris' : 'Favoris'}
      </button>
      <div className="sel-menu">
        <button className="btn btn-sm" disabled={none} onClick={() => setMenu(menu === 'status' ? null : 'status')}>
          Statut
        </button>
        {menu === 'status' && (
          <div className="menu up" role="menu">
            {STATUS_ORDER.map((s: GameStatus) => (
              <button key={s} role="menuitem" onClick={() => batch({ status: s }, `Statut : ${STATUS_NAMES[s]}`)}>
                <b>{STATUS_NAMES[s]}</b>
              </button>
            ))}
            <hr />
            <button role="menuitem" onClick={() => batch({ status: null }, 'Statut automatique')}>
              <b>Automatique</b>
            </button>
          </div>
        )}
      </div>
      <div className="sel-menu">
        <button className="btn btn-sm" disabled={none || !manual.length} onClick={() => setMenu(menu === 'coll' ? null : 'coll')} title={manual.length ? undefined : 'Crée d’abord une collection'}>
          <Icon name="list" size={15} /> Collection
        </button>
        {menu === 'coll' && (
          <div className="menu up" role="menu">
            {manual.map((c) => (
              <button key={c.id} role="menuitem" onClick={() => batch({ addCollection: c.id }, `Ajoutés à « ${c.name} »`)}>
                <b>{c.name}</b>
              </button>
            ))}
          </div>
        )}
      </div>
      {collectionId && (
        <button className="btn btn-sm" disabled={none} onClick={() => batch({ removeCollection: collectionId }, 'Retirés de la collection')}>
          Retirer de la collection
        </button>
      )}
      <button
        className="btn btn-sm btn-danger"
        disabled={none}
        onClick={async () => {
          if (!(await confirmAction({ title: 'Retirer de la bibliothèque', message: `Retirer ${n} jeu${n > 1 ? 'x' : ''} de la bibliothèque ?`, detail: 'Les fichiers des jeux ne sont pas supprimés. Tu peux annuler pendant quelques secondes.', confirm: 'Retirer', tone: 'danger' }))) return
          await removeWithUndo(ids, run, onToast)
          onClear()
        }}
      >
        <Icon name="trash" size={15} /> Retirer
      </button>
      <button className="btn btn-sm" onClick={onClear} aria-label="Annuler la sélection">
        <Icon name="x" size={15} />
      </button>
    </div>
  )
}
