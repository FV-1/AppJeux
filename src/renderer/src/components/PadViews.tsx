// Mode manette : éléments d'affichage (jaquettes, grille de la Bibliothèque, panneau d'actions, Fiche complète).
import { LARGE_COVER_SIZES } from '@shared/thumbs'
import { normalizeGenres } from '@shared/genres'
import { formatReleaseDate } from '@shared/dates'
import { memo, useEffect, useRef, useState, type RefObject } from 'react'
import { PLATFORM_NAMES, type Game } from '@shared/types'
import { useSettled, useVisual, visual } from '../lib/visual'
import { ago, displayName, hue, playtime, size, sourceName, sourceTag } from '../lib/format'
import { glyph, type PadStyle } from '../lib/gamepad'
import { RequirementsTable } from './FicheParts'
import { Description } from './Description'
import { Cover } from './common'
import { Icon } from './Icon'
import { useDescription } from '../lib/description'
import { useGridWindow } from '../lib/padGrid'
import { PadBtn } from './PadExtras'
import { Ps5Tile } from './PadPs5'

export const GAP = 26
export const GRID_W = 172
export const GRID_GAP = 28
/**
 * Largeur des tuiles carrées (thème PS5) : elles remplissent toute la largeur entre les marges, comme sur la console,
 * au lieu de laisser un vide à droite. Même calcul de marges que useCols.
 */
function squareWidth(cols: number): number {
  const w = window.innerWidth
  return Math.max(GRID_W, Math.floor((w - 2 * Math.max(56, w * 0.05) - (cols - 1) * GRID_GAP) / cols))
}
/**
 * Hauteur d'une rangée de jaquettes (portrait 2:3, nom du jeu choisi dessous). Les jaquettes gardent leur largeur (plus
 * grandes, le nom du jeu choisi sur la seconde rangée sortait de l'écran) : la largeur restante va entre les colonnes.
 */
export const GRID_ROW = Math.round((GRID_W * 3) / 2) + GRID_GAP + 30

export interface PanelItem {
  key: string
  label: string
  hint?: string
  checked?: boolean
  /** Valeur affichée à droite, réglable avec ← → via adjust. */
  value?: string
  adjust?: (step: number) => void
  /** Action du bouton X sur cette ligne (ex. renommer une collection). */
  alt?: () => void
  run: () => void
}

export interface Chip {
  key: string
  label: string
}

export const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const letterOf = (g: Game) => {
  const c = norm(displayName(g)).charAt(0).toUpperCase()
  return /[A-Z]/.test(c) ? c : '#'
}

export const Card = memo(function Card({ game: g, focus, width }: { game: Game; focus: boolean; width: number }) {
  // La jaquette animée ne démarre que si la sélection reste dessus un instant.
  const animate = useSettled(focus, 700) === true && focus
  const cover = useVisual(g, 'cover', animate)
  return (
    <div className={'bp-card' + (focus ? ' focus' : '')} style={{ width }}>
      <Cover src={cover} title={displayName(g)} missing={g.missing} sizes={LARGE_COVER_SIZES} />
      {g.favorite && <span className="bp-fav">♥</span>}
      {focus && <span className="bp-card-name">{displayName(g)}</span>}
    </div>
  )
})

/** Le jeu sélectionné, en grand. */
export function Spotlight({ game: g, style, running }: { game: Game; style: PadStyle; running: boolean }) {
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setLogoFailed(false), [g.id])
  return (
    <section className="bp-spot fade-in" key={g.id} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {g.fiche?.logo && !logoFailed ? (
        <img decoding="async" className="bp-logo" src={g.fiche.logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
      ) : (
        <h1 className="bp-title">{displayName(g)}</h1>
      )}
      <div className="bp-meta">
        {sourceTag(g) && <span className="bp-chip">{sourceTag(g)}</span>}
        <span>
          {g.playtimeSec ? (
            <>
              <b>{playtime(g.playtimeSec)}</b> de jeu
            </>
          ) : (
            <b>Jamais joué</b>
          )}
        </span>
        {g.lastPlayedAt && <span>Dernière session {ago(g.lastPlayedAt).toLowerCase()}</span>}
        {g.fiche?.controller === 'none' && <span className="pill warn" title="Ce jeu ne se joue pas à la manette">Clavier et souris</span>}
        {g.fiche?.controller === 'partial' && <span className="pill" title="Manette prise en charge partiellement">Manette partielle</span>}
        {g.missing && <span className="pill bad">Introuvable</span>}
      </div>
      {g.fiche?.summary && <p className="bp-summary">{g.fiche.summary}</p>}
      <div className="bp-cta">
        <span className="bp-cta-play">
          <PadBtn k="a" label="A" style={style} /> {g.missing ? 'Introuvable' : running ? 'Reprendre' : 'Jouer'}
        </span>
        <span className="bp-cta-more">
          <PadBtn k="y" label="Y" style={style} /> Actions
        </span>
      </div>
    </section>
  )
}

export function LibraryGrid({
  games,
  index,
  gridFocus,
  cols,
  sort,
  chips,
  bar,
  filter,
  query,
  letter,
  square = false
}: {
  games: Game[]
  index: number
  gridFocus: boolean
  cols: number
  sort: string
  chips: Chip[]
  bar: number | null
  filter: string
  query: string
  /** Lettre atteinte avec LT / RT, montrée un instant au milieu de l'écran (`n` relance l'apparition). */
  letter?: { l: string; n: number } | null
  /** Tuiles carrées (thème PS5) plutôt que des jaquettes. */
  square?: boolean
}) {
  const tileW = square ? squareWidth(cols) : GRID_W
  const rowH = square ? tileW + GRID_GAP + 30 : GRID_ROW
  const rowOf = Math.floor(index / cols)
  const { firstRow, ref: gridRef, style: scroll } = useGridWindow<HTMLDivElement>(rowOf, rowH)
  const start = firstRow * cols
  const end = Math.min(games.length, (rowOf + Math.ceil(window.innerHeight / rowH) + 2) * cols)
  const barRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bar != null) barRef.current?.children[bar]?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [bar])
  return (
    <section className="bp-lib fade-in">
      <div className="bp-lib-head">
        <h1>Bibliothèque</h1>
        <span className="muted">
          {games.length} jeu{games.length > 1 ? 'x' : ''} · tri : {sort}
        </span>
      </div>
      {letter && (
        <div key={letter.n} className="bp-letter-flash" aria-hidden="true">
          {letter.l}
        </div>
      )}
      <div className={'bp-lib-bar' + (bar != null ? ' active' : '')} ref={barRef}>
        {chips.map((c, i) => (
          <span
            key={c.key}
            className={
              'bp-lib-chip' +
              (c.key === 'search' ? ' search' : '') +
              ((c.key === 'search' ? !!query : c.key === filter) ? ' on' : '') +
              (i === bar ? ' focus' : '')
            }
          >
            {c.key === 'search' && <Icon name="search" size={16} />}
            {c.key === 'search' && query ? `« ${query} »` : c.label}
          </span>
        ))}
      </div>
      <div className="bp-lib-viewport">
        {games.length ? (
          <div
            className="bp-lib-grid"
            ref={gridRef}
            style={{ gridTemplateColumns: `repeat(${cols}, ${tileW}px)`, justifyContent: 'space-between', ...scroll }}
          >
            {games.slice(start, end).map((x, i) =>
              square ? (
                <Ps5Tile key={x.id} game={x} focus={gridFocus && start + i === index} name />
              ) : (
                <Card key={x.id} game={x} focus={gridFocus && start + i === index} width={tileW} />
              )
            )}
          </div>
        ) : (
          <p className="bp-help">Aucun jeu ne correspond à ce filtre.</p>
        )}
      </div>
    </section>
  )
}

export function ActionPanel({ game: g, items, index, sub }: { game: Game; items: PanelItem[]; index: number; sub: boolean }) {
  return (
    <aside className="bp-details fade-in">
      <div className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Cover src={g.fiche?.cover} title={displayName(g)} missing={g.missing} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <h2>{displayName(g)}</h2>
          <span className="muted">{sourceName(g)}</span>
        </div>
      </div>
      <dl>
        <dt>Temps de jeu</dt>
        <dd>{playtime(g.playtimeSec)}</dd>
        <dt>Dernière session</dt>
        <dd>{g.lastPlayedAt ? `${ago(g.lastPlayedAt)} · ${playtime(g.lastSessionSec ?? 0)}` : '—'}</dd>
        <dt>Poids</dt>
        <dd>{size(g.sizeBytes)}</dd>
        {!!g.fiche?.genres.length && (
          <>
            <dt>Genres</dt>
            <dd>{normalizeGenres(g.fiche.genres).slice(0, 3).join(', ')}</dd>
          </>
        )}
      </dl>
      {sub && <span className="label-up">Collections</span>}
      <div className="bp-actions" role="menu">
        {items.map((it, i) => (
          <div key={it.key} className={'bp-action' + (i === index ? ' focus' : '')} role="menuitem">
            {it.checked != null && <span className={'bp-check' + (it.checked ? ' on' : '')}>{it.checked ? '✓' : ''}</span>}
            <span className="grow">{it.label}</span>
            {it.value != null && (
              <span className="bp-stepper">
                <Icon name="back" size={16} />
                <b>{it.value}</b>
                <Icon name="forward" size={16} />
              </span>
            )}
            {it.hint && <span className="bp-hint">{it.hint}</span>}
          </div>
        ))}
      </div>
    </aside>
  )
}

const FICHE_TABS = ['Présentation', 'Médias', 'Config requise']

/** Fiche complète d'un jeu, lisible et navigable à la manette. */
export function FicheView({
  game: g,
  tab,
  shot,
  bodyRef,
  style
}: {
  game: Game
  tab: number
  shot: number
  bodyRef: RefObject<HTMLDivElement | null>
  style: PadStyle
}) {
  const desc = useDescription(g)
  const [logoFailed, setLogoFailed] = useState(false)
  const f = g.fiche
  const shots = f?.screenshots ?? []
  return (
    <section className="bp-fiche fade-in">
      <div className="bp-fiche-head">
        {f?.logo && !logoFailed ? (
          <img decoding="async" className="bp-fiche-logo" src={f.logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
        ) : (
          <h1 className="bp-title" style={{ fontSize: 44 }}>
            {displayName(g)}
          </h1>
        )}
        <div className="bp-meta">
          {sourceTag(g) && <span className="bp-chip">{sourceTag(g)}</span>}
          <span>
            {g.playtimeSec ? (
              <>
                <b>{playtime(g.playtimeSec)}</b> de jeu
              </>
            ) : (
              <b>Jamais joué</b>
            )}
          </span>
          <span>{size(g.sizeBytes)}</span>
          {g.favorite && <span style={{ color: 'var(--heart)' }}>♥ Favori</span>}
        </div>
        <nav className="bp-fiche-tabs">
          <i className="pad-btn lr">{glyph('LB', style)}</i>
          {FICHE_TABS.map((t, i) => (
            <span key={t} className={'bp-tab' + (i === tab ? ' on' : '')}>
              {t}
            </span>
          ))}
          <i className="pad-btn lr">{glyph('RB', style)}</i>
        </nav>
      </div>
      <div className={'bp-fiche-body' + (tab === 1 && shots.length ? ' media' : '')} ref={bodyRef}>
        {tab === 0 && (
          <div className="bp-fiche-pres">
            <Description full summary={f?.summary} html={desc.html} text={desc.text} empty="Aucune présentation pour ce jeu." footnote={f?.descriptionSource === 'wikipedia' ? 'Présentation tirée de Wikipédia (licence CC BY-SA)' : undefined} />
            <aside className="bp-fiche-aside">
              {!!f?.developers.length && (
                <div>
                  <span className="label-up">Développeur</span>
                  <b>{f.developers.join(', ')}</b>
                </div>
              )}
              {!!f?.publishers.length && (
                <div>
                  <span className="label-up">Éditeur</span>
                  <b>{f.publishers.join(', ')}</b>
                </div>
              )}
              {f?.releaseDate && (
                <div>
                  <span className="label-up">Sortie</span>
                  <b>{formatReleaseDate(f.releaseDate)}</b>
                </div>
              )}
              {!!f?.genres.length && (
                <div>
                  <span className="label-up">Genres</span>
                  <b>{normalizeGenres(f.genres).join(', ')}</b>
                </div>
              )}
              <div>
                <span className="label-up">Dernière session</span>
                <b>{g.lastPlayedAt ? `${ago(g.lastPlayedAt)} · ${playtime(g.lastSessionSec ?? 0)}` : '—'}</b>
              </div>
            </aside>
          </div>
        )}
        {tab === 1 &&
          (shots.length ? (
            <div className="bp-shots">
              <img decoding="async" key={shots[shot]} className="bp-shot fade-in" src={shots[shot]} alt="" />
              <ShotStrip shots={shots} index={shot} />
            </div>
          ) : (
            <p className="bp-help">Aucune capture d'écran pour ce jeu.</p>
          ))}
        {tab === 2 &&
          (f?.requirements ? (
            <RequirementsTable req={f.requirements} drive={g.folder} installed openDetails />
          ) : (
            <p className="bp-help">Config requise non disponible pour ce jeu.</p>
          ))}
      </div>
    </section>
  )
}

/** Vignettes des captures sur une seule ligne, qui défile pour garder la capture choisie en vue. */
export function ShotStrip({ shots, index }: { shots: string[]; index: number }) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    strip.current?.children[index]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [index])
  return (
    <div className="bp-shot-strip" ref={strip}>
      {shots.map((x, i) => (
        <img decoding="async" loading="lazy" key={x} src={x} alt="" className={i === index ? 'on' : ''} />
      ))}
      <span className="bp-shot-count">
        {index + 1} / {shots.length}
      </span>
    </div>
  )
}
