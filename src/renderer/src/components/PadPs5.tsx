// Mode manette, thème PS5 : Accueil en rangée de tuiles carrées, tuiles de la Bibliothèque et centre de contrôle.
import { LARGE_COVER_SIZES } from '@shared/thumbs'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Game } from '@shared/types'
import { ago, displayName, hue, playtime, size, sourceTag } from '../lib/format'
import { normalizeGenres } from '@shared/genres'
import type { Ps5Focus } from '../lib/ps5Home'
import { useSettled, useVisual, visual } from '../lib/visual'
import { Cover } from './common'
import { Icon, type IconName } from './Icon'
import appLogo from '../assets/logo.svg'
import { BatteryBadge, type Battery, type MenuItem } from './PadExtras'
import type { PanelItem } from './PadViews'
import type { Ps5CardKind } from './Ps5CardScreen'
import { mediaCount } from './PadMedia'

/** Carte d'activité sous les boutons du jeu (temps de jeu, présentation, captures…). */
export interface Ps5Card {
  key: string
  label: string
  value: string
  /** Ligne sous la valeur. */
  sub?: string
  /** Avancement de 0 à 1, en barre (comme les trophées de la console). */
  progress?: number
  image?: string
  run: () => void
}

/** Cartes à collectionner du jeu : celles obtenues sur celles de sa Série. */
export interface Ps5Collection {
  owned: number
  total: number
}

/**
 * Cartes d'activité du jeu choisi ; chacune ouvre l'écran qui en dit plus. « Ta progression » montre la Série de
 * cartes du jeu comme la console montre ses trophées (pourcentage et barre), sinon le temps de jeu.
 */
export function ps5Cards(g: Game, open: (kind: Ps5CardKind) => void, collection?: Ps5Collection | null, videos = 0): Ps5Card[] {
  const f = g.fiche
  const shots = f?.screenshots ?? []
  const time = g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Jamais joué'
  const last = g.lastPlayedAt ? ago(g.lastPlayedAt).toLowerCase() : undefined
  return [
    collection?.total
      ? {
          key: 'temps',
          label: 'Ta progression',
          value: `${Math.floor((collection.owned / collection.total) * 100)} %`,
          sub: `${collection.owned} / ${collection.total} cartes · ${time}`,
          progress: collection.owned / collection.total,
          run: () => open('progression')
        }
      : { key: 'temps', label: 'Ta progression', value: time, sub: last, run: () => open('progression') },
    {
      key: 'fiche',
      label: 'À propos du jeu',
      value: f?.genres.length ? normalizeGenres(f.genres).slice(0, 3).join(', ') : f?.developers.length ? f.developers.join(', ') : 'Présentation',
      image: visual(g, 'hero'),
      run: () => open('about')
    },
    // Vidéos (bande-annonce, gameplay) et captures ; le nombre de vidéos s'ajoute dès qu'il est connu.
    ...(shots.length || videos ? [{ key: 'captures', label: 'Captures', value: mediaCount(videos, shots.length), image: shots[0], run: () => open('captures') }] : []),
    ...(f?.requirements ? [{ key: 'config', label: 'Config requise', value: 'Ce qu’il faut pour jouer', run: () => open('config') }] : []),
    { key: 'collections', label: 'Collections', value: g.collectionIds?.length ? `Dans ${g.collectionIds.length} collection${g.collectionIds.length > 1 ? 's' : ''}` : 'Ajouter à une collection', run: () => open('collections') }
  ]
}

/** Tuile carrée : l'image du jeu et son logo (comme une icône de console), sinon le haut de sa jaquette. */
export const Ps5Tile = memo(function Ps5Tile({ game: g, focus, name = false }: { game: Game; focus: boolean; name?: boolean }) {
  const animate = useSettled(focus, 700) === true && focus
  const cover = useVisual(g, 'cover', animate)
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setLogoFailed(false), [g.fiche?.logo])
  const hero = visual(g, 'hero')
  const logo = g.fiche?.logo
  return (
    <div className={'ps5-tile' + (focus ? ' focus' : '') + (g.missing ? ' missing' : '')} data-id={g.id}>
      {hero && logo && !logoFailed ? (
        <div className="ps5-tile-art" style={{ ['--h' as string]: hue(displayName(g)) }}>
          <img decoding="async" loading="lazy" className="ps5-tile-bg" src={hero} alt="" />
          <img decoding="async" loading="lazy" className="ps5-tile-logo" src={logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
        </div>
      ) : (
        <Cover src={cover} title={displayName(g)} missing={g.missing} sizes={LARGE_COVER_SIZES} />
      )}
      {g.favorite && <span className="bp-fav">♥</span>}
      {name && focus && <span className="bp-card-name">{displayName(g)}</span>}
    </div>
  )
})

/**
 * Rangée de l'Accueil, mesurée sur la console : petites tuiles espacées de peu, tuile choisie plus grande et un peu
 * plus écartée de ses voisines, toujours au même endroit ; les jeux déjà passés restent visibles à sa gauche.
 * Mêmes valeurs que --ps5-tile, --ps5-gap et --ps5-gap-on dans ps5.css.
 */
const TILE = 106
const GAP = 10
const GAP_ON = 18
/** Cartes entières à l'écran une fois descendu dans les cartes (elles font alors --ps5-card-w-on de large). */
const CARDS_VISIBLE = 3

/** `ready` : avancement des cartes connu ; avant, pastilles et cartes attendent pour ne pas changer sous les yeux. */
export function Ps5Home({ row, total, focus, cards, ready, running }: { row: Game[]; total: number; focus: Ps5Focus; cards: Ps5Card[]; ready: boolean; running: boolean }) {
  const [logoFailed, setLogoFailed] = useState(false)
  const onLibrary = focus.tile >= row.length
  const g = onLibrary ? undefined : row[focus.tile]
  useEffect(() => setLogoFailed(false), [g?.id])
  if (!total) return <div className="bp-empty">Ta bibliothèque est vide.</div>
  const button = (i: number) => (focus.zone === 'buttons' && focus.button === i ? ' focus' : '')
  // Descendu dans les cartes, la page défile comme sur la console : la rangée sort par le haut, le jeu monte,
  // les cartes grandissent ; la rangée de cartes glisse pour garder la carte choisie à l'écran.
  const cardShift = focus.zone === 'cards' ? Math.max(0, focus.card - (CARDS_VISIBLE - 1)) : 0
  // La tuile choisie reste à la même place : la rangée glisse sous elle (sa marge en plus compte une fois).
  const shift = focus.tile * (TILE + GAP) + (GAP_ON - GAP)
  const progress = cards.find((c) => c.key === 'temps')?.progress
  const warn = g && (g.fiche?.controller === 'none' || g.missing)
  return (
    <section className={'ps5-home zone-' + focus.zone}>
      <div className="ps5-scroll">
        <div className="ps5-row" style={{ transform: `translateX(${-shift}px)` }}>
          {row.map((x, i) => (
            <div key={x.id} className={'ps5-slot' + (i === focus.tile ? ' on' : '')}>
              <Ps5Tile game={x} focus={i === focus.tile} />
              {/* Comme sur la console : le nom sous les petites tuiles, aligné sur la suivante, avec la plateforme en badge. */}
              {i === focus.tile && (
                <span className="ps5-tile-name">
                  {sourceTag(x) && <i className="ps5-badge">{sourceTag(x)}</i>}
                  <span>{displayName(x)}</span>
                </span>
              )}
            </div>
          ))}
          <div className={'ps5-slot' + (onLibrary ? ' on' : '')}>
            <div className={'ps5-tile ps5-lib-tile' + (onLibrary ? ' focus' : '')} aria-label="Bibliothèque de jeux">
              <Icon name="grid" size={onLibrary ? 56 : 36} />
            </div>
            {onLibrary && (
              <span className="ps5-tile-name">
                <span>Bibliothèque de jeux</span>
              </span>
            )}
          </div>
        </div>

        {g ? (
          <div className="ps5-hero fade-in" key={g.id}>
            {g.fiche?.logo && !logoFailed ? (
              <img decoding="async" className="ps5-logo" src={g.fiche.logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
            ) : (
              <h1 className="ps5-title">{displayName(g)}</h1>
            )}
            {warn && (
              <div className="ps5-meta">
                {g.fiche?.controller === 'none' && <span className="pill warn">Clavier et souris</span>}
                {g.missing && <span className="pill bad">Introuvable</span>}
              </div>
            )}
            <div className="ps5-buttons">
              <span className={'ps5-play' + button(0)}>{g.missing ? 'Introuvable' : running ? 'Reprendre' : 'Jouer'}</span>
              <span className={'ps5-more' + button(1)} aria-label="Plus d’options">
                <Icon name="more" size={30} />
              </span>
            </div>
          </div>
        ) : (
          <div className="ps5-hero fade-in" key="bibliotheque">
            <h1 className="ps5-title">Bibliothèque de jeux</h1>
            <div className="ps5-meta">
              <span>
                {total} jeu{total > 1 ? 'x' : ''} · filtres, collections et recherche
              </span>
            </div>
            <div className="ps5-buttons">
              <span className="ps5-play">Ouvrir</span>
            </div>
          </div>
        )}

        {/* À droite, à hauteur de Jouer : avancement (les cartes tiennent lieu de trophées) et temps de jeu. */}
        {g && ready && (
          <div className="ps5-pills fade-in" key={'infos-' + g.id}>
            {progress != null && (
              <span>
                <Icon name="trophy" size={22} /> {Math.floor(progress * 100)} %
              </span>
            )}
            <span>
              <Icon name="clock" size={22} /> {g.playtimeSec ? playtime(g.playtimeSec) : 'Jamais joué'}
            </span>
          </div>
        )}
      </div>

      {g && !!cards.length && (
        <div className="ps5-cards" key={'cartes-' + g.id} style={{ ['--shift' as string]: cardShift }}>
          {cards.map((c, i) => (
            <div
              key={c.key}
              className={'ps5-card' + (focus.zone === 'cards' && i === focus.card ? ' focus' : '') + (i < cardShift ? ' gone' : '') + (c.image ? ' has-image' : '') + (c.progress != null ? ' progress' : '')}
            >
              {c.image && <img decoding="async" loading="lazy" src={c.image} alt="" />}
              <span className="ps5-card-label">{c.label}</span>
              <b>{c.value}</b>
              {c.progress != null && (
                <span className="ps5-card-bar">
                  <i style={{ width: `${Math.round(c.progress * 100)}%` }} />
                </span>
              )}
              {c.sub && <small>{c.sub}</small>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/* ---------------- Menu « … » (options du jeu) ---------------- */

/** Ce qui peut ouvrir le menu, du plus précis au plus général. */
const PS5_ANCHORS = ['.ps5-more.focus', '.ps5-play.focus', '.ps5-card.focus', '.bp-lib-grid .ps5-tile.focus', '.ps5-row .ps5-tile.focus']

/**
 * Options du jeu façon PS5 : un petit menu ouvert à côté de ce qui est choisi (bouton « … », tuile, carte), au lieu
 * du grand panneau latéral. Il garde les classes du panneau (.bp-details, .bp-action) pour le défilement.
 */
export function Ps5OptionsMenu({ game: g, items, index, sub }: { game: Game; items: PanelItem[]; index: number; sub: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Dans l'ordre : la tuile de la rangée garde sa sélection pendant qu'on est sur les boutons ou les cartes.
    const anchor = PS5_ANCHORS.map((q) => document.querySelector(q)).find((x) => x)
    const w = el.offsetWidth
    const h = el.offsetHeight
    const W = window.innerWidth
    const H = window.innerHeight
    const m = 24
    const r = anchor?.getBoundingClientRect()
    if (!r) return setPos({ left: (W - w) / 2, top: (H - h) / 2 })
    // À droite de l'élément choisi, sinon à sa gauche ; aligné sur son haut, sans sortir de l'écran.
    const left = r.right + m + w <= W - m ? r.right + m : Math.max(m, r.left - m - w)
    setPos({ left, top: Math.min(Math.max(m, r.top), H - m - h) })
  }, [sub, items.length])
  return (
    <aside ref={ref} className="bp-details ps5-menu" role="menu" aria-label={`Options de ${displayName(g)}`} style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}>
      <div className="ps5-menu-head">
        <b>{sub ? 'Collections' : displayName(g)}</b>
        {!sub && <span>{[sourceTag(g), g.sizeBytes ? size(g.sizeBytes) : ''].filter(Boolean).join(' · ')}</span>}
      </div>
      <div className="bp-actions">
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

/* ---------------- Centre de contrôle (bouton PS) ---------------- */

const CC_ICONS: Record<string, IconName> = {
  back: 'play',
  stop: 'stop',
  resume: 'home',
  vol: 'volume',
  sortie: 'headphones',
  lottery: 'dice',
  power: 'power',
  opts: 'settings',
  overlay: 'chart',
  exit: 'exit'
}

/**
 * Menu rapide façon PS5 : une barre d'icônes en bas de l'écran (← → pour choisir), la valeur de l'icône choisie
 * dans une carte au-dessus (↑ ↓ pour la régler), et le sous-menu Alimentation en liste.
 */
export function Ps5ControlCenter({
  bar,
  barIndex,
  items,
  index,
  sub,
  running,
  clock,
  battery
}: {
  /** Icônes du menu principal (gardées affichées pendant le sous-menu Alimentation). */
  bar: MenuItem[]
  barIndex: number
  items: MenuItem[]
  index: number
  sub: 'main' | 'power'
  running?: { game: Game; hms: string }
  clock: string
  battery: Battery | null
}) {
  const current = sub === 'main' ? items[index] : undefined
  const level = current?.key === 'vol' ? Number(/(\d+)\s*%/.exec(current.value ?? '')?.[1] ?? NaN) : NaN
  return (
    <div className="ps5-cc-wrap">
      <div className="ps5-cc" role="menu" aria-label="Centre de contrôle">
        <div className="ps5-cc-cards">
          {running ? (
            <div className="ps5-cc-card game">
              <Cover src={visual(running.game, 'cover')} title={displayName(running.game)} />
              <div>
                <span className="ps5-card-label">En cours</span>
                <b>{displayName(running.game)}</b>
                <span className="mono">{running.hms}</span>
              </div>
            </div>
          ) : (
            <div className="ps5-cc-card brand">
              <img src={appLogo} alt="" draggable={false} />
              <div>
                <span className="ps5-card-label">AppJeux</span>
                <b>Mode manette</b>
              </div>
            </div>
          )}
          {sub === 'power' ? (
            <div className="ps5-cc-card list">
              <span className="ps5-card-label">Alimentation</span>
              {items.map((m, i) => (
                <div key={m.key} role="menuitem" className={'ps5-cc-line' + (i === index ? ' focus' : '') + (m.danger ? ' danger' : '')}>
                  {m.label}
                </div>
              ))}
            </div>
          ) : current?.value != null ? (
            <div className="ps5-cc-card value">
              <span className="ps5-card-label">{current.label}</span>
              <b>{current.value}</b>
              {!Number.isNaN(level) && (
                <span className="ps5-cc-meter">
                  <span style={{ width: `${level}%` }} />
                </span>
              )}
              {current.adjust && <small>↑ ↓ pour régler</small>}
            </div>
          ) : null}
        </div>
        <div className="ps5-cc-bar">
          <div className="ps5-cc-icons">
            {bar.map((m, i) => {
              const on = i === barIndex
              const focused = on && sub === 'main'
              return (
                <span key={m.key} role="menuitem" aria-label={m.label} aria-current={on || undefined} className={'ps5-cc-icon' + (focused ? ' focus' : on ? ' open' : '') + (m.danger ? ' danger' : '')}>
                  <Icon name={CC_ICONS[m.key] ?? 'more'} size={32} />
                  {focused && <span className="ps5-cc-tip">{m.label}</span>}
                </span>
              )
            })}
          </div>
          <div className="ps5-cc-status">
            {battery && <BatteryBadge b={battery} />}
            <b>{clock}</b>
          </div>
        </div>
      </div>
    </div>
  )
}
