import { ipcMain } from 'electron'
import { debugLog } from '../debugLog'
import type { Handlers, MainContext } from './context'
import { cardsHandlers } from './cards'
import { debugHandlers } from './debug'
import { discoverHandlers } from './discover'
import { emulationHandlers } from './emulation'
import { downloadsHandlers } from './downloads'
import { gamesHandlers } from './games'
import { savesHandlers } from './saves'
import { systemHandlers } from './system'

export type { MainContext } from './context'

/** Appels fréquents (rafraîchissements) laissés hors du Journal. */
const QUIET = new Set(['getState', 'downloadList', 'downloadSources', 'discoverState', 'freeGames', 'freeGamesSeen', 'startupPadMode', 'downloadsFolder', 'padBattery', 'coverColor', 'imageLight', 'controllerStatus', 'controllerPlan', 'gameController', 'emulators', 'cardsAlbum', 'cardsGame'])

/** Enregistre tous les appels de l'interface ; `trusted` dit si la page appelante est celle d'AppJeux. */
export function registerIpc(ctx: MainContext, trusted: (url: string) => boolean): void {
  // Chaque appel de l'Api a un gestionnaire : un oubli est une erreur TypeScript.
  const handlers: Handlers = {
    ...debugHandlers(ctx),
    ...downloadsHandlers(ctx),
    ...gamesHandlers(ctx),
    ...systemHandlers(ctx),
    ...discoverHandlers(ctx),
    ...emulationHandlers(ctx),
    ...cardsHandlers(ctx),
    ...savesHandlers(ctx)
  }
  // Seule la page d'AppJeux peut appeler l'API (pas une page externe, ex. la fenêtre GoFile).
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(name, async (e, ...args: unknown[]) => {
      if (!trusted(e.senderFrame?.url ?? '')) {
        debugLog.event('warn', 'IPC', `Appel refusé : ${name}`, { url: e.senderFrame?.url })
        throw new Error('Appel refusé')
      }
      const started = Date.now()
      const record = !name.startsWith('debug') && !QUIET.has(name) && !(name === 'volume' && args[0] === 'get')
      try {
        const result = await (fn as (...a: unknown[]) => unknown)(...args)
        if (record) debugLog.event('info', 'IPC', name, undefined, Date.now() - started)
        return result
      } catch (error) {
        if (record) debugLog.event('error', 'IPC', name, error, Date.now() - started)
        throw error
      }
    })
  }
}
