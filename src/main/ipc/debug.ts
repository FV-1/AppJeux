// Appels IPC de l'espace Debug.
import { app, dialog, shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { debugLog } from '../debugLog'
import { debugCsv, type DebugService } from '../debugService'
import { imagesRoot } from '../images'
import type { Handlers, MainContext } from './context'

export const debugHandlers = (ctx: MainContext) =>
  ({
    debugState: force => ctx.debug.state(!!force),
    debugImages: () => ctx.debug.imageList(),
    debugQuery: sql => ctx.debug.query(sql),
    debugCapture: enabled => { debugLog.capturing = !!enabled },
    debugClear: kind => { if (!['network', 'events', 'all'].includes(kind)) throw new Error('Journal inconnu'); debugLog.clear(kind) },
    debugOpen: async (location, imageId) => {
      if (location === 'image') {
        const image = (await ctx.debug.imageList()).find(i => i.id === imageId)
        if (!image?.path || !image.path.startsWith(imagesRoot() + sep)) throw new Error('Image locale introuvable')
        shell.showItemInFolder(image.path); return
      }
      if (location !== 'data' && location !== 'images') throw new Error('Emplacement inconnu')
      const error = await shell.openPath(location === 'images' ? imagesRoot() : app.getPath('userData'))
      if (error) throw new Error(error)
    },
    debugExport: async options => {
      if (!['snapshot', 'network', 'events', 'images', 'query'].includes(options.kind)) throw new Error('Export inconnu')
      const value = options.kind === 'query' ? await ctx.debug.query(options.sql || '') : options.kind === 'images' ? await ctx.debug.imageList() : options.kind === 'snapshot' ? { ...await ctx.debug.state(), images: await ctx.debug.imageList() } : debugLog.snapshot()[options.kind]
      const csv = options.format === 'csv' && options.kind !== 'snapshot'
      const rows = options.kind === 'query' ? (value as Awaited<ReturnType<DebugService['query']>>).rows : value
      const text = csv ? debugCsv(rows as Record<string, unknown>[], options.kind === 'query' ? (value as Awaited<ReturnType<DebugService['query']>>).columns : undefined) : JSON.stringify(debugLog.redact(value), null, 2)
      const result = await dialog.showSaveDialog(ctx.win!, { title: 'Exporter le diagnostic', defaultPath: join(app.getPath('documents'), `AppJeux-debug-${options.kind}-${new Date().toISOString().slice(0, 10)}.${csv ? 'csv' : 'json'}`), filters: [{ name: csv ? 'CSV' : 'JSON', extensions: [csv ? 'csv' : 'json'] }] })
      if (result.canceled || !result.filePath) return null
      await writeFile(result.filePath, text, 'utf8')
      return result.filePath
    }
  }) satisfies Partial<Handlers>
