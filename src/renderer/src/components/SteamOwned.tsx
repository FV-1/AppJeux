import { useMemo, useState } from 'react'
import type { Settings, SteamOwnedGame } from '@shared/types'
import { useApp } from '../lib/app'
import { ago, hue, playtime } from '../lib/format'
import { smartFilter } from '../lib/search'
import { Cover, PlatformIcon } from './common'
import { Icon } from './Icon'
import { hasSteamApi } from '@shared/relay'

const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
const art = (g: SteamOwnedGame) => ({
  cover: `${STEAM_CDN}/${g.appId}/library_600x900.jpg`,
  header: `${STEAM_CDN}/${g.appId}/header.jpg`,
  hero: `${STEAM_CDN}/${g.appId}/library_hero.jpg`,
  logo: `${STEAM_CDN}/${g.appId}/logo.png`
})
const meta = (g: SteamOwnedGame) => (g.playtimeMin ? playtime(g.playtimeMin * 60) : 'Jamais joué')

/**
 * Jeux Steam possédés absents de la Bibliothèque (non installés), d'après la clé Steam Web API. Ils suivent
 * la vue choisie (grille, liste, bannières) et ouvrent une page de jeu construite comme les autres.
 */
export function SteamOwnedSection({ term, view }: { term: string; view: Settings['libraryView'] }) {
  const { state, go, run } = useApp()
  const [open, setOpen] = useState(true)
  const steam = state.steam
  // Un jeu est déjà là s'il est importé de Steam ou si sa Fiche renvoie à la même page Steam.
  const installed = useMemo(() => {
    const ids = new Set<number>()
    for (const g of state.games) {
      if (g.platform === 'steam' && g.platformId) ids.add(Number(g.platformId))
      if (g.fiche?.steamAppId) ids.add(g.fiche.steamAppId)
    }
    return ids
  }, [state.games])
  const list = useMemo(
    () => smartFilter(steam.games.filter((g) => !installed.has(g.appId)), term, (g) => [g.name]),
    [steam.games, installed, term]
  )

  if (!hasSteamApi(state.settings))
    return (
      <div className="card steam-owned-hint">
        <PlatformIcon platform="steam" />
        <span className="grow">Affiche aussi tes jeux Steam non installés : ajoute ta clé Steam Web API (gratuite).</span>
        <button className="btn btn-sm" onClick={() => go({ page: 'settings', section: 'cles' })}>
          Paramètres
        </button>
      </div>
    )
  if (!list.length && !steam.error) return null

  return (
    <section className="steam-owned" aria-label="Jeux Steam non installés">
      <div className="row between">
        <button className="sec-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="chevron" size={18} className={open ? '' : 'rot-90'} />
          <h2 className="sec">Sur Steam, non installés</h2>
          <span className="muted">{list.length}</span>
        </button>
        <button className="btn btn-sm" disabled={steam.loading} onClick={() => run(window.api.refreshSteamLibrary())}>
          <Icon name="refresh" size={15} className={steam.loading ? 'spin' : ''} /> Actualiser
        </button>
      </div>
      {steam.error && <p className="bad-text" role="alert">{steam.error}</p>}
      {open &&
        (view === 'list' ? (
          <div className="lib-list" role="table" aria-label="Jeux Steam non installés">
            {list.map((g) => (
              <SteamRow key={g.appId} game={g} />
            ))}
          </div>
        ) : view === 'banners' ? (
          <div className="lib-banners">
            {list.map((g) => (
              <SteamBanner key={g.appId} game={g} />
            ))}
          </div>
        ) : (
          <div className="grid">
            {list.map((g) => (
              <SteamTile key={g.appId} game={g} />
            ))}
          </div>
        ))}
    </section>
  )
}

const openPage = (go: ReturnType<typeof useApp>['go'], g: SteamOwnedGame) => go({ page: 'steamGame', appId: g.appId, title: g.name })

function SteamTile({ game: g }: { game: SteamOwnedGame }) {
  const { go } = useApp()
  const a = art(g)
  return (
    <div className="tile">
      <button className="tile-open" onClick={() => openPage(go, g)}>
        <span className="cover-wrap">
          <Cover src={a.cover} fallback={a.header} title={g.name} className="not-installed" />
          <PlatformIcon platform="steam" className="badge-platform" />
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span className="tile-name">{g.name}</span>
          <span className="tile-meta">Non installé · {meta(g)}</span>
        </span>
      </button>
    </div>
  )
}

function SteamRow({ game: g }: { game: SteamOwnedGame }) {
  const { go } = useApp()
  const a = art(g)
  return (
    <div className="lib-row" role="row" tabIndex={0} onClick={() => openPage(go, g)} onKeyDown={(e) => e.key === 'Enter' && openPage(go, g)}>
      <span role="cell" className="lib-name">
        <Cover src={a.cover} fallback={a.header} title={g.name} className="not-installed" />
        <span className="grow" style={{ minWidth: 0 }}>
          <b>{g.name}</b>
          <span className="pill" style={{ marginLeft: 8 }}>
            Non installé
          </span>
        </span>
      </span>
      <span role="cell" className="muted">
        Steam
      </span>
      <span role="cell" className="num">
        {playtime(g.playtimeMin * 60)}
      </span>
      <span role="cell" className="muted">
        {g.lastPlayed ? ago(g.lastPlayed) : '—'}
      </span>
      <span role="cell" className="num muted">
        —
      </span>
    </div>
  )
}

function SteamBanner({ game: g }: { game: SteamOwnedGame }) {
  const { go, run } = useApp()
  const a = art(g)
  const [bg, setBg] = useState<string | undefined>(a.hero)
  const [logoFailed, setLogoFailed] = useState(false)
  return (
    <div className="banner not-installed" style={{ ['--h' as string]: hue(g.name) }}>
      <button className="banner-open" onClick={() => openPage(go, g)} aria-label={g.name}>
        {bg && <img decoding="async" className="banner-img" src={bg} alt="" loading="lazy" onError={() => setBg(bg === a.hero ? a.header : undefined)} />}
        <span className="banner-fade" />
        <span className="banner-logo">{logoFailed ? <b>{g.name}</b> : <img decoding="async" loading="lazy" src={a.logo} alt="" onError={() => setLogoFailed(true)} />}</span>
        <PlatformIcon platform="steam" className="badge-platform" />
      </button>
      <div className="banner-foot">
        <span className="banner-meta">
          <b>{g.name}</b>
          <span>
            Non installé · {meta(g)}
            {g.lastPlayed ? ` · ${ago(g.lastPlayed).toLowerCase()}` : ''}
          </span>
        </span>
        <button className="btn btn-sm btn-soft" onClick={() => run(window.api.openSteam(g.appId, 'install'))}>
          <Icon name="download" size={14} /> Installer
        </button>
      </div>
    </div>
  )
}
