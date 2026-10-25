// Appels IPC de Découvrir, de Steam et des liens externes.
import { shell } from 'electron'
import { testKeys } from '../sources'
import type { Handlers, MainContext } from './context'

export const discoverHandlers = (ctx: MainContext) =>
  ({
    openExternal: (url: string) => {
      if (!/^https:\/\//.test(url)) throw new Error('Lien refusé')
      return shell.openExternal(url)
    },
    testKeys: async () => {
      const [keys, steam] = await Promise.all([
        testKeys(ctx.library.settings),
        ctx.library.settings.steamApiKey ? ctx.steamLibrary.refresh(true).then(() => true, () => false) : Promise.resolve(null)
      ])
      return { ...keys, steam }
    },
    refreshSteamLibrary: () => ctx.steamLibrary.refresh(true),
    discoverState: () => {
      void ctx.discover.resolveAll() // ne fait rien si tout est déjà en cache
      return ctx.discover.state()
    },
    discoverRefreshPrices: async () => {
      await ctx.discover.refreshPrices()
      ctx.checkWishlist()
    },
    discoverDetails: async (appId: number) => {
      const d = await ctx.discover.fetchDetails(appId)
      if (!d) throw new Error('Fiche Steam indisponible pour ce jeu')
      return d
    },
    discoverOther: (title: string) => ctx.discover.fetchOther(title),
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
