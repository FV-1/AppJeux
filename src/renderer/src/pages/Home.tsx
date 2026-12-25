import { useMemo, useState, type ReactNode } from 'react'
import { normalizeGenres } from '@shared/genres'
import { Lottery } from '../components/Lottery'
import { lotteryPools } from '../lib/lottery'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { remainingText, toFinish } from '../lib/finish'
import { ago, displayName, hue, playtime, size } from '../lib/format'
import { GameTile, Logo, PlayButton } from '../components/common'
import { StatusQuestion } from '../components/StatusQuestion'
import { Icon } from '../components/Icon'
import { ScrollRow, SeeAll } from '../components/ScrollRow'
import { heroOf, useBrightHero, useHero } from '../lib/visual'
import { useAmbianceFocus } from '../lib/ambiance'
import { bannerLine } from '../lib/description'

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
  const ambiance = useAmbianceFocus(featured?.id)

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
    <div className="page home-page" {...ambiance}>
      <section className="hero fade-in" aria-label={displayName(featured)} style={{ ['--h' as string]: hue(displayName(featured)) }}>
        {heroSrc && <img decoding="async" className="hero-img" src={heroSrc} alt="" />}
        <div className="hero-fade" />
        <div className="hero-content">
          <span className="kicker">
            {featured.lastPlayedAt ? `Reprendre · ${ago(featured.lastPlayedAt).toLowerCase()}` : 'Ajouté récemment'}
          </span>
          <Logo game={featured} />
          {featured.fiche?.summary && <p>{bannerLine(featured.fiche.summary)}</p>}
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

      <StatusQuestion games={games} />

      {played.length > 1 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="sec-head">
            <h2 className="sec">Joués récemment</h2>
            <SeeAll onClick={() => go({ page: 'library', sort: 'recent', sel: {} })} />
          </div>
          <div className="caps one-row">
            {played.slice(1, 9).map((g) => (
              <RecentCap key={g.id} game={g} />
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

      <Strip title="Jamais lancés" hint={`${never.length} jeu${never.length > 1 ? 'x' : ''} qui t'attendent`} onMore={() => go({ page: 'library', sort: 'added', sel: { last: ['Jamais'] } })}>
        {never.slice(0, 14).map((g) => (
          <GameTile key={g.id} game={g} meta={`Ajouté ${ago(g.addedAt).toLowerCase()}`} />
        ))}
      </Strip>

      <Strip title="Ajoutés récemment" onMore={() => go({ page: 'library', sort: 'added', sel: {} })}>
        {recentlyAdded.map((g) => (
          <GameTile key={g.id} game={g} meta={`Ajouté ${ago(g.addedAt).toLowerCase()}`} />
        ))}
      </Strip>

      {/* Sous 3 jeux, une rangée presque vide déséquilibre la page : les favoris restent dans la Bibliothèque. */}
      {favorites.length >= 3 && (
        <Strip title="Favoris" onMore={() => go({ page: 'library', sort: 'recent', sel: { state: ['Favoris'] } })}>
          {favorites.map((g) => (
            <GameTile key={g.id} game={g} />
          ))}
        </Strip>
      )}

      <section className="strip-sec" aria-label="Ta bibliothèque en chiffres">
        <div className="sec-head">
          <h2 className="sec">En chiffres</h2>
          <SeeAll label="Statistiques" onClick={() => go({ page: 'stats' })} />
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

/** Une rangée de jaquettes qui défile horizontalement ; rien si elle est vide. Titre, indication et lien « Tout voir »
 * dans l'en-tête ; flèches sur les bords de la rangée, au survol (molette et glisser marchent aussi). */
function Strip({ title, hint, onMore, children }: { title: string; hint?: string; onMore?: () => void; children: ReactNode[] }) {
  if (!children.length) return null
  return (
    <section className="strip-sec">
      <div className="sec-head">
        <h2 className="sec">{title}</h2>
        {hint && <span className="muted" style={{ fontSize: 13 }}>{hint}</span>}
        {onMore && <SeeAll onClick={onMore} />}
      </div>
      <ScrollRow label="jeux">{children}</ScrollRow>
    </section>
  )
}

/** Carte de « Joués récemment » : bannière du jeu, ou sa capture la plus claire si la bannière est presque noire. */
function RecentCap({ game: g }: { game: Game }) {
  const { go } = useApp()
  const img = useBrightHero(g)
  return (
    <button className="cap" data-id={g.id} onClick={() => go({ page: 'game', id: g.id })}>
      <div className="cap-img" style={{ ['--h' as string]: hue(displayName(g)) }}>
        {img && <img decoding="async" src={img} alt="" loading="lazy" />}
      </div>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span className="tile-name">{displayName(g)}</span>
        <span className="tile-meta">
          {ago(g.lastPlayedAt)} · {playtime(g.playtimeSec)}
        </span>
      </span>
    </button>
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
    <section className="daily fade-in" key={g.id} data-id={g.id} style={{ ['--h' as string]: hue(displayName(g)) }}>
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
