// Fiche d'un jeu : bande des cartes de sa Série et temps compté vers son prochain Booster.
import { useEffect, useState } from 'react'
import { ownedCount, PACK_SECONDS } from '@shared/cards'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { minutes } from '../lib/cards'
import { TradingCard } from './TradingCard'
import { ScrollRow } from './ScrollRow'

const STRIP_MAX = 24

type GameCardsData = Awaited<ReturnType<typeof window.api.cardsGame>>

export function GameCards({ game }: { game: Game }) {
  const { state, go } = useApp()
  const [data, setData] = useState<GameCardsData | null>(null)
  // Relue quand un Booster est gagné ou ouvert, et après une partie.
  const key = JSON.stringify(state.cards ?? null) + game.playtimeSec + (game.fiche ? 1 : 0)
  useEffect(() => {
    if (state.settings.cardsEnabled === false) return
    let alive = true
    void window.api.cardsGame(game.id).then((d) => alive && setData(d), () => undefined)
    return () => {
      alive = false
    }
  }, [game.id, key, state.settings.cardsEnabled])
  if (state.settings.cardsEnabled === false || !data?.series) return null
  const s = data.series
  const owned = ownedCount(s, data.owned)
  // Séries de plusieurs centaines de cartes : les cartes possédées d'abord, puis quelques manquantes.
  const strip = [...s.cards.filter((c) => data.owned[c.id]), ...s.cards.filter((c) => !data.owned[c.id])].slice(0, STRIP_MAX)
  return (
    <section className="game-cards" aria-label="Cartes">
      <div className="row between wrap">
        <div>
          <h2 className="media-strip-title">Cartes</h2>
          <p className="muted">
            {owned}/{s.cards.length} · {Math.round((owned / s.cards.length) * 100)} % · {minutes(s.progressSec)} / {minutes(PACK_SECONDS)} avant le prochain booster
            {data.packs ? ` · ${data.packs} booster${data.packs > 1 ? 's' : ''} à ouvrir` : ''}
          </p>
        </div>
        <button className="btn btn-sm" onClick={() => go({ page: 'cards', gameId: game.id })}>
          Voir la série
        </button>
      </div>
      <div className="bar game-cards-bar" aria-hidden="true">
        <i style={{ width: `${(s.progressSec / PACK_SECONDS) * 100}%` }} />
      </div>
      {/* Image seule (le texte d'une carte serait illisible à cette taille), nom au survol. */}
      <ScrollRow className="game-cards-strip" label="cartes">
        {[
          ...strip.map((c) => (
            <TradingCard key={c.id} card={c} title={s.title} total={s.cards.length} owned={data.owned[c.id]} className="sm art" onClick={() => go({ page: 'cards', gameId: game.id })} />
          )),
          s.cards.length > strip.length && (
            <button key="more" className="game-cards-more" onClick={() => go({ page: 'cards', gameId: game.id })}>
              +{s.cards.length - strip.length}
            </button>
          )
        ]}
      </ScrollRow>
    </section>
  )
}
