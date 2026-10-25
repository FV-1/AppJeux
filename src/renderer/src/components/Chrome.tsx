import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, type Route } from '../lib/app'
import { displayName, playtime, size } from '../lib/format'
import { refreshDisks, useHardware } from './FicheParts'
import { Icon, type IconName } from './Icon'
import { collectionGames, matchesSearch } from '../lib/libraryFacets'
import { visual } from '../lib/visual'
import { Cover } from './common'

export function TitleBar() {
  const { state, go, back, forward, canBack, canForward, game, setBigPicture, run } = useApp()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const running = state.running ? game(state.running.gameId) : undefined

  // Recherche rapide : les jeux qui correspondent (nom d'abord, puis genres, studios, collections, notes).
  const term = q.trim().toLowerCase()
  const results = useMemo(() => {
    if (!term) return []
    const name = (n: string) => (n.startsWith(term) ? 0 : n.includes(term) ? 1 : 2)
    return state.games
      .filter((g) => matchesSearch(g, term, state.collections))
      .sort((a, b) => name(displayName(a).toLowerCase()) - name(displayName(b).toLowerCase()) || (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
      .slice(0, 7)
  }, [term, state.games, state.collections])
  useEffect(() => setActive(0), [term])

  const close = () => {
    setOpen(false)
    setQ('')
    input.current?.blur()
  }
  /** Entrée : ouvre la Fiche choisie ; Ctrl + Entrée : lance le jeu ; dernière ligne : tous les résultats. */
  const choose = (i: number, launch = false) => {
    const g = results[i]
    if (!g) {
      go({ page: 'library', query: q })
      close()
      return
    }
    if (launch && !g.missing && !state.running) void run(window.api.launch(g.id))
    else go({ page: 'game', id: g.id })
    close()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])


  return (
    <header className="titlebar">
      <button className="nav-btn" aria-label="Précédent" disabled={!canBack} onClick={back}>
        <Icon name="back" size={16} />
      </button>
      <button className="nav-btn" aria-label="Suivant" disabled={!canForward} onClick={forward}>
        <Icon name="forward" size={16} />
      </button>
      <div className="search-wrap">
        <label className="search">
          <Icon name="search" size={15} />
          <input
            ref={input}
            role="combobox"
            aria-expanded={open && !!term}
            aria-controls="quick-results"
            aria-activedescendant={open && term ? `quick-${active}` : undefined}
            aria-label="Rechercher un jeu"
            placeholder="Aller à un jeu…"
            value={q}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') close()
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((a) => Math.min(results.length, a + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((a) => Math.max(0, a - 1))
              } else if (e.key === 'Enter' && term) choose(active, e.ctrlKey)
            }}
          />
          <kbd>Ctrl K</kbd>
        </label>
        {open && term && (
          <div className="quick-results fade-in" id="quick-results" role="listbox" aria-label="Jeux trouvés">
            {results.map((g, i) => (
              <button
                key={g.id}
                id={`quick-${i}`}
                role="option"
                aria-selected={i === active}
                className={'quick-item' + (i === active ? ' on' : '')}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => choose(i, e.ctrlKey)}
              >
                <Cover src={visual(g, 'cover')} title={displayName(g)} missing={g.missing} />
                <span className="grow">
                  <b>{displayName(g)}</b>
                  <small className="muted">{g.playtimeSec ? playtime(g.playtimeSec) : 'Jamais joué'}</small>
                </span>
                {i === active && !g.missing && <kbd title="Ctrl + Entrée pour lancer">Ctrl ↵ Jouer</kbd>}
              </button>
            ))}
            <button
              id={`quick-${results.length}`}
              role="option"
              aria-selected={active === results.length}
              className={'quick-item all' + (active === results.length ? ' on' : '')}
              onMouseEnter={() => setActive(results.length)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(results.length)}
            >
              <Icon name="search" size={15} /> {results.length ? 'Tous les résultats' : 'Aucun jeu trouvé · chercher'} dans la bibliothèque pour « {q.trim()} »
            </button>
          </div>
        )}
      </div>
      {running && (
        <button className="running-pill" style={{ border: 0 }} onClick={() => go({ page: 'game', id: running.id })}>
          <span className="dot" /> {displayName(running)}
        </button>
      )}
      <button className="nav-btn bp-open" aria-label="Mode manette" title="Mode manette (plein écran)" onClick={() => setBigPicture(true)}>
        <Icon name="gamepad" size={18} />
      </button>
    </header>
  )
}

const NAV: { page: Route['page']; label: string; icon: IconName }[] = [
  { page: 'home', label: 'Accueil', icon: 'home' },
  { page: 'library', label: 'Bibliothèque', icon: 'grid' },
  { page: 'discover', label: 'Découvrir', icon: 'compass' },
  { page: 'downloads', label: 'Téléchargements', icon: 'download' },
  { page: 'stats', label: 'Statistiques', icon: 'chart' },
  // Affiché seulement quand des dossiers attendent une validation.
  { page: 'validate', label: 'À valider', icon: 'inbox' },
  { page: 'settings', label: 'Paramètres', icon: 'sliders' }
]

function Collections({ active }: { active?: string }) {
  const { state, go, run } = useApp()
  const [adding, setAdding] = useState(false)
  const count = (id: string) => {
    const c = state.collections.find((x) => x.id === id)
    return c ? collectionGames(c, state.games, state.collections).length : 0
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="row between" style={{ paddingRight: 6 }}>
        <span className="side-label" style={{ paddingBottom: 6 }}>
          Collections
        </span>
        <button className="nav-btn" style={{ width: 26, height: 26, border: 0, borderRadius: 7, background: 'transparent', color: 'var(--muted)', display: 'grid', placeItems: 'center' }} aria-label="Nouvelle collection" onClick={() => setAdding(true)}>
          <Icon name="plus" size={15} />
        </button>
      </div>
      {state.collections.map((c) => (
        <button
          key={c.id}
          className={'nav-item' + (active === c.id ? ' on' : '')}
          style={{ padding: '8px 12px', fontSize: 13.5 }}
          onClick={() => go({ page: 'library', collectionId: c.id })}
        >
          <span className="grow" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {c.name}
          </span>
          {c.rules && (
            <span className="dim" title="Collection automatique" style={{ display: 'grid' }}>
              <Icon name="sliders" size={12} />
            </span>
          )}
          <span className="dim" style={{ fontWeight: 600 }}>
            {count(c.id)}
          </span>
        </button>
      ))}
      {!state.collections.length && !adding && (
        <span className="dim" style={{ padding: '0 12px', fontSize: 12.5 }}>
          Ex. « Coop », « À finir »
        </span>
      )}
      {adding && (
        <form
          style={{ padding: '2px 4px' }}
          onSubmit={async (e) => {
            e.preventDefault()
            const name = String(new FormData(e.currentTarget).get('name') ?? '')
            setAdding(false)
            if (!name.trim()) return
            const id = await run(window.api.createCollection(name))
            if (id) go({ page: 'library', collectionId: id })
          }}
        >
          <input
            name="name"
            className="input"
            autoFocus
            placeholder="Nom de la collection"
            style={{ height: 36, fontSize: 13 }}
            onBlur={(e) => (e.currentTarget.value.trim() ? e.currentTarget.form?.requestSubmit() : setAdding(false))}
            onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
          />
        </form>
      )}
    </div>
  )
}

export function Sidebar() {
  const { state, route, go, run } = useApp()
  // Fenêtre étroite (moins de 1100 px) : la barre latérale se replie d'elle-même pour laisser la place au contenu.
  const narrow = useNarrow(1100)
  const collapsed = state.settings.sidebarCollapsed || narrow
  const hw = useHardware()

  const activeCollection = route.page === 'library' ? route.collectionId : undefined
  const active = activeCollection
    ? 'collection'
    : route.page === 'game' || route.page === 'steamGame'
      ? 'library'
      : route.page === 'discoverGame'
        ? 'discover'
        : route.page
  const libBytes = state.games.reduce((a, g) => a + (g.sizeBytes ?? 0), 0)
  // Jeu ajouté, retiré ou dont le Poids change (extraction, désinstallation) : l'espace libre est relu.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const t = setTimeout(() => void refreshDisks().catch(() => undefined), 1500)
    return () => clearTimeout(t)
  }, [libBytes, state.games.length])
  const firstDrive = state.settings.libraryFolders[0]?.path.slice(0, 2).toUpperCase()
  const disk = hw?.disks.find((d) => d.mount.toUpperCase() === firstDrive) ?? hw?.disks[0]

  return (
    <nav className={'sidebar' + (collapsed ? ' collapsed' : '')} aria-label="Navigation principale">
      <div className="brand-row">
        <button className="brand" onClick={() => go({ page: 'home' })} title="Accueil">
          <span className="brand-mark">
            <Icon name="play" size={14} />
          </span>
          <span className="brand-name">AppJeux</span>
        </button>
        {/* Fenêtre étroite : repliée d'office, le bouton n'aurait pas d'effet. */}
        {!narrow && (
          <button
            className="collapse-btn"
            aria-label={collapsed ? 'Déplier la barre latérale' : 'Replier la barre latérale'}
            title={collapsed ? 'Déplier' : 'Replier'}
            onClick={() => run(window.api.updateSettings({ sidebarCollapsed: !collapsed }))}
          >
            <Icon name="panel" size={18} />
          </button>
        )}
      </div>
      <div className="nav">
        {NAV.filter((n) => n.page !== 'validate' || state.candidates.length > 0 || active === 'validate').map((n) => (
          <button
            key={n.page}
            className={'nav-item' + (active === n.page ? ' on' : '')}
            aria-current={active === n.page ? 'page' : undefined}
            onClick={() => go({ page: n.page } as Route)}
            title={collapsed ? n.label : undefined}
          >
            <Icon name={n.icon} size={20} />
            <span className="grow">{n.label}</span>
            {n.page === 'validate' && state.candidates.length > 0 && <span className="badge">{state.candidates.length}</span>}
          </button>
        ))}
      </div>
      {!collapsed && <Collections active={activeCollection} />}
      {disk && !collapsed && (
        <button className="disk" title="Gérer l'espace disque" onClick={() => go({ page: 'storage' })}>
          <div className="row between">
            <b>Disque {disk.mount}</b>
            <span className="muted">{disk.freeGb} Go libres</span>
          </div>
          <div className="bar">
            <i style={{ width: `${Math.round(((disk.totalGb - disk.freeGb) / Math.max(1, disk.totalGb)) * 100)}%` }} />
          </div>
          <span className="dim" style={{ color: '#8b93a7' }}>
            Bibliothèque : {size(libBytes)} · {state.games.length} jeu{state.games.length > 1 ? 'x' : ''}
          </span>
        </button>
      )}
      {!disk && !collapsed && state.games.length > 0 && <span className="dim">{playtime(state.games.reduce((a, g) => a + g.playtimeSec, 0))} de jeu</span>}
    </nav>
  )
}

/** La fenêtre est plus étroite que `width` (suivi en direct). */
function useNarrow(width: number): boolean {
  const query = `(max-width: ${width - 1}px)`
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return narrow
}
