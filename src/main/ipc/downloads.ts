// Appels IPC des téléchargements et de VirusTotal.
import { debugLog } from '../debugLog'
import { setVirusTotalKey, virusTotalConfigured } from '../virusTotalKey'
import { chooseDownloadFolder, type Handlers, type MainContext } from './context'

export const downloadsHandlers = (ctx: MainContext) =>
  ({
    chooseDownloadFolder: async () => { await chooseDownloadFolder(ctx) },
    downloadsFolder: () => ctx.library.settings.downloadFolder,
    downloadSources: () => ctx.downloads.listSources(),
    downloadList: () => ctx.downloads.list(),
    downloadStart: async (id) => {
      if (!ctx.library.settings.downloadFolder && !await chooseDownloadFolder(ctx)) return
      await ctx.downloads.start(id)
    },
    downloadAction: (id, action) => ctx.downloads.action(id, action),
    virusTotalConfigured: () => virusTotalConfigured(),
    virusTotalSetKey: (key) => { debugLog.protect(key); setVirusTotalKey(key) }
  }) satisfies Partial<Handlers>
