// Thème PS5 : écran plein d'une carte d'activité du jeu (Ta progression, À propos, Captures, Config requise, Collections).
// On n'en sort que par Retour : pas d'onglets, pas de barre du haut, ni Jouer ni Actions. BigPicture garde B et transmet
// les autres touches (`command`) ; chaque écran s'en sert pour lui seul et annonce sa légende.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type RefObject } from 'react'
import type { Game, RequirementRow } from '@shared/types'
import { checkForRow, kindOf, type Verdict } from '@shared/compat'
import { formatReleaseDate } from '@shared/dates'
import { normalizeGenres } from '@shared/genres'
import { useGameCards } from '../lib/cards'
import { useDescription } from '../lib/description'
import { ago, displayName, playtime, size } from '../lib/format'
import type { PadAction } from '../lib/gamepad'
import type { LegendItem } from '../lib/padLegend'
import { visual } from '../lib/visual'
import { Description } from './Description'
import { CONFIDENCE_TEXT, KIND_TEXT, LEVEL_TEXT, mine, useHardware, usePcVerdict } from './FicheParts'
import { gameSessionStats } from './PadGameStats'
import { TradingCard } from './TradingCard'

export type Ps5CardKind = 'progression' | 'about' | 'captures' | 'config' | 'collections'

export const PS5_CARD_TITLES: Record<Ps5CardKind, string> = {
  progression: 'Ta progression',
  about: 'À propos du jeu',
  captures: 'Captures',
  config: 'Config requise',
  collections: 'Collections'
}

export interface Ps5CardCommand {
  key: PadAction
  n: number
}

/** Ligne de l'écran Collections : une collection à cocher, ou « Nouvelle collection » (sans `checked`). */
export interface CollectionChoice {
  key: string
  label: string
  checked?: boolean
  run: () => void
  alt?: () => void
}

type Sound = (kind: 'move' | 'select' | 'back' | 'tab') => void
type Keys = MutableRefObject<(k: PadAction) => void>
type Legend = (items: LegendItem[]) => void

const BACK: LegendItem = ['b', 'B', 'Retour']

const capitalize = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** Haut / bas font défiler d'un pas, LT / RT d'une page. */
function scrollBody(el: HTMLElement | null, k: PadAction): void {
  if (!el || !['up', 'down', 'lt', 'rt'].includes(k)) return
  const page = k === 'lt' || k === 'rt'
  el.scrollBy?.({ top: (k === 'up' || k === 'lt' ? -1 : 1) * (page ? el.clientHeight * 0.85 : 220), behavior: 'smooth' })
}

/** Le contenu dépasse-t-il de sa boîte (légende « Défiler » seulement dans ce cas) ? */
function useOverflow(ref: RefObject<HTMLElement | null>, axis: 'x' | 'y', deps: unknown[]): boolean {
  const [over, setOver] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return setOver(false)
    const check = () => setOver(axis === 'y' ? el.scrollHeight > el.clientHeight + 2 : el.scrollWidth > el.clientWidth + 2)
    check()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    return () => ro?.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return over
}

export function Ps5CardScreen({
  kind,
  game: g,
  serie,
  collections,
  command,
  onLegend,
  play
}: {
  kind: Ps5CardKind
  game: Game
  /** Avancement de la Série de cartes du jeu (null : pas de Série ou cartes désactivées). */
  serie: { owned: number; total: number } | null
  collections: CollectionChoice[]
  command: Ps5CardCommand | null
  onLegend: Legend
  play: Sound
}) {
  const keys = useRef<(k: PadAction) => void>(() => undefined)
  // Une commande déjà traitée avant l'ouverture (même compteur) n'est pas rejouée.
  const last = useRef(command?.n ?? 0)
  useEffect(() => {
    if (!command || command.n === last.current) return
    last.current = command.n
    keys.current(command.key)
  }, [command])
  const [bodyLegend, setBodyLegend] = useState<LegendItem[]>([])
  const legendKey = JSON.stringify(bodyLegend)
  useEffect(() => onLegend([...bodyLegend, BACK]), [legendKey, onLegend]) // eslint-disable-line react-hooks/exhaustive-deps
  const [logoFailed, setLogoFailed] = useState(false)
  const logo = g.fiche?.logo
  const hero = visual(g, 'hero') ?? visual(g, 'cover')
  const title = PS5_CARD_TITLES[kind]
  return (
    <section className={'ps5-cv kind-' + kind} role="dialog" aria-label={`${title}, ${displayName(g)}`}>
      {kind !== 'captures' && hero && <img decoding="async" className="ps5-cv-bg" src={hero} alt="" />}
      <header className="ps5-cv-head">
        {logo && !logoFailed ? (
          <img decoding="async" className="ps5-cv-logo" src={logo} alt={displayName(g)} onError={() => setLogoFailed(true)} />
        ) : (
          <span className="ps5-cv-name">{displayName(g)}</span>
        )}
        <span className="ps5-cv-sep" aria-hidden="true" />
        <h1>{title}</h1>
      </header>
      {kind === 'progression' && <ProgressionBody game={g} serie={serie} keys={keys} legend={setBodyLegend} play={play} />}
      {kind === 'about' && <AboutBody game={g} keys={keys} legend={setBodyLegend} />}
      {kind === 'captures' && <CapturesBody game={g} keys={keys} legend={setBodyLegend} play={play} />}
      {kind === 'config' && <ConfigBody game={g} keys={keys} legend={setBodyLegend} />}
      {kind === 'collections' && <CollectionsBody game={g} items={collections} keys={keys} legend={setBodyLegend} play={play} />}
    </section>
  )
}

/* ---------- Ta progression ---------- */

function ProgressionBody({ game: g, serie, keys, legend, play }: { game: Game; serie: { owned: number; total: number } | null; keys: Keys; legend: Legend; play: Sound }) {
  const stats = useMemo(() => gameSessionStats(g), [g])
  const { data } = useGameCards(serie ? g.id : null)
  const series = data?.series
  // Cartes obtenues d'abord (la progression se voit), puis les manquantes, chacune dans l'ordre de la Série.
  const owned = data?.owned
  const cards = useMemo(() => [...(series?.cards ?? [])].sort((a, b) => Number(!owned?.[a.id]) - Number(!owned?.[b.id]) || a.n - b.n), [series, owned])
  const row = useRef<HTMLDivElement>(null)
  const scrollable = useOverflow(row, 'x', [cards.length])
  keys.current = (k) => {
    const el = row.current
    if ((k === 'left' || k === 'right') && el && scrollable) {
      play('move')
      el.scrollBy?.({ left: (k === 'right' ? 1 : -1) * el.clientWidth * 0.8, behavior: 'smooth' })
    }
  }
  useEffect(() => legend(scrollable ? [['lr', '← →', 'Cartes']] : []), [scrollable, legend])
  const pct = serie?.total ? Math.floor((serie.owned / serie.total) * 100) : 0
  const max = Math.max(1, ...stats.activity)
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
  return (
    <div className="ps5-cv-body ps5-cv-prog">
      <div className="ps5-cv-prog-top">
        {serie?.total ? (
          <div className="ps5-cv-big">
            <b>{pct} %</b>
            <span className="ps5-cv-bar">
              <i style={{ width: `${(serie.owned / serie.total) * 100}%` }} />
            </span>
            <span className="ps5-cv-sub">
              {serie.owned} carte{serie.owned > 1 ? 's' : ''} sur {serie.total} dans la série {series?.title ?? displayName(g)}
            </span>
          </div>
        ) : (
          <div className="ps5-cv-big">
            <b>{g.playtimeSec ? playtime(g.playtimeSec) : 'Jamais joué'}</b>
            {!!g.playtimeSec && <span className="ps5-cv-sub">de jeu au total</span>}
          </div>
        )}
        <dl className="ps5-cv-stats">
          {!!serie?.total && (
            <div>
              <dt>Temps de jeu</dt>
              <dd>{g.playtimeSec ? playtime(g.playtimeSec) : '—'}</dd>
            </div>
          )}
          <div>
            <dt>Sessions</dt>
            <dd>{stats.sessions.length || '—'}</dd>
          </div>
          <div>
            <dt>Dernière partie</dt>
            <dd>{g.lastPlayedAt ? ago(g.lastPlayedAt) : '—'}</dd>
          </div>
        </dl>
      </div>
      {!!serie?.total && (
        <section className="ps5-cv-section">
          <div className="ps5-cv-section-head">
            <h2>Cartes de la série</h2>
            <span>
              {serie.owned} obtenue{serie.owned > 1 ? 's' : ''} · {serie.total - serie.owned} à trouver
            </span>
          </div>
          <div className="ps5-cv-cards" ref={row}>
            {series &&
              cards.map((c) => <TradingCard key={c.id} card={c} title={series.title} total={cards.length} owned={owned?.[c.id]} />)}
          </div>
        </section>
      )}
      <section className="ps5-cv-section">
        <div className="ps5-cv-section-head">
          <h2>Activité des 14 derniers jours</h2>
        </div>
        {stats.sessions.length ? (
          <div className="ps5-cv-chart">
            {stats.activity.map((sec, i) => (
              <div key={stats.days[i]}>
                <small>{sec ? playtime(Math.max(60, Math.round(sec))) : ''}</small>
                <span className="ps5-cv-col">
                  <i className={sec ? 'on' : ''} style={sec ? { height: `${Math.max(5, (sec / max) * 100)}%` } : undefined} />
                </span>
                <span>{capitalize(weekday.format(stats.days[i]).replace('.', ''))}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="ps5-cv-empty">Aucune session enregistrée par AppJeux pour ce jeu. Le temps total peut venir du compteur Steam.</p>
        )}
      </section>
    </div>
  )
}

/* ---------- À propos du jeu ---------- */

function AboutBody({ game: g, keys, legend }: { game: Game; keys: Keys; legend: Legend }) {
  const desc = useDescription(g)
  const f = g.fiche
  const body = useRef<HTMLDivElement>(null)
  const scrollable = useOverflow(body, 'y', [desc.html, desc.text, f?.summary])
  keys.current = (k) => scrollBody(body.current, k)
  useEffect(() => legend(scrollable ? [['lr', '↑ ↓', 'Défiler']] : []), [scrollable, legend])
  const devs = f?.developers ?? []
  const pubs = f?.publishers ?? []
  const same = devs.length > 0 && devs.join('|') === pubs.join('|')
  const info: [string, string][] = [
    ...(same ? ([['Développeur et éditeur', devs.join(', ')]] as [string, string][]) : []),
    ...(!same && devs.length ? ([['Développeur', devs.join(', ')]] as [string, string][]) : []),
    ...(!same && pubs.length ? ([['Éditeur', pubs.join(', ')]] as [string, string][]) : []),
    ...(f?.releaseDate ? ([['Sortie', formatReleaseDate(f.releaseDate)]] as [string, string][]) : []),
    ...(g.sizeBytes ? ([['Taille sur le disque', size(g.sizeBytes)]] as [string, string][]) : []),
    ['Ton temps de jeu', g.playtimeSec ? `${playtime(g.playtimeSec)}${g.lastPlayedAt ? ` · dernière partie ${ago(g.lastPlayedAt).toLowerCase()}` : ''}` : 'Jamais joué']
  ]
  const hero = visual(g, 'hero')
  return (
    <div className="ps5-cv-body ps5-cv-about">
      <div className="ps5-cv-text" ref={body}>
        <div>
          {!!f?.genres.length && <p className="ps5-cv-genres">{normalizeGenres(f.genres).join(' · ')}</p>}
          <Description
            full
            summary={f?.summary}
            html={desc.html}
            text={desc.text}
            empty="Aucune présentation pour ce jeu."
            footnote={f?.descriptionSource === 'wikipedia' ? 'Présentation tirée de Wikipédia (licence CC BY-SA)' : undefined}
          />
        </div>
      </div>
      <aside className="ps5-cv-info">
        {hero && <img decoding="async" className="ps5-cv-banner" src={hero} alt="" />}
        <dl>
          {info.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  )
}

/* ---------- Captures ---------- */

/** Temps pendant lequel la bande de vignettes reste affichée après un changement de capture. */
export const STRIP_MS = 2500

function CapturesBody({ game: g, keys, legend, play }: { game: Game; keys: Keys; legend: Legend; play: Sound }) {
  const shots = g.fiche?.screenshots ?? []
  const [index, setIndex] = useState(0)
  const i = Math.min(index, Math.max(0, shots.length - 1))
  const [strip, setStrip] = useState(true)
  useEffect(() => {
    setStrip(true)
    const t = setTimeout(() => setStrip(false), STRIP_MS)
    return () => clearTimeout(t)
  }, [i])
  keys.current = (k) => {
    if ((k === 'left' || k === 'right') && shots.length > 1) {
      play('move')
      setIndex((x) => (x + (k === 'right' ? 1 : -1) + shots.length) % shots.length)
    }
  }
  useEffect(() => legend(shots.length > 1 ? [['lr', '← →', 'Image']] : []), [shots.length, legend])
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    stripRef.current?.children[i]?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [i])
  if (!shots.length) return <p className="ps5-cv-body ps5-cv-empty">Aucune capture d'écran pour ce jeu.</p>
  return (
    <div className="ps5-cv-shots">
      <img decoding="async" key={shots[i]} className="ps5-cv-shot" src={shots[i]} alt={`Capture ${i + 1} sur ${shots.length}`} />
      <span className="ps5-cv-count">
        {i + 1} / {shots.length}
      </span>
      <div className={'ps5-cv-strip' + (strip ? '' : ' hide')} ref={stripRef}>
        {shots.map((x, k) => (
          <button key={x} type="button" className={k === i ? 'on' : ''} aria-label={`Capture ${k + 1}`} onClick={() => setIndex(k)}>
            <img decoding="async" loading="lazy" src={x} alt="" />
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- Config requise ---------- */

/** Ce qui explique le verdict, en une phrase (rien quand la config recommandée est atteinte). */
export function verdictReason(v: Verdict, hasRec: boolean): string | undefined {
  const names = (level: Verdict['level']) => [...new Set(v.checks.filter((c) => c.level === level).map((c) => KIND_TEXT[c.kind]))].join(', ')
  if (v.level === 'below') return `En dessous du minimum : ${names('below').toLowerCase()}.`
  if (v.level === 'min' && !hasRec) return 'Le jeu ne publie pas de config recommandée : AppJeux ne peut rien dire au-delà du minimum.'
  if (v.level === 'min') return `En dessous de la config recommandée : ${names('min').toLowerCase()}.`
  return undefined
}

type RowState = { cls: 'ok' | 'warn' | 'bad' | 'none'; icon: string; text: string }

/** État d'une ligne : le minimum suffit quand le jeu ne donne pas de recommandée pour elle. */
function rowState(v: Verdict | null, label: string): RowState {
  const c = v ? checkForRow(v, label) : undefined
  if (!c || c.level === 'unknown') {
    if (kindOf(label) === 'storage') return { cls: 'ok', icon: '✓', text: 'Installé' }
    return { cls: 'none', icon: '–', text: 'Non vérifié' }
  }
  if (c.level === 'below') return { cls: 'bad', icon: '✕', text: 'Insuffisant' }
  if (c.level === 'rec') return { cls: 'ok', icon: '✓', text: 'Recommandée' }
  return c.rec ? { cls: 'warn', icon: '!', text: 'Minimum' } : { cls: 'ok', icon: '✓', text: 'OK' }
}

function ConfigBody({ game: g, keys, legend }: { game: Game; keys: Keys; legend: Legend }) {
  const req = g.fiche?.requirements
  const v = usePcVerdict(req, { drive: g.folder, installed: true })
  const hw = useHardware()
  const body = useRef<HTMLDivElement>(null)
  const scrollable = useOverflow(body, 'y', [req, v])
  keys.current = (k) => scrollBody(body.current, k)
  useEffect(() => legend(scrollable ? [['lr', '↑ ↓', 'Défiler']] : []), [scrollable, legend])
  if (!req) return <p className="ps5-cv-body ps5-cv-empty">Config requise non disponible pour ce jeu.</p>
  const rows = [...req.minimum, ...req.recommended]
  const labels = [...new Set(rows.filter((r) => r.label !== 'Note').map((r) => r.label))]
  const notes = [...new Set(rows.filter((r) => r.label === 'Note').map((r) => r.value))]
  const hasRec = req.recommended.some((r) => r.label !== 'Note')
  const val = (list: RequirementRow[], label: string) => list.find((r) => r.label === label)?.value ?? '—'
  const level = v ? LEVEL_TEXT[v.level] : undefined
  const reason = v ? verdictReason(v, hasRec) : undefined
  return (
    <div className="ps5-cv-body ps5-cv-config" ref={body}>
      <div>
        {v && level && (
          <div className="ps5-cv-verdict">
            <span className={'ps5-cv-icon big ' + level.cls} aria-hidden="true">
              {level.icon}
            </span>
            <div>
              <h2>{level.label}</h2>
              {reason && <p>{reason}</p>}
              {v.level !== 'unknown' && <p>{CONFIDENCE_TEXT[v.confidence]}</p>}
            </div>
          </div>
        )}
        <table className="ps5-cv-req">
          <thead>
            <tr>
              <th scope="col">Composant</th>
              <th scope="col">Ton PC</th>
              <th scope="col">Minimum demandé</th>
              {hasRec && <th scope="col">Recommandé</th>}
              <th scope="col">État</th>
            </tr>
          </thead>
          <tbody>
            {labels.map((label) => {
              const st = rowState(v, label)
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{mine(label, hw, g.folder)}</td>
                  <td>{val(req.minimum, label)}</td>
                  {hasRec && <td>{val(req.recommended, label)}</td>}
                  <td>
                    <span className={'ps5-cv-state ' + st.cls}>
                      <span className={'ps5-cv-icon ' + st.cls} aria-hidden="true">
                        {st.icon}
                      </span>
                      {st.text}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {notes.map((n) => (
          <p key={n} className="ps5-cv-note">
            {n}
          </p>
        ))}
      </div>
    </div>
  )
}

/* ---------- Collections ---------- */

function CollectionsBody({ game: g, items, keys, legend, play }: { game: Game; items: CollectionChoice[]; keys: Keys; legend: Legend; play: Sound }) {
  const [index, setIndex] = useState(0)
  const i = Math.min(index, Math.max(0, items.length - 1))
  const item = items[i]
  keys.current = (k) => {
    if ((k === 'up' || k === 'down') && items.length > 1) {
      play('move')
      setIndex((x) => (Math.min(x, items.length - 1) + (k === 'down' ? 1 : -1) + items.length) % items.length)
    } else if (k === 'a' && item) {
      play('select')
      item.run()
    } else if (k === 'x' && item?.alt) {
      play('select')
      item.alt()
    }
  }
  const primary = !item ? undefined : item.checked === undefined ? 'Créer' : item.checked ? 'Décocher' : 'Cocher'
  useEffect(
    () => legend([...(primary ? ([['a', 'A', primary]] as LegendItem[]) : []), ...(item?.alt ? ([['x', 'X', 'Renommer']] as LegendItem[]) : [])]),
    [primary, item?.alt, legend]
  )
  const n = items.filter((x) => x.checked).length
  const checks = items.filter((x) => x.checked !== undefined)
  const others = items.filter((x) => x.checked === undefined)
  const row = (x: CollectionChoice) => {
    const k = items.indexOf(x)
    return (
      <button
        key={x.key}
        type="button"
        className={'ps5-cv-row' + (k === i ? ' focus' : '')}
        role={x.checked === undefined ? undefined : 'menuitemcheckbox'}
        aria-checked={x.checked}
        onClick={() => {
          setIndex(k)
          x.run()
        }}
      >
        {x.checked === undefined ? (
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        ) : (
          <span className={'ps5-cv-check' + (x.checked ? ' on' : '')} aria-hidden="true">
            {x.checked && (
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </span>
        )}
        <span>{x.label.replace(/^\+\s*/, '')}</span>
      </button>
    )
  }
  return (
    <div className="ps5-cv-body ps5-cv-colls">
      <div className="ps5-cv-panel" role="menu" aria-label={`Collections de ${displayName(g)}`}>
        <div className="ps5-cv-panel-head">
          <h2>Ranger {displayName(g)}</h2>
          <span>{n ? `Dans ${n} collection${n > 1 ? 's' : ''}` : 'Dans aucune collection pour l’instant'}</span>
        </div>
        {checks.map(row)}
        {checks.length > 0 && others.length > 0 && <span className="ps5-cv-divider" aria-hidden="true" />}
        {others.map(row)}
      </div>
    </div>
  )
}
