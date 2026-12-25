import { createPortal } from 'react-dom'
import { COVER_SIZES, coverSrcSet, LARGE_COVER_SIZES } from '@shared/thumbs'
import { memo, useEffect, useRef, useState } from 'react'
import { PLATFORM_NAMES, type EmuSystem, type Game, type MatchResult, type Platform } from '@shared/types'
import { useActions, useApp } from '../lib/app'
import { displayName, hue, playtime } from '../lib/format'
import { Icon } from './Icon'
import { useGameMenu } from './GameMenu'
import { isDarkLogo, useLights, useVisual } from '../lib/visual'
import { DeviceIcon } from './DeviceIcon'

/** Jaquette avec visuel de secours (dégradé + titre) si l'image manque ou ne charge pas. */
export function Cover({
  src,
  fallback,
  title,
  missing,
  className = '',
  eager = false,
  sizes = COVER_SIZES
}: {
  src?: string
  /** Image de secours (ex. visuel horizontal) si la jaquette ne charge pas. */
  fallback?: string
  title: string
  missing?: boolean
  className?: string
  /** Chargée tout de suite, même hors de la vue (bobine de la loterie, qui défile trop vite pour un chargement différé). */
  eager?: boolean
  /** Largeur affichée (attribut `sizes`) : choisit la vignette (voir shared/thumbs.ts). */
  sizes?: string
}) {
  const [failures, setFailures] = useState(0)
  /** Image horizontale (capture, bannière) recadrée en vertical : le nom du jeu s'écrit en bas, à cette taille (px). */
  const [nameSize, setNameSize] = useState(0)
  useEffect(() => {
    setFailures(0)
    setNameSize(0)
  }, [src])
  const current = [src, fallback].filter(Boolean)[failures]
  const askedAt = useRef({ src: current, at: performance.now() })
  if (askedAt.current.src !== current) askedAt.current = { src: current, at: performance.now() }
  return (
    <div className={`cover ${missing ? 'missing' : ''} ${nameSize ? 'wide' : ''} ${className}`} style={{ ['--h' as string]: hue(title) }}>
      <div className="fb">{title}</div>
      {current && (
        // Vignette à la taille affichée au lieu d'un 600×900 à décoder (voir shared/thumbs.ts).
        <img
          key={current}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          sizes={sizes}
          srcSet={coverSrcSet(current)}
          src={current}
          alt=""
          onError={() => {
            setNameSize(0)
            setFailures((f) => f + 1)
          }}
          onLoad={(e) => {
            const img = e.currentTarget
            // Jaquette arrivée après l'affichage : elle se fond sur sa couleur. Déjà en cache, elle s'affiche sans clignoter.
            if (performance.now() - askedAt.current.at > 120 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) img.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
            // Pas de nom sur les petites vignettes (listes, barre latérale) : il serait illisible.
            const wide = img.naturalWidth > img.naturalHeight * 1.05 && img.clientWidth >= 90
            setNameSize(wide ? Math.round(Math.min(28, Math.max(13, img.clientWidth / 10))) : 0)
          }}
        />
      )}
      {nameSize > 0 && (
        <div className="cover-name" style={{ fontSize: nameSize }} aria-hidden="true">
          {title}
        </div>
      )}
      {missing && <div className="lost">Introuvable</div>}
    </div>
  )
}

/** Logo du jeu, ou son titre en grand si aucun logo n'est disponible. */
export function Logo({ game }: { game: Game }) {
  const [failed, setFailed] = useState(false)
  const name = displayName(game)
  if (!game.fiche?.logo || failed) return <h1 className="logo-text">{name}</h1>
  return <LogoImage src={game.fiche.logo} alt={name} onError={() => setFailed(true)} />
}

/** Logo d'une bannière ; un logo surtout sombre reçoit un halo clair pour rester lisible sur l'image. */
export function LogoImage({ src, alt, onError }: { src: string; alt: string; onError: () => void }) {
  const [light] = useLights([src])
  return <img decoding="async" className={'logo' + (isDarkLogo(light) ? ' logo-dark' : '')} src={src} alt={alt} onError={onError} />
}

/** Une seule icône de système par jaquette, sans liseré de temps de jeu. */
export function CoverBadges({ game }: { game: Game }) {
  return game.emulation ? <SystemIcon system={game.emulation.system} className="badge-platform" /> : <DeviceIcon system="pc" className="badge-platform" label={game.platform ? `PC · ${PLATFORM_NAMES[game.platform]}` : 'PC'} />
}

export function PlatformIcon({ platform, className = '' }: { platform: Platform; className?: string }) {
  return <DeviceIcon system="pc" className={className} label={`PC · ${PLATFORM_NAMES[platform]}`} />
}

export function SystemIcon({ system, className = '' }: { system: EmuSystem; className?: string }) {
  return <DeviceIcon system={system} className={className} />
}

/** Temps d'arrêt de la souris sur une jaquette animée avant de l'animer. */
const HOVER_ANIMATE_MS = 350

/** Mémorisée : redessinée seulement quand son jeu change (voir `reconcile`). */
export const GameTile = memo(function GameTile({ game, letter, meta, selected, large }: { game: Game; letter?: string; meta?: string; selected?: boolean; large?: boolean }) {
  const { go, run } = useActions()
  // Jaquette animée : fixe au repos, animée seulement quand la souris s'arrête dessus. La traverser ne la lance pas :
  // chaque passage relançait le chargement d'un fichier animé de plusieurs dizaines de Mo, puis l'annulait, et l'appli
  // gelait par à-coups. Les jaquettes fixes ne changent pas au survol : la tuile n'est pas redessinée.
  const [hover, setHover] = useState(false)
  const hoverTimer = useRef(0)
  useEffect(() => () => clearTimeout(hoverTimer.current), [])
  const enter = () => {
    if (game.fiche?.animated?.cover) hoverTimer.current = window.setTimeout(() => setHover(true), HOVER_ANIMATE_MS)
  }
  const leave = () => {
    clearTimeout(hoverTimer.current)
    setHover(false)
  }
  const cover = useVisual(game, 'cover', hover)
  const { onContextMenu, menu } = useGameMenu(game)
  const name = displayName(game)
  return (
    <div className={'tile' + (selected ? ' picked' : '')} data-id={game.id} aria-selected={selected} onContextMenu={onContextMenu} data-letter={letter} onMouseEnter={enter} onMouseLeave={leave}>
      <button
        className={'fav' + (game.favorite ? ' on' : '')}
        aria-label={game.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        aria-pressed={game.favorite}
        onClick={() => run(window.api.updateGame(game.id, { favorite: !game.favorite }))}
      >
        <Icon name="heart" size={16} />
      </button>
      <button className="tile-open" onClick={() => go({ page: 'game', id: game.id })}>
        <span className="cover-wrap">
          <Cover src={cover} title={name} missing={game.missing} sizes={large ? LARGE_COVER_SIZES : COVER_SIZES} />
          {!game.missing && <CoverBadges game={game} />}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span className="tile-name">{name}</span>
          {(meta || game.missing || game.playtimeSec > 0) && <span className="tile-meta">{meta ?? (game.missing ? (game.emulation ? 'Fichier introuvable' : 'Dossier introuvable') : playtime(game.playtimeSec))}</span>}
        </span>
      </button>
      {menu}
    </div>
  )
})

export function PlayButton({ game, label = 'Jouer' }: { game: Game; label?: string }) {
  const { state, run } = useApp()
  // Jeu de Plateforme désinstallé : c'est elle qui le réinstalle (Localiser n'aurait pas de sens).
  if (game.missing && game.platform)
    return (
      <button className="btn btn-play" onClick={() => run(window.api.reinstallGame(game.id), 'Installation demandée à la plateforme')}>
        <Icon name="download" /> Réinstaller
      </button>
    )
  if (game.missing)
    return (
      <button className="btn btn-play" onClick={() => run(window.api.relocateGame(game.id))}>
        <Icon name="folder" /> Localiser
      </button>
    )
  const isRunning = state.running?.gameId === game.id
  // Jeu émulé : l'émulateur est ouvert mais le jeu pas encore affiché.
  const starting = isRunning && state.running?.phase === 'starting'
  return (
    <button
      className={'btn btn-play' + (isRunning ? ' is-running' : '')}
      disabled={isRunning || !!state.running}
      // Message de succès seulement si le lancement a réussi (run affiche l'erreur sinon).
      onClick={() => run(window.api.launch(game.id), state.settings.minimizeToTray ? undefined : `${displayName(game)} est lancé`)}
    >
      {isRunning ? <span className="dot" /> : <Icon name="play" size={16} />}
      {starting ? 'Démarrage…' : isRunning ? 'En cours' : label}
    </button>
  )
}

/** Fenêtre de recherche d'une Fiche (Rapprochement manuel). */
export function MatchPicker({
  initial,
  title,
  gameId,
  search: customSearch,
  onPick,
  onClose
}: {
  initial: string
  title: string
  /** Jeu concerné : un jeu émulé ne cherche que parmi les jeux de sa console. */
  gameId?: string
  search?: (query: string) => Promise<MatchResult[]>
  onPick: (m: MatchResult) => void
  onClose: () => void
}) {
  const { run } = useApp()
  const [q, setQ] = useState(initial)
  const [results, setResults] = useState<MatchResult[] | null>(null)
  const [busy, setBusy] = useState(false)

  const search = async (term: string) => {
    if (!term.trim()) return
    setBusy(true)
    const r = await run(customSearch ? customSearch(term.trim()) : window.api.search(term.trim(), gameId))
    setResults(r ?? [])
    setBusy(false)
  }

  useEffect(() => {
    void search(initial)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal fade-in" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between">
          <h2>{title}</h2>
          <button className="btn btn-sm" aria-label="Fermer" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault()
            void search(q)
          }}
        >
          <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom du jeu" />
          <button className="btn btn-primary" disabled={busy}>
            <Icon name="search" size={16} /> Chercher
          </button>
        </form>
        <div className="results">
          {busy && <p className="muted">Recherche…</p>}
          {!busy && results?.length === 0 && <p className="muted">Aucun résultat. Essaie un autre nom.</p>}
          {!busy &&
            results?.map((m) => (
              <button key={m.source + m.id} className="result" onClick={() => onPick(m)}>
                <Cover src={m.coverUrl} title={m.title} />
                <span className="grow">
                  <b style={{ display: 'block' }}>{m.title}</b>
                  <small className="muted">
                    {m.year ?? ''} {m.source === 'igdb' ? 'IGDB' : 'Steam'}
                    {m.source === 'igdb' && m.steamAppId ? ' · aussi sur Steam' : ''}
                  </small>
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
