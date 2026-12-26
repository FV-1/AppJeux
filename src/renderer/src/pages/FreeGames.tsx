// Jeux gratuits : jeux payants offerts en ce moment par les boutiques, et ceux annoncés pour bientôt.
import { useEffect, useMemo, useState } from 'react'
import { byUrgency, FREE_SOURCE_NAMES, isClaimable, isEnded, isUpcoming, offerTime, titleKey, type FreeGame } from '@shared/freeGames'
import { useApp } from '../lib/app'
import { ago, displayName } from '../lib/format'
import { useFreeGames, useNow } from '../lib/freeGames'
import { Icon } from '../components/Icon'

/** Boutique choisie et défilement, retrouvés en revenant d'une fiche. */
const remembered: { store: string | null; scroll: number } = { store: null, scroll: 0 }

export function FreeGamesPage() {
  const { state: app, run } = useApp()
  const free = useFreeGames()
  const now = useNow()
  const [store, setStore] = useState<string | null>(remembered.store)
  useEffect(() => {
    remembered.store = store
  }, [store])
  const loaded = !!free
  useEffect(() => {
    if (!loaded) return
    const main = document.querySelector('.main')
    const frame = requestAnimationFrame(() => main?.scrollTo({ top: remembered.scroll }))
    return () => {
      cancelAnimationFrame(frame)
      remembered.scroll = main?.scrollTop ?? 0
    }
  }, [loaded])
  // Marquées comme vues dès l'affichage, mais signalées « Nouveau » jusqu'à ce qu'on quitte la page.
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!free?.fresh.length) return
    setFresh((old) => new Set([...old, ...free.fresh]))
    void window.api.freeGamesSeen()
  }, [free?.fresh])

  const owned = useMemo(() => new Set([...app.games.map((g) => titleKey(displayName(g))), ...app.steam.games.map((g) => titleKey(g.name))]), [app.games, app.steam.games])
  const items = free?.items ?? []
  const current = items.filter((g) => isClaimable(g, now)).sort(byUrgency)
  const soon = items.filter((g) => isUpcoming(g, now) && !isEnded(g, now)).sort((a, b) => a.start! - b.start!)
  const stores = new Map<string, number>()
  for (const g of current) stores.set(g.store, (stores.get(g.store) ?? 0) + 1)
  // La boutique filtrée n'a plus d'offre : retour à toutes.
  const filter = store && stores.has(store) ? store : null
  const shown = filter ? current.filter((g) => g.store === filter) : current
  const card = (g: FreeGame) => <Offer key={g.id} g={g} now={now} fresh={fresh.has(g.id)} owned={!g.mystery && owned.has(titleKey(g.title))} />

  return (
    <div className="page free-page">
      <div className="page-head">
        <div>
          <h1>Jeux gratuits</h1>
          <div className="sub">
            Jeux payants offerts en ce moment, à garder pour toujours.
            {free?.checkedAt ? ` Vérifié : ${ago(free.checkedAt).toLowerCase()}.` : ''}
          </div>
        </div>
        <button className="btn" disabled={!free || free.busy} onClick={() => run(window.api.freeGamesRefresh())}>
          <Icon name="refresh" size={16} /> {free?.busy ? 'Vérification…' : 'Vérifier maintenant'}
        </button>
      </div>
      {!!free?.failed.length && !free.busy && (
        <p className="muted" role="status">
          Pas de réponse de {free.failed.map((s) => FREE_SOURCE_NAMES[s]).join(', ')} : ses dernières offres connues restent affichées.
        </p>
      )}
      {stores.size > 1 && (
        <div className="row wrap" role="group" aria-label="Boutiques" style={{ gap: 8 }}>
          <button className={'chip' + (filter ? '' : ' on')} aria-pressed={!filter} onClick={() => setStore(null)}>
            Toutes<span className="chip-count"> {current.length}</span>
          </button>
          {[...stores].map(([name, n]) => (
            <button key={name} className={'chip' + (filter === name ? ' on' : '')} aria-pressed={filter === name} onClick={() => setStore(name)}>
              {name}<span className="chip-count"> {n}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length ? (
        <div className="free-grid">{shown.map(card)}</div>
      ) : !free || (free.busy && !free.checkedAt) ? (
        <p className="muted">Recherche des jeux offerts…</p>
      ) : (
        <div className="empty">
          <strong>Aucun jeu offert trouvé</strong>
          <span>{free.checkedAt ? 'AppJeux revérifie toutes les 15 minutes.' : 'Vérifie ta connexion à Internet, puis réessaie.'}</span>
        </div>
      )}
      {soon.length > 0 && !filter && (
        <section className="strip-sec">
          <h2 className="sec">Bientôt gratuits</h2>
          <div className="free-grid">{soon.map(card)}</div>
        </section>
      )}
      <p className="free-credit">
        Sources : Epic Games, Steam et{' '}
        <button className="free-link" onClick={() => run(window.api.openExternal('https://www.gamerpower.com'))}>GamerPower.com</button>
      </p>
    </div>
  )
}

function Offer({ g, now, fresh, owned }: { g: FreeGame; now: number; fresh: boolean; owned: boolean }) {
  const { go, run } = useApp()
  const open = () => go({ page: 'freeGame', offer: g })
  const [failures, setFailures] = useState(0)
  const image = [g.image, g.imageFallback].filter(Boolean)[failures]
  const upcoming = isUpcoming(g, now)
  const ending = !upcoming && !g.endDayOnly && g.end !== undefined && g.end - now < 24 * 3600_000
  return (
    <article className="free-card" aria-label={g.title}>
      {/* L'image double le titre, qui sert au clavier et aux lecteurs d'écran. */}
      <div className={'free-img' + (g.mystery ? '' : ' free-open')} onClick={g.mystery ? undefined : open}>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFailures((n) => n + 1)} /> : <Icon name="gift" size={32} />}
      </div>
      <div className="free-body">
        {g.mystery ? <div className="free-title">{g.title}</div> : <button className="free-title free-open" title={g.title} onClick={open}>{g.title}</button>}
        <div className="free-meta">
          {g.store}
          {g.worth && <> · <s aria-label={`Prix habituel : ${g.worth}`}>{g.worth}</s></>}
          {g.key && ' · clé à activer'}
        </div>
        {(fresh || owned) && (
          <div className="row wrap" style={{ gap: 6 }}>
            {fresh && <span className="pill ok">Nouveau</span>}
            {owned && <span className="pill free-owned">Dans ta bibliothèque</span>}
          </div>
        )}
        <div className="free-foot">
          <span className={'free-time' + (ending ? ' ending' : '')}><Icon name="clock" size={14} /> {offerTime(g, now)}</span>
          <button className="btn btn-sm btn-soft" aria-label={`${upcoming ? 'Voir' : 'Récupérer'} ${g.title} sur ${g.store}`} onClick={() => run(window.api.openExternal(g.url))}>
            {upcoming ? 'Voir' : 'Récupérer'} <Icon name="external" size={14} />
          </button>
        </div>
      </div>
    </article>
  )
}
