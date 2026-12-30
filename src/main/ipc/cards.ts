// Appels IPC des cartes à collectionner.
import { RARITIES, type CardsDebugAction, type Rarity } from '@shared/cards'
import type { Handlers, MainContext } from './context'

const text = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v || v.length > 200) throw new Error(`${what} invalide`)
  return v
}

export const cardsHandlers = (ctx: MainContext) =>
  ({
    cardsAlbum: () => ctx.cards.album(),
    cardsGame: (gameId) => ctx.cards.game(text(gameId, 'Jeu')),
    cardsOpen: (packId) => ctx.cards.open(packId === undefined ? undefined : text(packId, 'Booster')),
    cardsClaimDaily: () => ctx.cards.claimDaily(),
    cardsRecycle: () => ctx.cards.recycle(),
    cardsCraft: (cardId) => ctx.cards.craft(text(cardId, 'Carte')),
    cardsTestOpen: (o) => {
      const opts = o && typeof o === 'object' ? o : {}
      return ctx.cards.testOpen({
        gameId: opts.gameId === undefined ? undefined : text(opts.gameId, 'Jeu'),
        rarity: RARITIES.includes(opts.rarity as Rarity) ? opts.rarity : undefined,
        holo: opts.holo === true,
        keep: opts.keep === true
      })
    },
    cardsWikiPreview: (input) => ctx.cards.previewWiki(text(input, 'Wiki')),
    cardsSetWiki: (gameId, wiki) => ctx.cards.setWiki(text(gameId, 'Jeu'), wiki === null || wiki === undefined ? wiki : text(wiki, 'Wiki')),
    cardsDebug: (action, arg) => {
      if (!(['give', 'add', 'reset', 'regen'] as CardsDebugAction[]).includes(action)) throw new Error('Action inconnue')
      return ctx.cards.debug(action, typeof arg === 'number' || typeof arg === 'string' ? arg : undefined)
    }
  }) satisfies Partial<Handlers>
