import { createPortal } from 'react-dom'
import { memo, useEffect, useState } from 'react'
import { PLATFORM_NAMES, type Game, type MatchResult, type Platform } from '@shared/types'
import { useActions, useApp } from '../lib/app'
import { displayName, hue, playtime } from '../lib/format'
import { Icon } from './Icon'
import { useGameMenu } from './GameMenu'
import { visual } from '../lib/visual'

/** Jaquette avec visuel de secours (dégradé + titre) si l'image manque ou ne charge pas. */
export function Cover({
  src,
  fallback,
  title,
  missing,
  className = '',
  eager = false
}: {
  src?: string
  /** Image de secours (ex. visuel horizontal) si la jaquette ne charge pas. */
  fallback?: string
  title: string
  missing?: boolean
  className?: string
  /** Chargée tout de suite, même hors de la vue (bobine de la loterie, qui défile trop vite pour un chargement différé). */
  eager?: boolean
}) {
  const [failures, setFailures] = useState(0)
  useEffect(() => setFailures(0), [src])
  const current = [src, fallback].filter(Boolean)[failures]
  return (
    <div className={`cover ${missing ? 'missing' : ''} ${className}`} style={{ ['--h' as string]: hue(title) }}>
      <div className="fb">{title}</div>
      {current && <img decoding="async" key={current} src={current} alt="" loading={eager ? 'eager' : 'lazy'} onError={() => setFailures((f) => f + 1)} />}
      {missing && <div className="lost">Introuvable</div>}
    </div>
  )
}

/** Logo du jeu, ou son titre en grand si aucun logo n'est disponible. */
export function Logo({ game }: { game: Game }) {
  const [failed, setFailed] = useState(false)
  const name = displayName(game)
  if (!game.fiche?.logo || failed) return <h1 className="logo-text">{name}</h1>
  return <img decoding="async" className="logo" src={game.fiche.logo} alt={name} onError={() => setFailed(true)} />
}

/** Badges posés sur une jaquette : Plateforme, verdict de compatibilité, part du temps de jeu. */
export function CoverBadges({ game, maxPlaytime }: { game: Game; maxPlaytime?: number }) {
  const share = maxPlaytime ? Math.min(1, game.playtimeSec / maxPlaytime) : 0
  return (
    <>
      {game.platform && <PlatformIcon platform={game.platform} className="badge-platform" />}
      {share > 0 && (
        <span className="badge-time" title={`${playtime(game.playtimeSec)} de jeu`}>
          <i style={{ width: `${Math.max(4, share * 100)}%` }} />
        </span>
      )}
    </>
  )
}

const PLATFORM_GLYPH: Record<Platform, { letter: string; bg: string; fg: string }> = {
  steam: { letter: 'S', bg: '#1b2838', fg: '#66c0f4' },
  epic: { letter: 'E', bg: '#f2f2f2', fg: '#121212' },
  gog: { letter: 'G', bg: '#86328a', fg: '#ffffff' },
  ubisoft: { letter: 'U', bg: '#0070ff', fg: '#ffffff' },
  ea: { letter: 'EA', bg: '#ff4747', fg: '#ffffff' },
  battlenet: { letter: 'B', bg: '#148eff', fg: '#ffffff' },
  riot: { letter: 'R', bg: '#d13639', fg: '#ffffff' },
  xbox: { letter: 'X', bg: '#107c10', fg: '#ffffff' }
}

/** Petite pastille de la Plateforme d'un jeu, avec son nom en infobulle. */
export function PlatformIcon({ platform, className = '' }: { platform: Platform; className?: string }) {
  const g = PLATFORM_GLYPH[platform]
  return (
    <span className={'platform-icon ' + className} style={{ background: g.bg, color: g.fg }} title={PLATFORM_NAMES[platform]} aria-label={PLATFORM_NAMES[platform]}>
      {g.letter}
    </span>
  )
}

/** Légende des pastilles posées sur les jaquettes. */
export function CoverLegend() {
  return (
    <div className="cover-legend" aria-label="Légende des jaquettes">
      <span>
        <span className="verdict-icon ok">✓</span> Ton PC atteint la config recommandée
      </span>
      <span>
        <span className="verdict-icon warn">!</span> Seulement le minimum
      </span>
      <span>
        <span className="verdict-icon bad">✕</span> En dessous du minimum
      </span>
      <span>
        <span className="legend-bar" /> Part du temps de jeu
      </span>
      <span>
        <PlatformIcon platform="steam" /> Plateforme (Steam, Epic…)
      </span>
    </div>
  )
}

/** Mémorisée : redessinée seulement quand son jeu change (voir `reconcile`). */
export const GameTile = memo(function GameTile({ game, maxPlaytime, letter, meta, selected }: { game: Game; maxPlaytime?: number; letter?: string; meta?: string; selected?: boolean }) {
  const { go, run } = useActions()
  // Jaquette animée : fixe au repos, animée seulement au survol.
  const [hover, setHover] = useState(false)
  const { onContextMenu, menu } = useGameMenu(game)
  const name = displayName(game)
  return (
    <div className={'tile' + (selected ? ' picked' : '')} data-id={game.id} aria-selected={selected} onContextMenu={onContextMenu} data-letter={letter} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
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
          <Cover src={visual(game, 'cover', hover)} title={name} missing={game.missing} />
          {!game.missing && <CoverBadges game={game} maxPlaytime={maxPlaytime} />}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span className="tile-name">{name}</span>
          <span className="tile-meta">
            {meta ?? (game.missing ? 'Dossier introuvable' : game.playtimeSec ? playtime(game.playtimeSec) : 'Jamais joué')}
          </span>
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
      <button className="btn btn-play" onClick={() => run(window.api.reinstallGame(game.id), 'Installation demandée à la Plateforme')}>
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
  return (
    <button
      className={'btn btn-play' + (isRunning ? ' is-running' : '')}
      disabled={isRunning || !!state.running}
      // Message de succès seulement si le lancement a réussi (run affiche l'erreur sinon).
      onClick={() => run(window.api.launch(game.id), state.settings.minimizeToTray ? undefined : `${displayName(game)} est lancé`)}
    >
      {isRunning ? <span className="dot" /> : <Icon name="play" size={16} />}
      {isRunning ? 'En cours' : label}
    </button>
  )
}

/** Fenêtre de recherche d'une Fiche (Rapprochement manuel). */
export function MatchPicker({
  initial,
  title,
  onPick,
  onClose
}: {
  initial: string
  title: string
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
    const r = await run(window.api.search(term.trim()))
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
