// Appels IPC des téléchargements et de VirusTotal.
import { debugLog } from '../debugLog'
import { setVirusTotalKey, virusTotalConfigured } from '../virusTotalKey'
import { chooseDownloadFolder, type Handlers, type MainContext } from './context'
import { switchGamesFolder } from '@shared/downloadFolders'
import { pickFolder } from './context'

export const downloadsHandlers = (ctx: MainContext) =>
  ({
    chooseDownloadFolder: async () => { await chooseDownloadFolder(ctx) },
    downloadsFolder: () => ctx.library.settings.downloadFolder,
    downloadSources: () => ctx.downloads.listSources(),
    downloadList: () => ctx.downloads.list(),
    downloadStart: async (id) => {
      if (typeof id !== 'string') throw new Error('Téléchargement invalide')
      if (id.startsWith('nx:')) {
        if (!switchGamesFolder(ctx.library.settings)) {
          const folder = await pickFolder(ctx, 'Choisir le dossier de jeux Nintendo Switch utilisé par Eden')
          if (!folder) return
          ctx.emulation.addFolder(folder, 'switch')
        }
      } else if (!ctx.library.settings.downloadFolder && !await chooseDownloadFolder(ctx)) return
      await ctx.downloads.start(id)
    },
    downloadAction: (id, action) => ctx.downloads.action(id, action),
    downloadClearHistory: () => ctx.downloads.clearHistory(),
    virusTotalConfigured: () => virusTotalConfigured(),
    virusTotalSetKey: (key) => { debugLog.protect(key); setVirusTotalKey(key) }
  }) satisfies Partial<Handlers>
