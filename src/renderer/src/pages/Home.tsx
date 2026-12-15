import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { normalizeGenres } from '@shared/genres'
import { Lottery } from '../components/Lottery'
import { lotteryPools } from '../lib/lottery'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { remainingText, toFinish } from '../lib/finish'
import { ago, displayName, hue, playtime, size } from '../lib/format'
import { GameTile, Logo, PlayButton } from '../components/common'
import { Icon } from '../components/Icon'
import { heroOf, useHero } from '../lib/visual'

export function Home() {
  const { state, go, run } = useApp()
  const games = state.games
  const played = [...games].filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
  const featured = played[0] ?? [...games].sort((a, b) => b.addedAt - a.addedAt)[0]
  const totalSec = games.reduce((a, g) => a + g.playtimeSec, 0)
  const totalBytes = games.reduce((a, g) => a + (g.sizeBytes ?? 0), 0)
  const favorites = games.filter((g) => g.favorite)
  const finish = useMemo(() => toFinish(games, state.collections).filter((g) => g.id !== featured?.id), [games, state.collections, featured?.id])
  const never = useMemo(() => games.filter((g) => !g.playtimeSec && !g.missing).sort((a, b) => b.addedAt - a.addedAt), [games])
  const recentlyAdded = useMemo(() => [...games].sort((a, b) => b.addedAt - a.addedAt).slice(0, 14), [games])
  const heroSrc = useHero(featured, true)

  if (!featured)
    return (
      <div className="page page-narrow">
        <div className="empty" style={{ padding: '80px 24px' }}>
          <strong>Ta bibliothèque est vide</strong>
          <span>Ajoute le dossier où sont installés tes jeux : AppJeux y repère chaque jeu et te propose de le valider.</span>
          <div className="row wrap" style={{ justifyContent: 'center', marginTop: 8 }}>
            <button className="btn btn-primary" onClick={() => run(window.api.addLibraryFolder())}>
              <Icon name="folder" size={16} /> Ajouter un dossier de bibliothèque
            </button>
            <button
              className="btn"
              onClick={async () => {
                const id = await run(window.api.addGameManually())
                if (id) go({ page: 'game', id })
              }}
            >
              Ajouter un jeu manuellement
            </button>
          </div>
        </div>
      </div>
    )

  return (
    <div className="page">
      <section className="hero fade-in" aria-label={displayName(featured)} style={{ ['--h' as string]: hue(displayName(featured)) }}>
        {heroSrc && <img decoding="async" className="hero-img" src={heroSrc} alt="" />}
        <div className="hero-fade" />
        <div className="hero-content">
          <span className="kicker">
            {featured.lastPlayedAt ? `Reprendre · ${ago(featured.lastPlayedAt).toLowerCase()}` : 'Ajouté récemment'}
          </span>
          <Logo game={featured} />
          {featured.fiche?.summary && <p>{featured.fiche.summary}</p>}
          <div className="row wrap">
            <PlayButton game={featured} />
            <button className="btn btn-ghost btn-hero" onClick={() => go({ page: 'game', id: featured.id })}>
              Voir la fiche
            </button>
            <div className="row" style={{ gap: 28, marginLeft: 16 }}>
              <div className="stat">
                <span className="label-up">Temps de jeu</span>
                <b>{playtime(featured.playtimeSec)}</b>
              </div>
              <div className="stat">
                <span className="label-up">Poids</span>
                <b>{size(featured.sizeBytes)}</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      {played.length > 1 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="row between">
            <h2 className="sec">Joués récemment</h2>
            <button className="btn btn-sm" onClick={() => go({ page: 'library' })}>
              Toute la bibliothèque
            </button>
          </div>
          <div className="caps one-row">
            {played.slice(1, 9).map((g) => (
              <button key={g.id} className="cap" onClick={() => go({ page: 'game', id: g.id })}>
                <div className="cap-img" style={{ ['--h' as string]: hue(displayName(g)) }}>
                  {heroOf(g) && <img decoding="async" src={heroOf(g)} alt="" loading="lazy" />}
                </div>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span className="tile-name">{displayName(g)}</span>
                  <span className="tile-meta">
                    {ago(g.lastPlayedAt)} · {playtime(g.playtimeSec)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <DailyPick games={games} finish={finish} never={never} />

      <Strip title="À finir" hint="Les plus proches de la fin d'abord, d'après les durées moyennes IGDB">
        {finish.slice(0, 14).map((g) => (
          <GameTile key={g.id} game={g} meta={remainingText(g)} />
        ))}
      </Strip>

      <Strip title="Jamais lancés" hint={`${never.length} jeu${never.length > 1 ? 'x' : ''} qui t'attendent`}>
        {never.slice(0, 14).map((g) => (
          <GameTile key={g.id} game={g} meta={`Ajouté ${ago(g.addedAt).toLowerCase()}`} />
        ))}
      </Strip>

      <Strip title="Ajoutés récemment">
        {recentlyAdded.map((g) => (
          <GameTile key={g.id} game={g} meta={`Ajouté ${ago(g.addedAt).toLowerCase()}`} />
        ))}
      </Strip>

      <Strip title="Favoris">
        {favorites.map((g) => (
          <GameTile key={g.id} game={g} />
        ))}
      </Strip>

      <section className="strip-sec" aria-label="Ta bibliothèque en chiffres">
        <div className="row between">
          <h2 className="sec">En chiffres</h2>
          <button className="btn btn-sm" onClick={() => go({ page: 'stats' })}>
            <Icon name="chart" size={16} /> Statistiques
          </button>
        </div>
        <div className="tiles">
          <div className="kpi">
            <span>Jeux</span>
            <b>{games.length}</b>
          </div>
          <div className="kpi">
            <span>Temps de jeu total</span>
            <b>{playtime(totalSec)}</b>
            {/* Les Statistiques comptent une année, et seulement les parties suivies par AppJeux : on dit d'où vient ce total. */}
            <small>{state.settings.countSteamPlaytime !== false ? 'Depuis toujours, temps Steam compris' : 'Depuis toujours'}</small>
          </div>
          <button className="kpi kpi-link" onClick={() => go({ page: 'storage' })}>
            <span>
              Espace disque <Icon name="forward" size={14} />
            </span>
            <b>{size(totalBytes)}</b>
          </button>
          {state.candidates.length > 0 && (
            <button className="kpi kpi-link" onClick={() => go({ page: 'validate' })}>
              <span>
                À valider <Icon name="forward" size={14} />
              </span>
              <b>{state.candidates.length}</b>
            </button>
          )}
        </div>
      </section>
    </div>
  )
}

/** Une rangée de jaquettes qui défile horizontalement ; rien si elle est vide. Sans barre de défilement :
 * deux flèches dans l'en-tête, actives seulement s'il reste des jeux de ce côté (molette et glisser marchent aussi). */
function Strip({ title, hint, children }: { title: string; hint?: string; children: ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setEdges({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 })
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [children.length])
  if (!children.length) return null
  const page = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' })
  return (
    <section className="strip-sec">
      <div className="row" style={{ gap: 14, alignItems: 'baseline' }}>
        <h2 className="sec">{title}</h2>
        {hint && <span className="muted" style={{ fontSize: 13 }}>{hint}</span>}
        {!(edges.start && edges.end) && (
          <span className="strip-nav">
            <button className="btn btn-sm btn-square" aria-label="Jeux précédents" disabled={edges.start} onClick={() => page(-1)}>
              <Icon name="back" size={16} />
            </button>
            <button className="btn btn-sm btn-square" aria-label="Jeux suivants" disabled={edges.end} onClick={() => page(1)}>
              <Icon name="forward" size={16} />
            </button>
          </span>
        )}
      </div>
      <div ref={ref} className={'strip' + (edges.end ? '' : ' more-right') + (edges.start ? '' : ' more-left')}>
        {children}
      </div>
    </section>
  )
}

/** Le même jeu toute la journée, choisi parmi les jeux à finir et jamais lancés. */
function DailyPick({ games, finish, never }: { games: Game[]; finish: Game[]; never: Game[] }) {
  const { state, go } = useApp()
  const [offset, setOffset] = useState(0)
  const [lottery, setLottery] = useState(false)
  const pool = useMemo(() => {
    const ids = new Set<string>()
    return [...finish, ...never].filter((g) => !ids.has(g.id) && ids.add(g.id))
  }, [finish, never])
  if (pool.length < 2 || games.length < 4) return null
  const day = Math.floor(Date.now() / 86_400_000)
  const g = pool[(day * 7 + offset) % pool.length]
  const img = heroOf(g)
  const reason = g.playtimeSec ? `Tu l'as commencé · ${remainingText(g)}` : `Jamais lancé · ajouté ${ago(g.addedAt).toLowerCase()}`
  return (
    <section className="daily fade-in" key={g.id} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {img && <img decoding="async" className="daily-img" src={img} alt="" />}
      <div className="daily-fade" />
      <div className="daily-in">
        <span className="kicker">Suggestion du jour</span>
        <h2>{displayName(g)}</h2>
        <span className="muted">{reason}</span>
        {g.fiche?.genres.length ? <span className="dim">{normalizeGenres(g.fiche.genres).slice(0, 3).join(', ')}</span> : null}
        <div className="row" style={{ marginTop: 6 }}>
          <PlayButton game={g} />
          <button className="btn btn-ghost btn-hero" onClick={() => go({ page: 'game', id: g.id })}>
            Voir la fiche
          </button>
          <button className="btn btn-ghost btn-hero" onClick={() => setOffset((o) => o + 1)}>
            <Icon name="refresh" size={16} /> Autre idée
          </button>
          <button className="btn btn-ghost btn-hero" onClick={() => setLottery(true)}>
            <Icon name="dice" size={16} /> Au hasard
          </button>
        </div>
      </div>
      {lottery && (
        <Lottery
          pools={lotteryPools(pool, games, 'À finir et jamais lancés')}
          onClose={() => setLottery(false)}
          actions={(w) => (
            <>
              {state.games.some((x) => x.id === w.id) && (
                <span onClickCapture={() => setLottery(false)}>
                  <PlayButton game={state.games.find((x) => x.id === w.id)!} />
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
    </section>
  )
}
