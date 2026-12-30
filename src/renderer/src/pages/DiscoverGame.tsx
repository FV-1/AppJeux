import { formatReleaseDate } from '@shared/dates'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CatalogueInfo, DiscoverDetails } from '@shared/types'
import { CatalogueInstructions } from '../components/CatalogueInstructions'
import { FREE_SOURCE_NAMES, isEnded, isUpcoming, offerTime, type FreeGame } from '@shared/freeGames'
import { normalizeGenres } from '@shared/genres'
import { useNow } from '../lib/freeGames'
import { useApp } from '../lib/app'
import { ago, count, errorMessage, hue, playtime } from '../lib/format'
import { LogoImage, PlayButton } from '../components/common'
import { LEVEL_TEXT, RequirementsTable, usePcVerdict } from '../components/FicheParts'
import { HeroVideo, MediaSection } from '../components/Media'
import { Description } from '../components/Description'
import { Icon, type IconName } from '../components/Icon'
import { Drawer } from '../components/Drawer'
import { toggleWish } from '../lib/wishlist'
import { DownloadSize, DownloadHeroButton } from '../components/Downloads'
import { SwitchDescription } from '../components/SwitchDescription'
import { GameDownloadProgress } from '../components/GameDownloadProgress'
import { hasIgdb as igdbAvailable } from '@shared/relay'

type Tab = 'pres' | 'med'
const TABS: [Tab, string][] = [
  ['pres', 'Présentation'],
  ['med', 'Médias']
]
/** Comme sur la fiche d'un jeu de la Bibliothèque : une icône à droite des onglets, ouverte dans un panneau. */
type Panel = 'cfg' | 'inst'
const PANELS: [Panel, string, IconName][] = [
  ['cfg', 'Config requise', 'monitor'],
  ['inst', 'Installation', 'list']
]

/**
 * Page d'un jeu de l'onglet Découvrir, construite comme la page d'un Jeu de la Bibliothèque (bannière « cinéma »,
 * panneau à droite, onglets Présentation et Médias, outils en panneaux), adaptée à un jeu qu'on n'a pas encore :
 * Télécharger et la liste de souhaits à la place de Jouer et des favoris, les notes à la place du temps de jeu.
 * Sur Steam : fiche Steam complète. Sinon : IGDB et SteamGridDB, avec la mention « Pas sur Steam ».
 * `owned` : jeu Steam possédé mais pas installé, ouvert depuis la Bibliothèque (installation par Steam,
 * pas de téléchargement ni de prix).
 * `offer` : jeu offert, ouvert depuis Jeux gratuits (le récupérer remplace le téléchargement).
 */
export function DiscoverGame({ appId, title, owned = false, offer }: { appId?: number; title: string; owned?: boolean; offer?: FreeGame }) {
  const { go } = useApp()
  const [details, setD] = useState<DiscoverDetails | null>(null)
  let d = details
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('pres')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [info, setInfo] = useState<CatalogueInfo | null>(null)
  const [metascore, setMetascore] = useState<DiscoverDetails['metacritic'] | null>(null)

  useEffect(() => {
    setD(null)
    setError(null)
    setTab('pres')
    setPanel(null)
    setInfo(null)
    let alive = true
    const p = offer ? window.api.freeGameDetails(offer.id) : appId ? window.api.discoverDetails(appId) : window.api.discoverOther(title)
    p.then(value => alive && setD(value), (e) => alive && setError(errorMessage(e)))
    if (!owned && !offer) void window.api.catalogueInfo(title).then(value => alive && setInfo(value), () => undefined)
    return () => { alive = false }
  }, [appId, title, offer, owned])
  // Steam ne donne le Metascore que pour une partie des jeux : il est alors lu sur Metacritic.
  const name = d && !d.metacritic && d.source !== 'offer' && d.source !== 'none' ? d.name : undefined
  useEffect(() => {
    setMetascore(null)
    if (!name) return
    let alive = true
    window.api.discoverMetacritic(name).then((m) => alive && setMetascore(m ?? null), () => undefined)
    return () => { alive = false }
  }, [name])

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
      <div className="fiche-page">
        <section className="fiche-hero cine" style={{ ['--h' as string]: hue(title) }}>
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

  if (metascore && !d.metacritic) d = { ...d, metacritic: metascore }
  const mediaCount = d.trailers.length + d.screenshots.length
  const panels = PANELS.filter(([k]) => (k === 'cfg' ? !d.system : !!info?.instructions?.length))
  return (
    <div className="fiche-page">
      {owned ? <SteamHero d={d} /> : <Hero d={d} title={title} offer={offer} info={info} onConfig={d.system ? undefined : () => setPanel('cfg')} />}
      <div className="fiche-body">
        {!owned && !offer && <GameDownloadProgress title={title} />}
        <div className="fiche-nav">
          <div className="tabs" role="tablist" aria-label="Sections de la fiche">
            {TABS.filter(([k]) => d.source !== 'offer' || k === 'pres').map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
                {label}
                {k === 'med' && mediaCount > 0 && <small>{mediaCount}</small>}
              </button>
            ))}
          </div>
          {panels.length > 0 && (
            <div className="fiche-tools">
              {panels.map(([k, label, icon]) => (
                <button key={k} className={'btn btn-icon fiche-tool' + (panel === k ? ' on' : '')} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={panel === k} onClick={() => setPanel(k)}>
                  <Icon name={icon} size={18} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="fade-in" key={tab}>
          {tab === 'pres' && <Presentation d={d} offer={offer} />}
          {tab === 'med' && <MediaSection trailers={d.trailers} shots={d.screenshots} />}
        </div>
        {panel && (
          <Drawer title={PANELS.find(([k]) => k === panel)![1]} wide={panel === 'cfg'} onClose={() => setPanel(null)}>
            {panel === 'cfg' && <Config d={d} />}
            {panel === 'inst' && info && <Installation info={info} />}
          </Drawer>
        )}
      </div>
    </div>
  )
}

function HeroImage({ d }: { d: DiscoverDetails }) {
  const [heroSrc, setHeroSrc] = useState<string | undefined>(d.hero ?? d.header)
  useEffect(() => setHeroSrc(d.hero ?? d.header), [d.hero, d.header])
  if (!heroSrc) return null
  return (
    <img decoding="async"
      className="hero-img"
      src={heroSrc}
      alt=""
      onError={() => setHeroSrc(heroSrc === d.hero && d.header ? d.header : heroSrc !== d.cover ? d.cover : undefined)}
    />
  )
}

function HeroLogo({ d }: { d: DiscoverDetails }) {
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setLogoFailed(false), [d.logo])
  return logoFailed || !d.logo ? <h1 className="logo-text">{d.name}</h1> : <LogoImage src={d.logo} alt={d.name} onError={() => setLogoFailed(true)} />
}

function Hero({ d, title, offer, info, onConfig }: { d: DiscoverDetails; title: string; offer?: FreeGame; info: CatalogueInfo | null; onConfig?: () => void }) {
  const { state, go, run } = useApp()
  const owned = state.games.find((g) => (d.appId && g.fiche?.steamAppId === d.appId) || (!d.appId && (d.system ? g.emulation?.system === d.system : !g.emulation) && [g.fiche?.title, g.customName].some(name => name?.toLowerCase() === d.name.toLowerCase() || (d.system && name?.toLowerCase() === title.replace(/ · Nintendo Switch$/, '').toLowerCase()))))
  const appId = d.appId
  const canInstall = !!appId && d.free && !d.comingSoon
  const wished = !!appId && !!state.settings.wishlist?.includes(appId)

  return (
    <section className="fiche-hero cine discover-hero" aria-label={d.name} style={{ ['--h' as string]: hue(d.name) }}>
      <HeroImage d={d} />
      <HeroVideo trailer={d.trailers.find((t) => t.hls)} />
      <div className="fade" />
      <button className="btn hero-pill back" onClick={() => go({ page: offer ? 'free' : 'discover' })}>
        <Icon name="back" size={16} /> {offer ? 'Jeux gratuits' : 'Découvrir'}
      </button>
      <div className="in">
        <div className="hero-main">
          <HeroLogo d={d} />
          <HeroMeta d={d} />
          <div className="hero-launch">
            {offer && <ClaimButton offer={offer} />}
            {owned ? (
              <>
                {!offer && <PlayButton game={owned} />}
                <button className="btn btn-ghost btn-hero" onClick={() => go({ page: 'game', id: owned.id })}>
                  Voir dans ma bibliothèque
                </button>
              </>
            ) : (
              <>
                {!offer && <DownloadHeroButton title={title} />}
                <div className="hero-tools">
                  <MoreMenu label={d.name}>
                    {(act) => (
                      <>
                        {canInstall && (
                          <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'install')))}>
                            <Icon name="play" size={15} /> Installer via Steam
                          </button>
                        )}
                        <button role="menuitem" onClick={act(() => run(window.api.openExternal(`https://www.instant-gaming.com/fr/rechercher/?q=${encodeURIComponent(d.name)}`)))}>
                          <Icon name="search" size={16} /> Chercher sur Instant Gaming
                        </button>
                        {/* Les liens du jeu sont dans la Présentation ; sans elle (offre seule), ils restent dans ce menu. */}
                        {d.source === 'offer' && d.website && /^https:\/\//.test(d.website) && (
                          <button role="menuitem" onClick={act(() => run(window.api.openExternal(d.website!)))}>
                            <Icon name="external" size={16} /> Site officiel
                          </button>
                        )}
                      </>
                    )}
                  </MoreMenu>
                  {appId && (
                    <button
                      className={'btn hero-tool' + (wished ? ' fav-on' : '')}
                      aria-label={wished ? 'Retirer de la liste de souhaits' : 'Ajouter à la liste de souhaits'}
                      title={wished ? 'Retirer de la liste de souhaits' : 'Ajouter à la liste de souhaits'}
                      aria-pressed={wished}
                      onClick={() => run(toggleWish(appId, state.settings.wishlist ?? []), wished ? 'Retiré de ta liste de souhaits' : 'Ajouté à ta liste de souhaits')}
                    >
                      <svg className="ic" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill={wished ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                        <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
                      </svg>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <HeroLast d={d} info={info} onConfig={onConfig} />
        </div>
        <HeroPanel d={d} title={title} offer={offer} info={info} />
      </div>
    </section>
  )
}

/** Développeur, sortie et genres, sous le logo (comme sur la fiche d'un jeu de la Bibliothèque). */
function HeroMeta({ d }: { d: DiscoverDetails }) {
  const parts = [d.developers[0], formatReleaseDate(d.releaseDate), normalizeGenres(d.genres).slice(0, 2).join(', ')].filter(Boolean)
  if (!parts.length) return null
  return (
    <div className="hero-meta">
      {parts.map((p, i) => (
        <span key={i} className="row" style={{ gap: 10 }}>
          {i > 0 && <span className="sep" aria-hidden="true" />}
          {p}
        </span>
      ))}
    </div>
  )
}

/**
 * Sous les boutons, en pastilles : Verdict de compatibilité de ce PC (disque le plus libre) en couleur, qui ouvre la
 * Config requise, puis VR et retrait de la vente.
 */
function HeroLast({ d, info, onConfig }: { d: DiscoverDetails; info: CatalogueInfo | null; onConfig?: () => void }) {
  const v = usePcVerdict(d.requirements, {})
  const verdict = v && v.level !== 'unknown' ? LEVEL_TEXT[v.level] : undefined
  const vr = info?.vr ? (info.vrOnly ? 'VR uniquement' : 'Compatible VR') : undefined
  const delisted = d.onSteam && d.delisted
  if (!verdict && !vr && !delisted) return null
  return (
    <span className="hero-last">
      {verdict && (
        <button className={'pill verdict-pill ' + verdict.cls} title={`${verdict.label}. Voir la Config requise`} aria-label={`${verdict.label}. Voir la Config requise`} disabled={!onConfig} onClick={onConfig}>
          <Icon name="monitor" size={14} />
          {verdict.short}
        </button>
      )}
      {vr && <span className="pill verdict-pill">{vr}</span>}
      {delisted && <span className="pill warn">Plus en vente sur Steam</span>}
    </span>
  )
}

const PLATFORM: Record<NonNullable<DiscoverDetails['system']>, string> = { switch: 'Nintendo Switch' }

/**
 * Panneau de la bannière, à la place du temps de jeu : la note (Metacritic, sinon IGDB) avec sa barre, la note
 * IGDB en plus quand les deux existent, les évaluations Steam, puis Plateforme, Version et Poids. Pour une offre : sa durée et le prix habituel.
 */
function HeroPanel({ d, title, offer, info }: { d: DiscoverDetails; title: string; offer?: FreeGame; info: CatalogueInfo | null }) {
  const now = useNow()
  const score = d.metacritic ? { label: 'Metacritic', value: d.metacritic.score } : d.rating != null ? { label: 'Note IGDB', value: d.rating } : null
  const head = offer || score || d.reviews != null
  return (
    <aside className="hero-progress" aria-label="Notes et infos">
      {offer && (
        <>
          <span className="label-up">Offre gratuite</span>
          <span className="hero-big">{offerTime(offer, now)}</span>
        </>
      )}
      {!offer && score && (
        <>
          <span className="label-up">{score.label}</span>
          <div className="row" style={{ gap: 6, alignItems: 'baseline' }}>
            <span className="hero-big" style={{ color: scoreColor(score.value) }}>{score.value}</span>
            <span className="muted" style={{ fontSize: 13 }}>/ 100</span>
          </div>
          <div className="bar" title={`${score.label} : ${score.value} / 100`}>
            <i style={{ width: `${Math.min(100, score.value)}%`, background: scoreColor(score.value) }} />
          </div>
        </>
      )}
      {!offer && d.metacritic && d.rating != null && <span className="hero-progress-text">Note IGDB : {d.rating} / 100</span>}
      {!offer && d.reviews != null && (score ? (
        <span className="hero-progress-text">{count(d.reviews)} évaluations Steam</span>
      ) : (
        <>
          <span className="label-up">Évaluations Steam</span>
          <span className="hero-big">{count(d.reviews)}</span>
        </>
      ))}
      {head && <hr />}
      <dl>
        <div>
          <dt>Plateforme</dt>
          <dd>{d.system ? PLATFORM[d.system] : d.onSteam ? 'Steam' : 'PC'}</dd>
        </div>
        {offer?.worth && (
          <div>
            <dt>Prix habituel</dt>
            <dd>{offer.worth}</dd>
          </div>
        )}
        {info?.version && (
          <div>
            <dt>Version</dt>
            <dd>{info.version}</dd>
          </div>
        )}
        {!offer && <DownloadSize title={title} fallbackBytes={d.downloadBytes} />}
      </dl>
    </aside>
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

/**
 * Bandeau d'un jeu Steam possédé mais pas installé : même structure que la page d'un jeu de la Bibliothèque
 * (bouton principal, outils, panneau du temps de jeu), avec l'installation et la page Steam.
 */
function SteamHero({ d }: { d: DiscoverDetails }) {
  const { state, go, run } = useApp()
  const appId = d.appId!
  const mine = state.steam.games.find((g) => g.appId === appId)
  return (
    <section className="fiche-hero cine discover-hero" aria-label={d.name} style={{ ['--h' as string]: hue(d.name) }}>
      <HeroImage d={d} />
      <HeroVideo trailer={d.trailers.find((t) => t.hls)} />
      <div className="fade" />
      <button className="btn hero-pill back" onClick={() => go({ page: 'library' })}>
        <Icon name="back" size={16} /> Bibliothèque
      </button>
      <div className="in">
        <div className="hero-main">
          <HeroLogo d={d} />
          <HeroMeta d={d} />
          <div className="hero-launch">
            <button className="btn btn-play" onClick={() => run(window.api.openSteam(appId, 'install'), 'Steam s’ouvre pour installer le jeu')}>
              <Icon name="download" /> Installer
            </button>
            <div className="hero-tools">
              <MoreMenu label={d.name}>
                {(act) => (
                  <>
                    <button role="menuitem" onClick={act(() => run(window.api.openSteam(appId, 'store')))}>
                      <Icon name="external" size={16} /> Page Steam
                    </button>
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
          </div>
          {mine?.lastPlayed && (
            <span className="hero-last">
              <span>
                Dernière session <b>{ago(mine.lastPlayed).toLowerCase()}</b>
              </span>
            </span>
          )}
        </div>
        <aside className="hero-progress" aria-label="Progression">
          <span className="label-up">Temps de jeu</span>
          <span className="hero-big">{mine?.playtimeMin ? playtime(mine.playtimeMin * 60) : 'Jamais joué'}</span>
          <span className="hero-progress-text">Relevé par Steam</span>
          <hr />
          <dl>
            <div>
              <dt>Plateforme</dt>
              <dd>Steam</dd>
            </div>
            <div>
              <dt>État</dt>
              <dd>Non installé</dd>
            </div>
          </dl>
        </aside>
      </div>
    </section>
  )
}

/** Bouton « Autres actions » de la bannière (chevron des outils) : menu ouvert sous le bouton. */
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
      <button ref={button} className="btn hero-tool" aria-label="Autres actions" title="Autres actions" aria-haspopup="menu" aria-expanded={!!at} onClick={toggle}>
        <Icon name="chevron" size={19} className={at ? 'flip' : ''} />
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

function Config({ d }: { d: DiscoverDetails }) {
  if (!d.requirements)
    return (
      <div className="empty">
        <Icon name="warn" size={22} />
        <strong>Config requise non disponible</strong>
        <span>{d.onSteam ? 'Steam ne la fournit pas pour ce jeu.' : "Ce jeu n'est pas sur Steam, qui est la seule source de Config requise."}</span>
      </div>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <RequirementsTable req={d.requirements} />
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        « Ton PC » indique le disque qui a le plus d'espace libre.
      </p>
    </div>
  )
}

function Installation({ info }: { info: CatalogueInfo }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {info.instructions && <CatalogueInstructions blocks={info.instructions} />}
      {info.launch && (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Après l'extraction, AppJeux lance le jeu avec « {info.launch} ».
        </p>
      )}
    </div>
  )
}

/**
 * Onglet Présentation, comme celui de la Bibliothèque : le texte à gauche ; à droite la fiche (studio, sortie,
 * langues, fonctionnalités) et les liens du jeu, qui ne sont pas répétés dans le menu de la bannière.
 */
function Presentation({ d, offer }: { d: DiscoverDetails; offer?: FreeGame }) {
  const { state, run, go } = useApp()
  const hasIgdb = igdbAvailable(state.settings)
  const text = d.description || d.summary
  const tags = [...new Set(d.categories)]
  type Link = { label: string; icon?: boolean; open: () => void }
  const links = ([
    d.appId && { label: 'Page Steam', icon: true, open: () => run(window.api.openSteam(d.appId!, 'store')) },
    d.appId && { label: 'Avis des joueurs', open: () => run(window.api.openSteam(d.appId!, 'reviews')) },
    d.website && /^https:\/\//.test(d.website) && { label: 'Site officiel', open: () => run(window.api.openExternal(d.website!)) },
    d.igdbSlug && { label: 'IGDB', open: () => run(window.api.openExternal(`https://www.igdb.com/games/${d.igdbSlug}`)) },
    d.metacritic?.url && /^https:\/\//.test(d.metacritic.url) && { label: 'Metacritic', open: () => run(window.api.openExternal(d.metacritic!.url!)) }
  ] as (Link | false | 0 | '' | undefined)[]).filter((l): l is Link => !!l)
  const facts = !!d.developers.length || !!d.publishers.length || !!d.releaseDate || !!d.requiredAge || (!d.system && !!d.platforms?.length) || !!d.languages
  return (
    <div className="split">
      <div className="fiche-main">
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
      </div>
      {d.source !== 'offer' && (
        <aside className="fiche-aside">
          {(facts || tags.length > 0) && (
            <section className="card">
              {facts && (
                <dl className="info-list">
                  {!!d.developers.length && (
                    <>
                      <dt>Développeur</dt>
                      <dd>{d.developers.join(', ')}</dd>
                    </>
                  )}
                  {!!d.publishers.length && (
                    <>
                      <dt>Éditeur</dt>
                      <dd>{d.publishers.join(', ')}</dd>
                    </>
                  )}
                  {d.releaseDate && (
                    <>
                      <dt>Sortie</dt>
                      <dd>{formatReleaseDate(d.releaseDate)}</dd>
                    </>
                  )}
                  {!!d.requiredAge && (
                    <>
                      <dt>Âge minimum</dt>
                      <dd>{d.requiredAge} ans</dd>
                    </>
                  )}
                  {!d.system && !!d.platforms?.length && (
                    <>
                      <dt>Systèmes</dt>
                      <dd>{d.platforms.join(', ')}</dd>
                    </>
                  )}
                  {d.languages && (
                    <>
                      <dt>Langues</dt>
                      <dd style={{ fontWeight: 400, fontSize: 13, lineHeight: 1.5, color: 'var(--soft)' }}>{d.languages}</dd>
                    </>
                  )}
                </dl>
              )}
              {tags.length > 0 && (
                <div className="row wrap" style={{ gap: 6 }}>
                  {tags.slice(0, 10).map((x) => (
                    <span key={x} className="tag">
                      {x}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
          {links.length > 0 && (
            <section className="card">
              <h2 className="card-title">Liens</h2>
              <div className="row wrap" style={{ gap: 8 }}>
                {links.map((l) => (
                  <button key={l.label} className="btn btn-sm" onClick={l.open}>
                    {l.icon && <Icon name="external" size={15} />} {l.label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      )}
    </div>
  )
}
