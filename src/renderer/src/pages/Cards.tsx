// Onglet Cartes : Boosters à ouvrir, avancement de l'album (une Série par jeu), et vue d'une Série.
import { useEffect, useMemo, useState } from 'react'
import { COVER_SIZES, coverSrcSet } from '@shared/thumbs'
import { CARD_KINDS, KIND_PLURALS, ownedCount, RARITIES, RARITY_NAMES, PACK_SECONDS, PROGRESS_MIN_CARDS, PROGRESS_STEPS, type CardDef, type CardsAlbum, type Pack, type SeriesSummary } from '@shared/cards'
import { useApp } from '../lib/app'
import { filterCards, minutes, NO_FILTER, packGroups, useBoosterFlow, useCardsAlbum, useGameCards, type CardFilter, type OwnedFilter } from '../lib/cards'
import { BoosterOpening } from '../components/BoosterOpening'
import { BoosterTestPanel } from '../components/BoosterTestPanel'
import { CardZoom, TradingCard } from '../components/TradingCard'
import { visual } from '../lib/visual'
import { WikiPicker, wikiAddress } from '../components/WikiPicker'

export function CardsPage({ gameId }: { gameId?: string }) {
  const { state, run, toast, go } = useApp()
  const { album, reload } = useCardsAlbum()
  const stats = album?.stats ?? { owned: 0, total: 0, holos: 0, complete: 0, duplicatesDust: 0 }
  const flow = useBoosterFlow(album, reload)

  if (state.settings.cardsEnabled === false)
    return (
      <div className="page">
        <h1>Cartes</h1>
        <p className="muted">Les cartes à collectionner sont désactivées dans les Paramètres. Ta collection est gardée.</p>
      </div>
    )

  const remaining = (album?.packs ?? []).filter((p) => p.id !== (flow.result?.pack.id ?? flow.pack?.id)).length

  // Booster du jour et doublons : pris en charge en ouvrant la page, sans bouton. Pas pendant l'ouverture d'un
  // Booster, où les doublons viennent d'être tirés.
  const daily = !!album?.daily
  const extraDust = album?.stats.duplicatesDust ?? 0
  useEffect(() => {
    if (daily) void run(window.api.cardsClaimDaily()).then((ok) => ok && toast('Booster du jour ajouté'))
  }, [daily, run, toast])
  useEffect(() => {
    if (extraDust && !flow.open) void run(window.api.cardsRecycle()).then((dust) => dust && toast(`Doublons recyclés : +${dust} de Poussière`))
  }, [extraDust, flow.open, run, toast])

  return (
    <div className="page cards-page">
      {!gameId && (
        <div className="page-head">
          <div className="cards-total">
            <h1>Cartes</h1>
            {album && (
              <>
                <Progress value={stats.owned} total={stats.total} label="Toutes les cartes" />
                <p className="sub">
                  {num(stats.owned)} / {num(stats.total)} cartes · {percent(stats)} · {stats.holos} holo · {stats.complete} série{stats.complete > 1 ? 's' : ''} complète{stats.complete > 1 ? 's' : ''}
                  {album.building ? ` · préparation des séries${album.buildProgress ? ` (${album.buildProgress.done} / ${album.buildProgress.total} jeux)` : '…'}` : ''}
                </p>
              </>
            )}
          </div>
          <span className="cards-dust" title="Tes doublons sont recyclés en Poussière, qui sert à fabriquer les cartes qui te manquent">
            <i aria-hidden="true">✦</i> {num(album?.dust ?? 0)} Poussière
          </span>
        </div>
      )}

      {state.settings.cardsTestMode && album && <BoosterTestPanel series={album.series} onOpen={flow.startTest} />}

      {!album ? (
        <p className="muted">Chargement de l'album…</p>
      ) : gameId ? (
        <SeriesView gameId={gameId} packs={album.packs.filter((p) => p.gameId === gameId)} onOpen={flow.start} onBack={() => go({ page: 'cards' })} />
      ) : (
        <>
          <Boosters album={album} onOpen={flow.start} />
          {album.series.length ? (
            <Album series={album.series} />
          ) : (
            <div className="cards-empty">
              <h2 className="sec">Ton album est vide</h2>
              <p className="muted">
                {album.building
                  ? 'Les séries de cartes de tes jeux sont en préparation.'
                  : 'Chaque jeu de ta Bibliothèque a sa série de cartes. Joue une heure ou ajoute un jeu pour en gagner.'}
              </p>
            </div>
          )}
        </>
      )}

      {flow.open && <BoosterOpening result={flow.result} label={flow.label} pack={flow.pack} round={flow.round} onDraw={flow.draw} error={flow.error} remaining={flow.test ? 0 : remaining} nextLabel={flow.test ? 'Ouvrir un autre booster de test' : undefined} onNext={flow.next} onClose={flow.close} />}
    </div>
  )
}

const num = (n: number) => n.toLocaleString('fr-FR')

/** Barre d'avancement ; `marks` : paliers (en %) qui rapportent un Booster. */
function Progress({ value, total, label, marks = [] }: { value: number; total: number; label: string; marks?: number[] }) {
  const pct = Math.min(100, (value / Math.max(1, total)) * 100)
  return (
    <span className="cards-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={value}>
      <i style={{ width: `${pct}%` }} />
      {marks.map((m) => (
        <em key={m} className={pct >= m ? 'done' : ''} style={{ left: `${m}%` }} />
      ))}
    </span>
  )
}

/** Jaquette entière du jeu (fixe) plutôt que la carte « jaquette », déjà recadrée en carré, qui coupait les logos. */
function useSeriesCover() {
  const { game } = useApp()
  return (s?: SeriesSummary) => {
    const g = s && game(s.gameId)
    return (g && visual(g, 'cover')) || s?.cover
  }
}

/** Les Boosters en attente et un seul bouton ; sans Booster, le temps de jeu qui sépare du prochain. */
function Boosters({ album, onOpen }: { album: CardsAlbum; onOpen(pack?: Pack, label?: string): void }) {
  const [choosing, setChoosing] = useState(false)
  const coverOf = useSeriesCover()
  const groups = packGroups(album.packs, album.series)
  const cover = (key: string) => coverOf(album.series.find((s) => s.gameId === key))
  if (!groups.length) {
    const next = album.series.filter((s) => !s.archived).reduce<SeriesSummary | undefined>((a, b) => (b.progressSec > (a?.progressSec ?? 0) ? b : a), undefined)
    return (
      <section className="card cards-boosters" aria-label="Boosters">
        <div className="cards-boosters-text">
          <h2 className="sec">{next ? `Prochain booster dans ${Math.max(1, Math.ceil((PACK_SECONDS - next.progressSec) / 60))} min de ${next.title}` : 'Aucun booster à ouvrir'}</h2>
          {next && <Progress value={Math.floor(next.progressSec / 60)} total={PACK_SECONDS / 60} label="Prochain booster" />}
          <p className="muted">Un booster par heure de jeu, et un offert chaque jour.</p>
        </div>
      </section>
    )
  }
  const n = album.packs.length
  return (
    <section className="card cards-boosters" aria-label="Boosters">
      <div className="cards-fan" aria-hidden="true">
        {groups.slice(0, 3).map((g) => {
          const src = cover(g.key)
          return (
            <span key={g.key} className={'cards-pack' + (src ? '' : ' general')}>
              {src && <img src={src} srcSet={coverSrcSet(src)} sizes="100px" alt="" />}
            </span>
          )
        })}
      </div>
      <div className="cards-boosters-text">
        <h2>
          {n} booster{n > 1 ? 's' : ''} à ouvrir
        </h2>
        <p>{groups.slice(0, 4).map((g) => g.label).join(', ')}{groups.length > 4 ? ` et ${groups.length - 4} autre${groups.length > 5 ? 's' : ''}` : ''}</p>
      </div>
      <div className="row" style={{ gap: 8 }}>
        {groups.length > 1 && (
          <button className="btn btn-ghost" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            Choisir
          </button>
        )}
        <button className="btn btn-play" onClick={() => onOpen()}>
          Ouvrir
        </button>
      </div>
      {choosing && groups.length > 1 && (
        <div className="cards-choice">
          {groups.map((g) => {
            const src = cover(g.key)
            return (
              <button key={g.key} className="cards-pack-chip" onClick={() => onOpen(g.first, g.label)}>
                <span className={'cards-pack-mini' + (g.key ? '' : ' general')} aria-hidden="true">
                  {src && <img src={src} srcSet={coverSrcSet(src)} sizes="26px" alt="" />}
                </span>
                {g.label}
                {g.count > 1 && <span className="muted">×{g.count}</span>}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

type AlbumFilter = 'started' | 'complete' | 'all'

/** Cartes qui manquent avant le prochain palier de la Série, et ce qu'il rapporte. */
function nextStep(s: SeriesSummary): string {
  const steps = s.total >= PROGRESS_MIN_CARDS ? [...PROGRESS_STEPS, 100] : [100]
  const step = steps.find((p) => (s.owned / s.total) * 100 < p) ?? 100
  const left = Math.ceil((s.total * step) / 100) - s.owned
  return `${left} carte${left > 1 ? 's' : ''} avant ${step === 100 ? '2 boosters' : '1 booster'}`
}

function Album({ series }: { series: SeriesSummary[] }) {
  const { go } = useApp()
  const coverOf = useSeriesCover()
  const lists = useMemo(() => {
    const ratio = (s: SeriesSummary) => s.owned / Math.max(1, s.total)
    const all = [...series].sort((a, b) => ratio(b) - ratio(a) || a.title.localeCompare(b.title, 'fr'))
    return { all, started: all.filter((s) => s.owned > 0), complete: all.filter((s) => s.complete) }
  }, [series])
  const [filter, setFilter] = useState<AlbumFilter>(lists.started.length ? 'started' : 'all')
  // Les Séries où il y a le plus de cartes, pas encore finies.
  const hot = lists.started.filter((s) => !s.complete && !s.archived).sort((a, b) => b.owned - a.owned).slice(0, 4)
  const open = (s: SeriesSummary) => go({ page: 'cards', gameId: s.gameId })
  const shown = lists[filter]
  return (
    <>
      {hot.length > 1 && (
        <section className="strip-sec cards-hot-sec">
          <h2 className="sec">Tu avances sur</h2>
          <div className="cards-hot">
            {hot.map((s) => {
              const src = coverOf(s)
              return (
                <button key={s.gameId} className="cards-hot-item" onClick={() => open(s)}>
                  <span className="cards-hot-art">{src && <img src={src} srcSet={coverSrcSet(src)} sizes="80px" alt="" />}</span>
                  <span className="cards-hot-info">
                    <b>{s.title}</b>
                    <span className="cards-count">
                      <span>
                        <strong>{s.owned}</strong> / {s.total}
                      </span>
                      <span>{percent(s)}</span>
                    </span>
                    <Progress value={s.owned} total={s.total} label={s.title} marks={s.total >= PROGRESS_MIN_CARDS ? PROGRESS_STEPS : []} />
                    <small>{nextStep(s)}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}
      <section className="strip-sec">
        <div className="row between wrap">
          <h2 className="sec">Album</h2>
          <div className="seg" role="group" aria-label="Séries affichées">
            {(
              [
                ['started', 'Commencées'],
                ['complete', 'Complètes'],
                ['all', 'Toutes']
              ] as const
            ).map(([k, label]) => (
              <button key={k} className={'seg-tab' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {label}
                <small>{lists[k].length}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="cards-shelf">
          {shown.map((s) => {
            const src = coverOf(s)
            return (
              <button key={s.gameId} className={'cards-shelf-item' + (s.complete ? ' complete' : '') + (s.owned ? '' : ' none')} onClick={() => open(s)}>
                <span className="cards-shelf-art">{src && <img src={src} srcSet={coverSrcSet(src)} sizes={COVER_SIZES} loading="lazy" decoding="async" alt="" />}</span>
                <b>{s.title}</b>
                <Progress value={s.owned} total={s.total} label={s.title} />
                <span className="cards-count">
                  <span>
                    {s.owned} / {s.total}
                  </span>
                  <span>{s.complete ? 'Complète' : s.archived ? 'Archivée' : percent(s)}</span>
                </span>
              </button>
            )
          })}
          {!shown.length && <p className="muted">{filter === 'complete' ? 'Aucune série complète pour le moment.' : 'Aucune série commencée.'}</p>}
        </div>
      </section>
    </>
  )
}

/** Jamais « 0 % » pour une Série commencée, ni « 100 % » avant la dernière carte. */
const percent = (s: { owned: number; total: number }) => (s.total && s.owned >= s.total ? '100 %' : `${s.owned ? Math.min(99, Math.max(1, Math.round((s.owned / Math.max(1, s.total)) * 100))) : 0} %`)

const OWNED_FILTERS: [OwnedFilter, string][] = [
  ['all', 'Toutes'],
  ['owned', 'Possédées'],
  ['missing', 'Manquantes']
]

function SeriesView({ gameId, packs, onOpen, onBack }: { gameId: string; packs: Pack[]; onOpen(pack: Pack, label: string): void; onBack(): void }) {
  const { run, toast, game } = useApp()
  const [filter, setFilter] = useState<CardFilter>(NO_FILTER)
  const [zoom, setZoom] = useState<CardDef | null>(null)
  const [picking, setPicking] = useState(false)
  const { data } = useGameCards(gameId)
  if (!data?.series) return <p className="muted">Chargement de la série…</p>
  const s = data.series
  const album = data
  const cards = filterCards(s.cards, album.owned, filter)
  // Familles présentes dans la Série, avec leur complétion (« Personnages 12/54 »).
  const kinds = CARD_KINDS.map((k) => ({ k, all: s.cards.filter((c) => c.kind === k) })).filter((x) => x.all.length)
  const craft = async (card: CardDef) => {
    await run(window.api.cardsCraft(card.id))
    toast(`${card.name} fabriquée`)
  }
  const got = ownedCount(s, album.owned)
  return (
    <section className="cards-series-view">
      <div className="row between wrap">
        <div className="row" style={{ gap: 12 }}>
          <button className="btn btn-sm" onClick={onBack}>
            ← Album
          </button>
          <div>
            <h1>{s.title}</h1>
            <Progress value={got} total={s.cards.length} label={s.title} marks={s.cards.length >= PROGRESS_MIN_CARDS ? PROGRESS_STEPS : []} />
            <p className="muted">
              {got} / {s.cards.length} cartes
              {s.archived ? ' · jeu retiré de la Bibliothèque' : ` · ${minutes(s.progressSec)} / ${minutes(PACK_SECONDS)} avant le prochain booster`}
              {s.reduced ? ' · série réduite' : ''}
              {' · '}
              <button className="link-btn" onClick={() => setPicking(true)} title="Choisir le wiki Fandom de cette série">
                {data.wikiOverride === null ? 'sans wiki' : s.wiki ? `wiki : ${wikiAddress(s.wiki)}` : 'aucun wiki trouvé'} · changer
              </button>
            </p>
          </div>
        </div>
        {packs.length > 0 && (
          <button className="btn btn-primary" onClick={() => onOpen(packs[0], s.title)}>
            Ouvrir un booster{packs.length > 1 ? ` (${packs.length})` : ''}
          </button>
        )}
        <div className="row wrap cards-filters" role="group" aria-label="Filtres">
          <button className={'chip' + (!filter.rarity ? ' on' : '')} onClick={() => setFilter({ ...filter, rarity: null })}>
            Toutes raretés
          </button>
          {RARITIES.map((r) => (
            <button key={r} className={'chip r-' + r + (filter.rarity === r ? ' on' : '')} onClick={() => setFilter({ ...filter, rarity: filter.rarity === r ? null : r })}>
              {RARITY_NAMES[r]}
            </button>
          ))}
          <span className="cards-filter-sep" />
          {OWNED_FILTERS.map(([k, label]) => (
            <button key={k} className={'chip' + (filter.owned === k ? ' on' : '')} onClick={() => setFilter({ ...filter, owned: k })}>
              {label}
            </button>
          ))}
          <button className={'chip' + (filter.holo ? ' on' : '')} onClick={() => setFilter({ ...filter, holo: !filter.holo })}>
            Holos
          </button>
        </div>
      </div>
      {kinds.length > 1 && (
        <div className="row wrap cards-filters cards-kinds" role="group" aria-label="Familles">
          <button className={'chip' + (!filter.kind ? ' on' : '')} onClick={() => setFilter({ ...filter, kind: null })}>
            Tout · {s.cards.length}
          </button>
          {kinds.map(({ k, all }) => (
            <button key={k} className={'chip' + (filter.kind === k ? ' on' : '')} onClick={() => setFilter({ ...filter, kind: filter.kind === k ? null : k })}>
              {KIND_PLURALS[k]} · {all.filter((c) => album.owned[c.id]).length}/{all.length}
            </button>
          ))}
        </div>
      )}
      <div className="cards-grid">
        {cards.map((c) => (
          <TradingCard key={c.id} card={c} title={s.title} total={s.cards.length} owned={album.owned[c.id]} onClick={() => setZoom(c)} />
        ))}
        {!cards.length && <p className="muted">Aucune carte avec ces filtres.</p>}
      </div>
      {picking && <WikiPicker gameId={gameId} title={s.title} current={s.wiki} override={data.wikiOverride} onClose={() => setPicking(false)} />}
      {zoom && (
        <CardZoom
          card={zoom}
          title={s.title}
          total={s.cards.length}
          owned={album.owned[zoom.id]}
          summary={game(s.gameId)?.fiche?.summary}
          dust={album.dust}
          onCraft={() => void craft(zoom)}
          onClose={() => setZoom(null)}
        />
      )}
    </section>
  )
}
