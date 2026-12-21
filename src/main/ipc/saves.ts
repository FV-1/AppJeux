// Appels IPC de la Sauvegarde des parties : emplacements et versions d'un jeu, copie, restauration, dossier des copies.
import { dialog, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { type Handlers, type MainContext } from './context'

const open = async (path: string | null) => {
  if (!path) throw new Error('Dossier introuvable')
  const error = await shell.openPath(path)
  if (error) throw new Error(error)
}

export const savesHandlers = (ctx: MainContext) =>
  ({
    gameSaves: (id: string) => ctx.saves.info(id),
    gameSavesBackup: (id: string) => ctx.saves.backup(id, 'manual'),
    gameSavesRestore: (id: string, version: string) => {
      if (typeof version !== 'string') throw new Error('Version inconnue')
      return ctx.saves.restore(id, version)
    },
    gameSavesAddFolder: async (id: string) => {
      const g = ctx.library.game(id)
      const r = await dialog.showOpenDialog(ctx.win!, { title: `Dossier de sauvegarde de ${g.customName ?? g.fiche?.title ?? 'ce jeu'}`, properties: ['openDirectory'] })
      const path = r.canceled ? undefined : r.filePaths[0]
      if (!path) return false
      const same = (p: string) => p.toLowerCase() === path.toLowerCase()
      ctx.library.updateGame(id, {
        saveFolders: [...(g.saveFolders ?? []).filter((p) => !same(p)), path],
        saveIgnored: (g.saveIgnored ?? []).filter((p) => !same(p))
      })
      return true
    },
    gameSavesOpen: async (id: string, target?: { version?: string; path?: string }) => {
      if (target?.path) {
        // Seulement un emplacement de sauvegarde de ce jeu, jamais un chemin quelconque.
        const info = await ctx.saves.info(id)
        const root = info.roots.find((r) => r.kind === 'folder' && r.path.toLowerCase() === target.path!.toLowerCase())
        return open(root?.path ?? null)
      }
      return open(await ctx.saves.dirOf(id, target?.version))
    },
    savesSummary: () => ctx.saves.summary(),
    savesBackupAll: () => ctx.saves.backupAll('manual'),
    savesChooseFolder: async () => {
      const r = await dialog.showOpenDialog(ctx.win!, { title: 'Dossier des sauvegardes de parties', defaultPath: ctx.saves.folder(), properties: ['openDirectory', 'createDirectory'] })
      if (r.canceled || !r.filePaths[0]) return false
      ctx.library.updateSettings({ savesFolder: r.filePaths[0] })
      return true
    },
    savesOpenFolder: async () => {
      await mkdir(ctx.saves.folder(), { recursive: true })
      return open(ctx.saves.folder())
    }
  }) satisfies Partial<Handlers>
