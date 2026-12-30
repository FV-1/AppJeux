// Appels IPC de Découvrir, de Steam et des liens externes.
import { shell } from 'electron'
import { testKeys } from '../sources'
import { catalogueInfo } from '../catalogueInfos'
import { metacriticScore } from '../metacritic'
import type { Handlers, MainContext } from './context'
import { hasSteamApi } from '@shared/relay'

export const discoverHandlers = (ctx: MainContext) =>
  ({
    openExternal: (url: string) => {
      if (!/^https:\/\//.test(url)) throw new Error('Lien refusé')
      return shell.openExternal(url)
    },
    testKeys: async () => {
      const [keys, steam] = await Promise.all([
        testKeys(ctx.library.settings),
        hasSteamApi(ctx.library.settings) ? ctx.steamLibrary.refresh(true).then(() => true, () => false) : Promise.resolve(null)
      ])
      return { ...keys, steam }
    },
    refreshSteamLibrary: () => ctx.steamLibrary.refresh(true),
    discoverState: () => {
      void ctx.discover.resolveAll() // ne fait rien si tout est déjà en cache
      return ctx.discover.state()
    },
    freeGames: () => {
      void ctx.freeGames.refresh()
      return ctx.freeGames.state()
    },
    freeGamesRefresh: async () => {
      await ctx.freeGames.refresh(true)
    },
    freeGameDetails: (id: string) => {
      const offer = ctx.freeGames.state().items.find((g) => g.id === id)
      if (!offer || offer.mystery) throw new Error("Cette offre n'est plus disponible.")
      return ctx.discover.fetchOffer(offer)
    },
    freeGamesSeen: () => ctx.freeGames.markSeen(),
    discoverDetails: async (appId: number) => {
      const d = await ctx.discover.fetchDetails(appId)
      if (!d) throw new Error('Fiche Steam indisponible pour ce jeu')
      return d
    },
    discoverOther: (title: string) => ctx.discover.fetchOther(title),
    discoverMetacritic: (name: string) => metacriticScore(String(name)),
    catalogueInfo: (title: string) => catalogueInfo(title) ?? null,
    openSteam: (appId: number, action: 'store' | 'install' | 'reviews') => {
      if (!Number.isInteger(appId)) throw new Error('Jeu inconnu')
      const url = {
        store: `https://store.steampowered.com/app/${appId}`,
        install: `steam://install/${appId}`,
        reviews: `https://steamcommunity.com/app/${appId}/reviews/`
      }[action]
      return shell.openExternal(url)
    }
  }) satisfies Partial<Handlers>
