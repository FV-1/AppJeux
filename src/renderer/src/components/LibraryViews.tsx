// Les trois vues de la Bibliothèque (grille, liste, bannières) et la barre A–Z.
import { memo, useState } from 'react'
import { PLATFORM_NAMES, type Game } from '@shared/types'
import { useActions, useApp } from '../lib/app'
import { ago, displayName, hue, playtime, size, sourceName } from '../lib/format'
import { Cover, CoverBadges } from './common'
import { useGameMenu } from './GameMenu'
import { Icon } from './Icon'
import { heroOf, visual } from '../lib/visual'
import { RatingText } from './GameStatus'

export type Sort = 'recent' | 'az' | 'time' | 'size' | 'added' | 'platform' | 'rating' | 'release'

/** Lettre de rangement d'un jeu pour la barre A–Z (« # » pour les chiffres et symboles). */
export function letterOf(g: Game): string {
  const c = displayName(g)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .charAt(0)
    .toUpperCase()
  return /[A-Z]/.test(c) ? c : '#'
}

/** Marque le premier jeu de chaque lettre, pour pouvoir y sauter. */
export function firstOfLetter(list: Game[]): Set<string> {
  const seen = new Set<string>()
  const ids = new Set<string>()
  for (const g of list) {
    const l = letterOf(g)
    if (!seen.has(l)) {
      seen.add(l)
      ids.add(g.id)
    }
  }
  return ids
}

/* ---------------- Liste ---------------- */

const COLUMNS: { key: Sort | null; label: string; className?: string }[] = [
  { key: 'az', label: 'Nom' },
  { key: 'platform', label: 'Plateforme' },
  { key: 'time', label: 'Temps de jeu', className: 'num' },
  { key: 'recent', label: 'Dernière session' },
  { key: 'rating', label: 'Note' },
  { key: 'size', label: 'Poids', className: 'num' }
]

export function ListView({
  games,
  sort,
  dir,
  onSort,
  picked
}: {
  games: Game[]
  sort: Sort
  dir: 1 | -1
  onSort: (key: Sort) => void
  picked?: Set<string>
}) {
  const firsts = firstOfLetter(games)
  // Ordre naturel : croissant pour le nom et la plateforme, décroissant pour les autres colonnes.
  const ascending = (sort === 'az' || sort === 'platform') === (dir === 1)
  // Colonne Note masquée tant qu'aucun jeu affiché n'est noté (sauf si on trie dessus).
  const rated = sort === 'rating' || games.some((g) => !!g.rating)
  return (
    <div className={'lib-list' + (rated ? '' : ' no-rating')} role="table" aria-label="Jeux">
      <div className="lib-row lib-head" role="row">
        {COLUMNS.filter((c) => rated || c.key !== 'rating').map((c) =>
          c.key ? (
            <button
              key={c.label}
              role="columnheader"
              aria-sort={sort === c.key ? (ascending ? 'ascending' : 'descending') : 'none'}
              className={'lib-th ' + (c.className ?? '') + (sort === c.key ? ' on' : '')}
              onClick={() => onSort(c.key!)}
            >
              {c.label}
              {sort === c.key && <Icon name="chevron" size={14} className={ascending ? 'up' : ''} />}
            </button>
          ) : (
            <span key={c.label} role="columnheader" className="lib-th">
              {c.label}
            </span>
          )
        )}
      </div>
      {games.map((g) => (
        <ListRow key={g.id} game={g} letter={firsts.has(g.id) ? letterOf(g) : undefined} selected={picked?.has(g.id)} rated={rated} />
      ))}
    </div>
  )
}

const ListRow = memo(function ListRow({ game: g, letter, selected, rated = true }: { game: Game; letter?: string; selected?: boolean; rated?: boolean }) {
  const { go } = useActions()
  const { onContextMenu, menu } = useGameMenu(g)
  return (
    <div
      className={'lib-row' + (g.missing ? ' missing' : '') + (selected ? ' picked' : '')}
      role="row"
      aria-selected={selected}
      data-id={g.id}
      tabIndex={0}
      data-letter={letter}
      onClick={() => go({ page: 'game', id: g.id })}
      onKeyDown={(e) => e.key === 'Enter' && go({ page: 'game', id: g.id })}
      onContextMenu={onContextMenu}
    >
      <span role="cell" className="lib-name">
        <Cover src={visual(g, 'cover')} title={displayName(g)} missing={g.missing} />
        <span className="grow" style={{ minWidth: 0 }}>
          <b>{displayName(g)}</b>
          {g.favorite && <span style={{ color: 'var(--heart)', marginLeft: 8 }}>♥</span>}
          {g.missing && <span className="pill bad" style={{ marginLeft: 8 }}>Introuvable</span>}
        </span>
      </span>
      <span role="cell" className="muted">
        {sourceName(g)}
      </span>
      <span role="cell" className="num">
        {playtime(g.playtimeSec)}
      </span>
      <span role="cell" className="muted">
        {g.lastPlayedAt ? ago(g.lastPlayedAt) : '—'}
      </span>
      {rated && (
        <span role="cell">
          <RatingText rating={g.rating} />
        </span>
      )}
      <span role="cell" className="num muted">
        {size(g.sizeBytes)}
      </span>
      {menu}
    </div>
  )
})

/* ---------------- Bannières ---------------- */

export function BannerView({ games, picked }: { games: Game[]; picked?: Set<string> }) {
  const { state } = useApp()
  const firsts = firstOfLetter(games)
  return (
    <div className="lib-banners">
      {games.map((g) => (
        <BannerCard key={g.id} game={g} letter={firsts.has(g.id) ? letterOf(g) : undefined} running={state.running?.gameId === g.id} busy={!!state.running} selected={picked?.has(g.id)} />
      ))}
    </div>
  )
}

const BannerCard = memo(function BannerCard({ game: g, letter, running, busy, selected }: { game: Game; letter?: string; running: boolean; busy: boolean; selected?: boolean }) {
  const { go, run } = useActions()
  const { onContextMenu, menu } = useGameMenu(g)
  const [logoFailed, setLogoFailed] = useState(false)
  const bg = heroOf(g)
  return (
    <div className={'banner' + (g.missing ? ' missing' : '') + (selected ? ' picked' : '')} data-id={g.id} aria-selected={selected} data-letter={letter} onContextMenu={onContextMenu} style={{ ['--h' as string]: hue(displayName(g)) }}>
      <button className="banner-open" onClick={() => go({ page: 'game', id: g.id })} aria-label={displayName(g)}>
        {bg && <img decoding="async" className="banner-img" src={bg} alt="" loading="lazy" />}
        <span className="banner-fade" />
        <span className="banner-logo">
          {g.fiche?.logo && !logoFailed ? (
            <img decoding="async" loading="lazy" src={g.fiche.logo} alt="" onError={() => setLogoFailed(true)} />
          ) : (
            <b>{displayName(g)}</b>
          )}
        </span>
        {!g.missing && <CoverBadges game={g} />}
      </button>
      <div className="banner-foot">
        <span className="banner-meta">
          <b>{displayName(g)}</b>
          {(g.playtimeSec > 0 || g.lastPlayedAt) && <span>
            {g.playtimeSec > 0 ? playtime(g.playtimeSec) : ''}
            {g.lastPlayedAt ? `${g.playtimeSec > 0 ? ' · ' : ''}${ago(g.lastPlayedAt).toLowerCase()}` : ''}
          </span>}
        </span>
        {g.missing && g.platform ? (
          <button className="btn btn-sm" onClick={() => run(window.api.reinstallGame(g.id), 'Installation demandée à la plateforme')}>
            <Icon name="download" size={15} /> Réinstaller
          </button>
        ) : g.missing ? (
          <button className="btn btn-sm" onClick={() => run(window.api.relocateGame(g.id))}>
            <Icon name="folder" size={15} /> Localiser
          </button>
        ) : (
          <button className="btn btn-sm btn-soft" disabled={busy} onClick={() => run(window.api.launch(g.id))}>
            {running ? <span className="dot" /> : <Icon name="play" size={13} />} {running ? 'En cours' : 'Jouer'}
          </button>
        )}
      </div>
      {menu}
    </div>
  )
})

/* ---------------- Barre A–Z ---------------- */

const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

export function AzRail({ available, onPick }: { available: Set<string>; onPick: (letter: string) => void }) {
  return (
    <nav className="az-rail" aria-label="Aller à la lettre">
      {LETTERS.map((l) => (
        <button key={l} disabled={!available.has(l)} onClick={() => onPick(l)} aria-label={l === '#' ? 'Chiffres et symboles' : `Lettre ${l}`}>
          {l}
        </button>
      ))}
    </nav>
  )
}
