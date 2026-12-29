import { formatReleaseDate } from '@shared/dates'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CatalogueInfo, DiscoverDetails } from '@shared/types'
import { CatalogueInstructions } from '../components/CatalogueInstructions'
import { FREE_SOURCE_NAMES, isEnded, isUpcoming, offerTime, type FreeGame } from '@shared/freeGames'
import { useNow } from '../lib/freeGames'
import { useApp } from '../lib/app'
import { ago, count, errorMessage, hue, playtime } from '../lib/format'
import { LogoImage, PlayButton } from '../components/common'
import { RequirementsTable } from '../components/FicheParts'
import { HeroVideo, MediaSection } from '../components/Media'
import { Description } from '../components/Description'
import { Icon } from '../components/Icon'
import { toggleWish } from '../lib/wishlist'
import { DownloadSize, DownloadHeroButton } from '../components/Downloads'
import { SwitchDescription } from '../components/SwitchDescription'
import { GameDownloadProgress } from '../components/GameDownloadProgress'
import { DeviceIcon } from '../components/DeviceIcon'
import { hasIgdb as igdbAvailable } from '@shared/relay'

type Tab = 'pres' | 'med' | 'cfg' | 'inst'
const TABS: [Tab, string][] = [
  ['pres', 'Présentation'],
  ['med', 'Médias'],
  ['cfg', 'Config requise'],
  ['inst', 'Installation']
]

/**
 * Page d'un jeu de l'onglet Découvrir, construite comme la page d'un Jeu de la Bibliothèque.
 * Sur Steam : fiche Steam complète. Sinon : IGDB et SteamGridDB, avec la mention « Pas sur Steam ».
 * `owned` : jeu Steam possédé mais pas installé, ouvert depuis la Bibliothèque (installation par Steam,
 * pas de téléchargement ni de prix).
 * `offer` : jeu offert, ouvert depuis Jeux gratuits (le récupérer remplace le téléchargement).
 */
export function DiscoverGame({ appId, title, owned = false, offer }: { appId?: number; title: string; owned?: boolean; offer?: FreeGame }) {
  const { go } = useApp()
  const [d, setD] = useState<DiscoverDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pres')
  const [info, setInfo] = useState<CatalogueInfo | null>(null)

  useEffect(() => {
    setD(null)
    setError(null)
    setTab('pres')
    setInfo(null)
    let alive = true
    const p = offer ? window.api.freeGameDetails(offer.id) : appId ? window.api.discoverDetails(appId) : window.api.discoverOther(title)
    p.then(value => alive && setD(value), (e) => alive && setError(errorMessage(e)))
    if (!owned && !offer) void window.api.catalogueInfo(title).then(value => alive && setInfo(value), () => undefined)
    return () => { alive = false }
  }, [appId, title, offer, owned])

  if (error)
    return (
      <div className="page">
        <div className="empty">
          <strong>Fiche indisponible</strong>
          <span>{error}</span>
          <button className="btn" onClick={() => go(offer ? { page: 'free' } : owned ? { page: 'library' } : { page: 'discover' })}>
            {offer ? 'Retour aux jeux gratuits' : owned ? 'Retour à la bibliothèque' : 'Retour à Découvrir'}
          </button>
        </div>
        {!owned && !offer && <GameDownloadProgress title={title} />}
      </div>
    )
  if (!d)
    return (
      <div>
        <section className="fiche-hero" style={{ ['--h' as string]: hue(title) }}>
          <div className="fade" />
          <div className="in">
            <h1 className="logo-text" style={{ opacity: 0.4 }}>
              {title}
            </h1>
          </div>
        </section>
        {!owned && !offer && <div className="fiche-body"><GameDownloadProgress title={title} /></div>}
      </div>
    )

  return (
    <div>
      {owned ? <SteamHero d={d} /> : <Hero d={d} title={title} offer={offer} info={info} />}
      <div className="fiche-body">
        {!owned && !offer && <GameDownloadProgress title={title} />}
        <div className="tabs" role="tablist" aria-label="Sections de la fiche">
          {TABS.filter(([k]) => (d.source !== 'offer' || k === 'pres') && (!d.system || k !== 'cfg') && (k !== 'inst' || !!info?.instructions?.length)).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="fade-in" key={tab}>
          {tab === 'pres' && <Presentation d={d} offer={offer} />}
          {tab === 'med' && <MediaSection trailers={d.trailers} shots={d.screenshots} />}
          {tab === 'inst' && info?.instructions && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <CatalogueInstructions blocks={info.instructions} />
              {info.launch && (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  Après l'extraction, AppJeux lance le jeu avec « {info.launch} ».
                </p>
              )}
            </div>
          )}
          {tab === 'cfg' &&
            (d.requirements ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <RequirementsTable req={d.requirements} />
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  « Ton PC » indique le disque qui a le plus d'espace libre.
                </p>
              </div>
            ) : (
              <div className="empty">
                <Icon name="warn" size={22} />
                <strong>Config requise non disponible</strong>
                <span>{d.onSteam ? 'Steam ne la fournit pas pour ce jeu.' : "Ce jeu n'est pas sur Steam, qui est la seule source de Config requise."}</span>
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}

function Hero({ d, title, offer, info }: { d: DiscoverDetails; title: string; offer?: FreeGame; info: CatalogueInfo | null }) {
  const { state, go, run } = useApp()
  const [heroSrc, setHeroSrc] = useState<string | undefined>(d.hero ?? d.header)
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setHeroSrc(d.hero ?? d.header), [d.hero, d.header])
  useEffect(() => setLogoFailed(false), [d.logo])
  const owned = state.games.find((g) => (d.appId && g.fiche?.steamAppId === d.appId) || (!d.appId && (d.system ? g.emulation?.system === d.system : !g.emulation) && [g.fiche?.title, g.customName].some(name => name?.toLowerCase() === d.name.toLowerCase() || (d.system && name?.toLowerCase() === title.replace(/ · Nintendo Switch$/, '').toLowerCase()))))
  const appId = d.appId
  const canInstall = !!appId && d.free && !d.comingSoon

  return (
    <section className="fiche-hero" aria-label={d.name} style={{ ['--h' as string]: hue(d.name) }}>
      {heroSrc && (
        <img decoding="async"
          className="hero-img"
          src={heroSrc}
          alt=""
          onError={() => setHeroSrc(heroSrc === d.hero && d.header ? d.header : heroSrc !== d.cover ? d.cover : undefined)}
        />
      )}
      <HeroVideo trailer={d.trailers.find((t) => t.hls)} />
      <div className="fade" />
      <button className="btn btn-ghost back" onClick={() => go({ page: offer ? 'free' : 'discover' })}>
        <Icon name="back" size={16} /> {offer ? 'Jeux gratuits' : 'Découvrir'}
      </button>
      <div className="in">
        {logoFailed || !d.logo ? (
          <h1 className="logo-text">{d.name}</h1>
        ) : (
          <LogoImage src={d.logo} alt={d.name} onError={() => setLogoFailed(true)} />
        )}
        <div className="row wrap" style={{ gap: 10 }}>
          {offer && <ClaimButton offer={offer} />}
          {owned && offer ? (
            <button className="btn btn-ghost btn-hero" onClick={() => go({ page: 'game', id: owned.id })}>
              Voir dans ma bibliothèque
            </button>
          ) : owned ? (
            <>
              <PlayButton game={owned} />
              <button className="btn btn-ghost btn-hero" onClick={() => go({ page: 'game', id: owned.id })}>
                Voir dans ma bibliothèque
              </button>
            </>
          ) : (
            <>
              {!offer && <DownloadHeroButton title={title} />}
              {appId && (
                <button
                  className={'btn btn-ghost btn-hero wish-btn' + (state.settings.wishlist?.includes(appId) ? ' on' : '')}
                  aria-pressed={!!state.settings.wishlist?.includes(appId)}
                  title="Ajouter ou retirer de la liste de souhaits"
                  onClick={() =>
                    run(
                      toggleWish(appId, state.settings.wishlist ?? []),
                      state.settings.wishlist?.includes(appId) ? 'Retiré de ta liste de souhaits' : 'Ajouté à ta liste de souhaits'
                    )
                  }
                >
                  <Icon name="heart" size={17} /> {state.settings.wishlist?.includes(appId) ? 'Dans ta liste' : 'Liste de souhaits'}
                </button>
              )}
              <MoreMenu label={d.name}>
                {(act) => (
                  <>
                    {appId && (
                      <>
                        {canInstall && (
                          <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'install')))}>
                            <Icon name="play" size={15} /> Installer via Steam
                          </button>
                        )}
                        <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'store')))}>
                          <Icon name="external" size={16} /> Voir sur Steam
                        </button>
                        <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'reviews')))}>
                          <Icon name="external" size={16} /> Avis des joueurs Steam
                        </button>
                        <hr />
                      </>
                    )}
                    <button role="menuitem" onClick={act(() => run(window.api.openExternal(`https://www.instant-gaming.com/fr/rechercher/?q=${encodeURIComponent(d.name)}`)))}>
                      <Icon name="search" size={16} /> Chercher sur Instant Gaming
                    </button>
                    {d.website && /^https:\/\//.test(d.website) && (
                      <button role="menuitem" onClick={act(() => run(window.api.openExternal(d.website!)))}>
                        <Icon name="external" size={16} /> Site officiel
                      </button>
                    )}
                    {d.igdbSlug && (
                      <button role="menuitem" onClick={act(() => run(window.api.openExternal(`https://www.igdb.com/games/${d.igdbSlug}`)))}>
                        <Icon name="external" size={16} /> Voir sur IGDB
                      </button>
                    )}
                  </>
                )}
              </MoreMenu>
            </>
          )}
        </div>
        <dl className="stats">
          <DeviceIcon system={d.system ?? 'pc'} />
          {offer && <OfferStats offer={offer} />}
          {d.onSteam && d.delisted && (
            <span className="pill warn" style={{ alignSelf: 'center', fontSize: 13 }}>
              Plus en vente sur Steam
            </span>
          )}
          {d.releaseDate && (
            <div className="stat">
              <dt className="label-up">Sortie</dt>
              <dd style={{ margin: 0 }}>
                <b>{formatReleaseDate(d.releaseDate)}</b>
              </dd>
            </div>
          )}
          {!offer && <DownloadSize title={title} fallbackBytes={d.downloadBytes} />}
          {info?.version && (
            <div className="stat">
              <dt className="label-up">Version</dt>
              <dd style={{ margin: 0 }}>
                <b>{info.version}</b>
              </dd>
            </div>
          )}
          {info?.vr && (
            <span className="pill" style={{ alignSelf: 'center', fontSize: 13 }}>
              {info.vrOnly ? 'VR uniquement' : 'Compatible VR'}
            </span>
          )}
          {d.metacritic && (
            <div className="stat">
              <dt className="label-up">Metacritic</dt>
              <dd style={{ margin: 0 }}>
                <b style={{ color: scoreColor(d.metacritic.score) }}>{d.metacritic.score}</b>
              </dd>
            </div>
          )}
          {d.rating != null && (
            <div className="stat">
              <dt className="label-up">Note IGDB</dt>
              <dd style={{ margin: 0 }}>
                <b style={{ color: scoreColor(d.rating) }}>{d.rating}/100</b>
              </dd>
            </div>
          )}
          {d.reviews != null && (
            <div className="stat">
              <dt className="label-up">Évaluations Steam</dt>
              <dd style={{ margin: 0 }}>
                <b>{count(d.reviews)}</b>
              </dd>
            </div>
          )}
          {!!d.genres.length && (
            <div className="stat">
              <dt className="label-up">Genres</dt>
              <dd style={{ margin: 0 }}>
                <b>{d.genres.slice(0, 3).join(', ')}</b>
              </dd>
            </div>
          )}
          {owned && (
            <span className="pill" style={{ alignSelf: 'center', background: 'var(--accent-soft)', color: 'var(--accent-text)' }}>
              Dans ta bibliothèque
            </span>
          )}
        </dl>
      </div>
    </section>
  )
}

/** Ouvre la page de l'offre ; sans effet une fois l'offre terminée. */
function ClaimButton({ offer }: { offer: FreeGame }) {
  const { run } = useApp()
  const now = useNow()
  const ended = isEnded(offer, now)
  return (
    <button className="btn btn-play" disabled={ended} onClick={() => run(window.api.openExternal(offer.url))}>
      <Icon name={ended ? 'clock' : 'gift'} /> {ended ? 'Offre terminée' : `${isUpcoming(offer, now) ? 'Voir' : 'Récupérer'} sur ${offer.store}`}
    </button>
  )
}

function OfferStats({ offer }: { offer: FreeGame }) {
  const now = useNow()
  return (
    <>
      <div className="stat">
        <dt className="label-up">Gratuit</dt>
        <dd style={{ margin: 0 }}>
          <b>{offerTime(offer, now)}</b>
        </dd>
      </div>
      {offer.worth && (
        <div className="stat">
          <dt className="label-up">Prix habituel</dt>
          <dd style={{ margin: 0 }}>
            <b>{offer.worth}</b>
          </dd>
        </div>
      )}
    </>
  )
}

/**
 * Bandeau d'un jeu Steam possédé mais pas installé : même structure que la page d'un jeu de la Bibliothèque
 * (bouton principal, actions, chiffres), avec l'installation et la page Steam.
 */
function SteamHero({ d }: { d: DiscoverDetails }) {
  const { state, go, run } = useApp()
  const [heroSrc, setHeroSrc] = useState<string | undefined>(d.hero ?? d.header)
  const [logoFailed, setLogoFailed] = useState(false)
  const appId = d.appId!
  const mine = state.steam.games.find((g) => g.appId === appId)
  return (
    <section className="fiche-hero" aria-label={d.name} style={{ ['--h' as string]: hue(d.name) }}>
      {heroSrc && (
        <img decoding="async"
          className="hero-img"
          src={heroSrc}
          alt=""
          onError={() => setHeroSrc(heroSrc === d.hero && d.header ? d.header : heroSrc !== d.cover ? d.cover : undefined)}
        />
      )}
      <HeroVideo trailer={d.trailers.find((t) => t.hls)} />
      <div className="fade" />
      <button className="btn btn-ghost back" onClick={() => go({ page: 'library' })}>
        <Icon name="back" size={16} /> Bibliothèque
      </button>
      <div className="in">
        {logoFailed || !d.logo ? (
          <h1 className="logo-text">{d.name}</h1>
        ) : (
          <LogoImage src={d.logo} alt={d.name} onError={() => setLogoFailed(true)} />
        )}
        <div className="row wrap" style={{ gap: 10 }}>
          <button className="btn btn-play" onClick={() => run(window.api.openSteam(appId, 'install'), 'Steam s’ouvre pour installer le jeu')}>
            <Icon name="download" /> Installer
          </button>
          <button className="btn btn-ghost btn-hero" onClick={() => run(window.api.openSteam(appId, 'store'))}>
            <Icon name="external" size={16} /> Page Steam
          </button>
          <MoreMenu label={d.name}>
            {(act) => (
              <>
                <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'reviews')))}>
                  <Icon name="external" size={16} /> Avis des joueurs Steam
                </button>
                {d.website && /^https:\/\//.test(d.website) && (
                  <button role="menuitem" onClick={act(() => run(window.api.openExternal(d.website!)))}>
                    <Icon name="external" size={16} /> Site officiel
                  </button>
                )}
              </>
            )}
          </MoreMenu>
        </div>
        <dl className="stats">
          <div className="stat">
            <dt className="label-up">Plateforme</dt>
            <dd style={{ margin: 0 }}>
              <b>Steam</b>
            </dd>
          </div>
          <div className="stat">
            <dt className="label-up">Temps de jeu</dt>
            <dd style={{ margin: 0 }}>
              <b>{mine?.playtimeMin ? playtime(mine.playtimeMin * 60) : 'Jamais joué'}</b>
            </dd>
          </div>
          <div className="stat">
            <dt className="label-up">Dernière session</dt>
            <dd style={{ margin: 0 }}>
              <b>{mine?.lastPlayed ? ago(mine.lastPlayed) : '—'}</b>
            </dd>
          </div>
          {d.releaseDate && (
            <div className="stat">
              <dt className="label-up">Sortie</dt>
              <dd style={{ margin: 0 }}>
                <b>{formatReleaseDate(d.releaseDate)}</b>
              </dd>
            </div>
          )}
          <span className="pill" style={{ alignSelf: 'center', background: 'var(--panel3)', color: 'var(--soft)' }}>
            Non installé
          </span>
        </dl>
      </div>
    </section>
  )
}

/** Bouton « Plus » du bandeau : menu des boutiques et sites du jeu, ouvert sous le bouton. */
function MoreMenu({ label, children }: { label: string; children: (act: (fn: () => void) => () => void) => ReactNode }) {
  const button = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const close = () => setAt(null)
  const toggle = () => {
    const r = button.current?.getBoundingClientRect()
    setAt(at || !r ? null : { x: r.left, y: r.bottom + 8 })
  }
  // Le menu reste entièrement dans la fenêtre.
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect()
    if (!r || !at) return
    const x = Math.min(at.x, window.innerWidth - r.width - 8)
    const y = Math.min(at.y, window.innerHeight - r.height - 8)
    if (x !== at.x || y !== at.y) setAt({ x, y })
  }, [at])
  useEffect(() => {
    if (!at) return
    const outside = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && close()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    const main = document.querySelector('.main')
    window.addEventListener('mousedown', outside)
    window.addEventListener('keydown', key)
    window.addEventListener('blur', close)
    main?.addEventListener('scroll', close)
    return () => {
      window.removeEventListener('mousedown', outside)
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', close)
      main?.removeEventListener('scroll', close)
    }
  }, [at])
  const act = (fn: () => void) => () => {
    close()
    fn()
  }
  return (
    <>
      <button ref={button} className="btn btn-ghost btn-hero" aria-haspopup="menu" aria-expanded={!!at} onClick={toggle}>
        Plus <Icon name="chevron" size={15} className={at ? 'flip' : ''} />
      </button>
      {at &&
        createPortal(
          <div ref={box} className="ctx-menu fade-in" role="menu" aria-label={label} style={{ left: at.x, top: at.y }}>
            {children(act)}
          </div>,
          document.body
        )}
    </>
  )
}

const scoreColor = (n: number) => (n >= 75 ? 'var(--ok)' : n >= 50 ? 'var(--warn)' : 'var(--bad)')

function Presentation({ d, offer }: { d: DiscoverDetails; offer?: FreeGame }) {
  const { state, run, go } = useApp()
  const hasIgdb = igdbAvailable(state.settings)
  const item = (label: string, value?: string) =>
    value ? (
      <div className="item">
        <span className="label-up">{label}</span>
        <b>{value}</b>
      </div>
    ) : null
  const tags = (label: string, list?: string[], max = 10) =>
    list?.length ? (
      <div className="item">
        <span className="label-up">{label}</span>
        <span className="row wrap" style={{ gap: 6, marginTop: 4 }}>
          {list.slice(0, max).map((x) => (
            <span key={x} className="tag">
              {x}
            </span>
          ))}
        </span>
      </div>
    ) : null
  const text = d.description || d.summary
  return (
    <div className="split">
      {d.system === 'switch' ? <SwitchDescription details={d} /> : <Description
        summary={d.summary}
        html={d.descriptionHtml}
        text={d.description}
        footnote={offer && d.source === 'offer' && text ? `Présentation fournie avec l'offre (${FREE_SOURCE_NAMES[offer.source]}) : aucune fiche sûre trouvée sur Steam ou IGDB.` : offer && offer.store !== 'Steam' && d.source === 'steam' ? `Fiche Steam du jeu du même nom ; l'offre se récupère sur ${offer.store}.` : d.system && d.source === 'igdb' && text ? 'Présentation et médias fournis par IGDB (texte en anglais).' : !d.onSteam && d.source === 'igdb' && text ? "Présentation fournie par IGDB, en anglais : ce jeu n'est pas sur Steam, d'où viennent les textes en français." : undefined}
        empty={
          <>
            {d.source === 'none' && hasIgdb ? (
              'Ni Steam ni IGDB ne connaissent ce titre : il est peut-être écrit autrement dans le catalogue.'
            ) : d.source === 'none' ? (
              <>
                Aucune information trouvée pour ce jeu.{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), go({ page: 'settings', section: 'cles' }))}>
                  Ajoute une clé IGDB
                </a>{' '}
                pour récupérer la présentation des jeux absents de Steam.
              </>
            ) : (
              'Aucune présentation disponible.'
            )}
          </>
        }
      />}
      {d.source !== 'offer' && <aside className="card aside">
        {item('Développeur', d.developers.join(', '))}
        {item('Éditeur', d.publishers.join(', '))}
        {tags('Fonctionnalités', d.categories)}
        {!d.system && tags('Plateformes', d.platforms, 12)}
        {d.languages && (
          <div className="item">
            <span className="label-up">Langues</span>
            <span className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
              {d.languages}
            </span>
          </div>
        )}
        {item('Âge minimum', d.requiredAge ? `${d.requiredAge} ans` : undefined)}
        <div style={{ height: 1, background: 'var(--line)' }} />
        <div className="row wrap" style={{ gap: 8 }}>
          {d.appId && (
            <>
              <button className="btn btn-sm" onClick={() => run(window.api.openSteam(d.appId!, 'store'))}>
                <Icon name="external" size={15} /> Page Steam
              </button>
              <button className="btn btn-sm" onClick={() => run(window.api.openSteam(d.appId!, 'reviews'))}>
                Avis des joueurs
              </button>
            </>
          )}
          {d.website && /^https:\/\//.test(d.website) && (
            <button className="btn btn-sm" onClick={() => run(window.api.openExternal(d.website!))}>
              Site officiel
            </button>
          )}
          {d.igdbSlug && (
            <button className="btn btn-sm" onClick={() => run(window.api.openExternal(`https://www.igdb.com/games/${d.igdbSlug}`))}>
              IGDB
            </button>
          )}
          {d.metacritic?.url && /^https:\/\//.test(d.metacritic.url) && (
            <button className="btn btn-sm" onClick={() => run(window.api.openExternal(d.metacritic!.url!))}>
              Metacritic
            </button>
          )}
        </div>
      </aside>}
    </div>
  )
}
