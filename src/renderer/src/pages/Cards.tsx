// Onglet Cartes : album des Séries (une par jeu), Boosters en attente, Poussière, et vue d'une Série.
import { useState } from 'react'
import { CARD_KINDS, KIND_PLURALS, ownedCount, RARITIES, RARITY_NAMES, PACK_SECONDS, type CardDef } from '@shared/cards'
import { useApp } from '../lib/app'
import { filterCards, minutes, NO_FILTER, packGroups, useBoosterFlow, useCardsAlbum, useGameCards, type CardFilter, type OwnedFilter } from '../lib/cards'
import { BoosterOpening } from '../components/BoosterOpening'
import { BoosterTestPanel } from '../components/BoosterTestPanel'
import { CardZoom, SeriesTile, TradingCard } from '../components/TradingCard'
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

  const remaining = (album?.packs ?? []).filter((p) => p.id !== flow.result?.pack.id).length
  const claim = async () => {
    if (await run(window.api.cardsClaimDaily())) toast('Booster du jour ajouté')
  }
  const recycle = async () => {
    const dust = await run(window.api.cardsRecycle())
    if (dust) toast(`Doublons recyclés : +${dust} de Poussière`)
  }

  return (
    <div className="page cards-page">
      <div className="page-head">
        <div>
          <h1>Cartes</h1>
          <p className="sub">
            {stats.owned} / {stats.total} cartes · {stats.holos} holo · {stats.complete} série{stats.complete > 1 ? 's' : ''} complète{stats.complete > 1 ? 's' : ''}
            {album?.building ? ` · préparation des séries${album.buildProgress ? ` (${album.buildProgress.done} / ${album.buildProgress.total} jeux)` : '…'}` : ''}
          </p>
        </div>
        <div className="row wrap" style={{ gap: 10 }}>
          <span className="cards-dust" title="Poussière : recycle tes doublons pour fabriquer les cartes qui te manquent">
            <i aria-hidden="true">✦</i> {album?.dust ?? 0} Poussière
          </span>
          {album?.daily && (
            <button className="btn" onClick={claim}>
              Booster du jour
            </button>
          )}
          {/* Boutons montrés seulement quand ils servent : grisés sans explication, ils avaient l'air en panne. */}
          {!!stats.duplicatesDust && (
            <button className="btn" onClick={recycle}>
              Recycler les doublons (+{stats.duplicatesDust})
            </button>
          )}
          {album?.packs.length ? (
            <button className="btn btn-primary" onClick={() => flow.start()}>
              Ouvrir un booster <span className="badge on-accent">{album.packs.length}</span>
            </button>
          ) : (
            album && <span className="muted cards-no-pack">Aucun booster en attente · 1 par heure de jeu</span>
          )}
        </div>
      </div>

      {state.settings.cardsTestMode && album && <BoosterTestPanel series={album.series} onOpen={flow.startTest} />}

      {album && album.packs.length > 1 && (
        <div className="cards-packs" aria-label="Boosters en attente">
          {packGroups(album.packs, album.series).map((g) => (
            <button key={g.key} className="cards-pack-chip" onClick={() => flow.start(g.first, g.label)}>
              <span className={'cards-pack-mini' + (g.key ? '' : ' general')} aria-hidden="true" />
              {g.label}
              {g.count > 1 && <b>×{g.count}</b>}
            </button>
          ))}
        </div>
      )}

      {!album ? (
        <p className="muted">Chargement de l'album…</p>
      ) : gameId ? (
        <SeriesView gameId={gameId} onBack={() => go({ page: 'cards' })} />
      ) : album.series.length ? (
        <div className="cards-album">
          {album.series.map((s) => {
            // Jaquette entière du jeu (fixe) plutôt que la carte « jaquette », déjà recadrée en carré : rognée sur les
            // côtés dans la tuile, elle coupait les logos (Alien: Isolation…). Le mode manette garde l'image de la Série.
            const g = state.games.find((x) => x.id === s.gameId)
            return <SeriesTile key={s.gameId} series={s} cover={(g && visual(g, 'cover')) || s.cover} onOpen={() => go({ page: 'cards', gameId: s.gameId })} eager />
          })}
        </div>
      ) : (
        <div className="cards-empty">
          <h2 className="sec">Ton album est vide</h2>
          <p className="muted">
            {album.building
              ? 'Les séries de cartes de tes jeux sont en préparation.'
              : 'Chaque jeu de ta Bibliothèque a sa série de cartes. Joue une heure, ajoute un jeu ou récupère le booster du jour pour en gagner.'}
          </p>
        </div>
      )}

      {flow.open && <BoosterOpening result={flow.result} label={flow.label} error={flow.error} remaining={flow.test ? 0 : remaining} nextLabel={flow.test ? 'Ouvrir un autre booster de test' : undefined} onNext={flow.next} onClose={flow.close} />}
    </div>
  )
}

const OWNED_FILTERS: [OwnedFilter, string][] = [
  ['all', 'Toutes'],
  ['owned', 'Possédées'],
  ['missing', 'Manquantes']
]

function SeriesView({ gameId, onBack }: { gameId: string; onBack(): void }) {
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
  return (
    <section className="cards-series-view">
      <div className="row between wrap">
        <div className="row" style={{ gap: 12 }}>
          <button className="btn btn-sm" onClick={onBack}>
            ← Album
          </button>
          <div>
            <h2 className="sec">{s.title}</h2>
            <p className="muted">
              {ownedCount(s, album.owned)}/{s.cards.length} cartes
              {s.archived ? ' · jeu retiré de la Bibliothèque' : ` · ${minutes(s.progressSec)} / ${minutes(PACK_SECONDS)} avant le prochain booster`}
              {s.reduced ? ' · série réduite' : ''}
              {' · '}
              <button className="link-btn" onClick={() => setPicking(true)} title="Choisir le wiki Fandom de cette série">
                {data.wikiOverride === null ? 'sans wiki' : s.wiki ? `wiki : ${wikiAddress(s.wiki)}` : 'aucun wiki trouvé'} · changer
              </button>
            </p>
          </div>
        </div>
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
