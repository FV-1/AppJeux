import { useMemo, useState, type ReactNode } from 'react'
import { normalizeGenres } from '@shared/genres'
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
  const recent = played.slice(1, 9)
  const recentKey = recent.map((g) => g.id).join()
  const favorites = games.filter((g) => g.favorite)
  const [pickOffset, setPickOffset] = useState(0)
  // Un jeu n'apparaît qu'une fois sur la page : bannière, Joués récemment, Suggestion du jour, À finir, puis Ajoutés récemment.
  const rows = useMemo(() => {
    const shown = new Set([featured, ...recent].filter((g): g is Game => !!g).map((g) => g.id))
    const fresh = (list: Game[]) => list.filter((g) => !shown.has(g.id))
    const finishAll = fresh(toFinish(games, state.collections))
    const never = fresh(games.filter((g) => !g.playtimeSec && !g.missing).sort((a, b) => b.addedAt - a.addedAt))
    const pick = dailyPick([...new Set([...finishAll, ...never])], games.length, pickOffset)
    if (pick) shown.add(pick.id)
    const finish = fresh(finishAll).slice(0, 14)
    for (const g of finish) shown.add(g.id)
    const added = fresh([...games].sort((a, b) => b.addedAt - a.addedAt)).slice(0, 14)
    return { pick, finish, added }
    // `recent` est recalculé à chaque rendu : sa liste d'identifiants (recentKey) suffit.
  }, [games, state.collections, featured?.id, recentKey, pickOffset])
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

      {recent.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="sec-head">
            <h2 className="sec">Joués récemment</h2>
            <SeeAll onClick={() => go({ page: 'library', sort: 'recent', sel: {} })} />
          </div>
          <div className="caps one-row">
            {recent.map((g) => (
              <RecentCap key={g.id} game={g} />
            ))}
          </div>
        </section>
      )}

      {rows.pick && <DailyPick game={rows.pick} onNext={() => setPickOffset((o) => o + 1)} />}

      <Strip title="À finir" hint="Les plus proches de la fin d'abord, d'après les durées moyennes IGDB">
        {rows.finish.map((g) => (
          <GameTile key={g.id} game={g} meta={remainingText(g)} />
        ))}
      </Strip>

      {/* Les jeux jamais lancés y sont signalés : plus besoin d'une rangée à part, qui montrait presque les mêmes jeux. */}
      <Strip title="Ajoutés récemment" onMore={() => go({ page: 'library', sort: 'added', sel: {} })}>
        {rows.added.map((g) => (
          <GameTile key={g.id} game={g} meta={!g.playtimeSec && !g.missing ? 'Jamais lancé' : `Ajouté ${ago(g.addedAt).toLowerCase()}`} />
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

/** Le même jeu toute la journée, choisi parmi les jeux à finir et jamais lancés ; « Autre idée » passe au suivant. */
function dailyPick(pool: Game[], libSize: number, offset: number): Game | undefined {
  if (pool.length < 2 || libSize < 4) return undefined
  const day = Math.floor(Date.now() / 86_400_000)
  return pool[(day * 7 + offset) % pool.length]
}

function DailyPick({ game: g, onNext }: { game: Game; onNext: () => void }) {
  const { go } = useApp()
  const img = heroOf(g)
  const reason = g.playtimeSec ? `Tu l'as commencé · ${remainingText(g)}` : `Jamais lancé · ajouté ${ago(g.addedAt).toLowerCase()}`
  const open = () => go({ page: 'game', id: g.id })
  return (
    <section className="daily fade-in" key={g.id} data-id={g.id} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {img && <img decoding="async" className="daily-img" src={img} alt="" />}
      <div className="daily-fade" />
      {/* Toute l'image ouvre la fiche, comme le titre : pas de bouton « Voir la fiche » en plus. */}
      <button className="daily-open" tabIndex={-1} aria-hidden="true" onClick={open} />
      <div className="daily-in">
        <span className="kicker">Suggestion du jour</span>
        <h2>
          <button className="daily-title" onClick={open}>
            {displayName(g)}
          </button>
        </h2>
        <span className="muted">{reason}</span>
        {g.fiche?.genres.length ? <span className="dim">{normalizeGenres(g.fiche.genres).slice(0, 3).join(', ')}</span> : null}
        <div className="row" style={{ marginTop: 6 }}>
          <PlayButton game={g} />
          <button className="btn btn-ghost btn-hero" onClick={onNext}>
            <Icon name="refresh" size={16} /> Autre idée
          </button>
        </div>
      </div>
    </section>
  )
}
