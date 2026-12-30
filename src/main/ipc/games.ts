// Appels IPC de la Bibliothèque : jeux, Fiches, visuels, Dossiers de bibliothèque, collections, export.
import { app, dialog, shell } from 'electron'
import { spawn } from 'node:child_process'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BatchOp, CollectionRules, GamePatch, MatchResult, Trailer, VisualKind } from '@shared/types'
import { gameAchievements } from '../achievements'
import { reinstallUri, uninstallUri } from '../platformUris'
import { IGDB_PLATFORMS, igdbTrailers, searchMatches, steamTrailers } from '../sources'
import { backupDir } from '../store'
import { pickFolder, today, type Handlers, type MainContext } from './context'

/** Bandes-annonces déjà lues, par Fiche (numéro Steam et titre). */
const trailerCache = new Map<string, { trailers: Trailer[]; at: number }>()

export const gamesHandlers = (ctx: MainContext) =>
  ({
    getState: () => ctx.fullState(),
    importPlatforms: () => ctx.library.importPlatforms(),
    gameDescription: (id: string) => ctx.library.description(id),
    gameAchievements: (id: string, force?: boolean) => gameAchievements(ctx.library.game(id), ctx.library.settings, force === true),
    gameTrailers: async (id: string) => {
      const g = ctx.library.game(id)
      // Même Fiche revue dans les 6 h : pas de nouvel appel à Steam ou IGDB.
      const key = `${g.fiche?.steamAppId ?? ''}|${g.fiche?.title ?? g.customName ?? ''}`
      const hit = trailerCache.get(key)
      if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.trailers
      let trailers: Trailer[] = []
      if (g.fiche?.steamAppId) trailers = await steamTrailers(g.fiche.steamAppId)
      if (!trailers.length) trailers = await igdbTrailers(ctx.library.settings, g.fiche?.title ?? g.customName ?? '')
      trailerCache.set(key, { trailers, at: Date.now() })
      return trailers
    },
    setCoverTheme: (color: string | null) => ctx.library.setCoverTheme(color),
    coverColor: (id: string) => ctx.coverColor(id),
    imageLight: (urls: string[]) => ctx.imageLight(Array.isArray(urls) ? urls.filter((u) => typeof u === 'string') : []),
    gameTimeToBeat: (id: string) => ctx.library.timeToBeat(id),
    gameController: (id: string) => ctx.library.controller(id),
    controllerPlan: (gameId: string, force?: boolean) => {
      if (typeof gameId !== 'string') throw new Error('Jeu inconnu')
      return ctx.compat.plan(ctx.library.game(gameId), force === true)
    },
    launch: (id: string, actionId?: string) => ctx.launch(id, actionId),
    stopGame: () => ctx.stopGame(),
    uninstallGame: async (id: string) => {
      const g = ctx.library.game(id)
      // Jeu émulé : son fichier n'est jamais supprimé ni « désinstallé » par AppJeux.
      if (g.emulation) throw new Error('Un jeu émulé ne se désinstalle pas : retire-le de la bibliothèque (son fichier reste en place).')
      // Jeux de Plateforme : c'est elle qui désinstalle proprement.
      const uri = uninstallUri(g)
      if (uri) {
        await shell.openExternal(uri)
        return 'platform' as const
      }
      // Jeu hors plateforme : son propre désinstalleur s'il en a un.
      const unins = (await readdir(g.folder).catch(() => [] as string[])).find((f) => /^(unins\d*|uninstall[^\/]*)\.exe$/i.test(f))
      if (unins) {
        // Désinstalleur qui exige les droits administrateur : spawn échoue (événement « error »), Windows
        // demande alors l'élévation via le Shell.
        const started = await new Promise<boolean>((resolve) => {
          const child = spawn(join(g.folder, unins), [], { cwd: g.folder, detached: true, stdio: 'ignore' })
          child.once('error', () => resolve(false))
          child.once('spawn', () => {
            child.unref()
            resolve(true)
          })
        })
        if (!started) {
          const err = await shell.openPath(join(g.folder, unins))
          if (err) throw new Error(`Désinstalleur impossible à lancer : ${err}`)
        }
        return 'uninstaller' as const
      }
      await shell.openPath(g.folder)
      return 'folder' as const
    },
    reinstallGame: async (id: string) => {
      const uri = reinstallUri(ctx.library.game(id))
      if (!uri) throw new Error('Ce jeu ne vient pas d’une Plateforme')
      await shell.openExternal(uri)
    },
    addLibraryFolder: async () => {
      const path = await pickFolder(ctx, 'Ajouter un Dossier de bibliothèque')
      if (!path) return
      ctx.library.addLibraryFolder(path)
      void ctx.scan()
    },
    removeLibraryFolder: (path: string) => ctx.library.removeLibraryFolder(path),
    scan: () => ctx.scan(),
    acceptCandidate: (id: string, exe: string, match?: MatchResult) => ctx.library.acceptCandidate(id, exe, match),
    ignoreCandidate: (id: string) => ctx.library.ignoreCandidate(id),
    unignore: (path: string) => ctx.library.unignore(path),
    search: (q: string, gameId?: string) => {
      // Jeu émulé : seulement les jeux sortis sur sa console (IGDB), jamais un jeu PC homonyme de Steam.
      const g = typeof gameId === 'string' ? ctx.library.games.find((x) => x.id === gameId) : undefined
      return searchMatches(ctx.library.settings, q, g?.emulation ? { igdbPlatforms: IGDB_PLATFORMS[g.emulation.system] } : {})
    },
    addGameManually: async () => {
      const r = await dialog.showOpenDialog(ctx.win!, {
        title: "Choisir l'exécutable du jeu",
        properties: ['openFile'],
        filters: [{ name: 'Programmes', extensions: ['exe', 'bat', 'lnk'] }]
      })
      return r.canceled ? null : ctx.library.addManual(r.filePaths[0])
    },
    updateGame: (id: string, patch: GamePatch) => ctx.library.updateGame(id, patch),
    rematch: (id: string, match: MatchResult) => ctx.library.applyMatch(id, match),
    removeGame: (id: string) => ctx.library.removeGame(id),
    removeGames: (ids: string[]) => {
      if (!Array.isArray(ids)) throw new Error('Jeux inconnus')
      ctx.library.removeGames(ids)
    },
    restoreRemoved: () => ctx.library.restoreRemoved(),
    batchGames: (ids: string[], op: BatchOp) => {
      if (!Array.isArray(ids)) throw new Error('Jeux inconnus')
      ctx.library.batchGames(ids, op)
    },
    relocateGame: async (id: string) => {
      const g = ctx.library.game(id)
      if (g.emulation) {
        const r = await dialog.showOpenDialog(ctx.win!, {
          title: 'Nouvel emplacement du fichier du jeu',
          defaultPath: g.folder,
          properties: ['openFile'],
          filters: [{ name: 'Jeux', extensions: [g.emulation.format] }, { name: 'Tous les jeux', extensions: ['nsp', 'xci'] }]
        })
        if (!r.canceled && r.filePaths[0]) await ctx.emulation.relocate(id, r.filePaths[0])
        return
      }
      const path = await pickFolder(ctx, "Nouvel emplacement du Dossier d'installation")
      if (path) ctx.library.relocate(id, path)
    },
    recomputeSize: (id: string) => ctx.library.recomputeSize(id),
    openFolder: async (path: string) => {
      // Dossiers seulement : shell.openPath lancerait un programme s'il recevait un fichier.
      const info = typeof path === 'string' ? await stat(path).catch(() => null) : null
      if (!info?.isDirectory()) throw new Error('Dossier introuvable')
      const err = await shell.openPath(path)
      if (err) throw new Error(err)
    },
    pickFile: async (kind: 'exe' | 'image', defaultPath?: string) => {
      const r = await dialog.showOpenDialog(ctx.win!, {
        defaultPath,
        properties: ['openFile'],
        filters:
          kind === 'exe'
            ? [{ name: 'Programmes', extensions: ['exe', 'bat', 'lnk'] }]
            : [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
      })
      return r.canceled ? null : r.filePaths[0]
    },
    setCustomImage: (id: string, kind: VisualKind, file: string) => ctx.library.setCustomImage(id, kind, file),
    savePoster: (id: string, kind: VisualKind, data: Uint8Array) => ctx.library.savePoster(id, kind, data),
    sgdbAssets: (id: string, kind: VisualKind, animated?: boolean) => ctx.library.sgdbAssets(id, kind, !!animated),
    setRemoteImage: (id: string, kind: VisualKind, url: string, animated?: boolean) => {
      if (!/^https:\/\//.test(url)) throw new Error('Lien refusé')
      return ctx.library.setRemoteImage(id, kind, url, !!animated)
    },
    createCollection: (name: string, rules?: CollectionRules) => ctx.library.createCollection(name, rules),
    setCollectionRules: (id: string, rules: CollectionRules) => ctx.library.setCollectionRules(id, rules),
    renameCollection: (id: string, name: string) => ctx.library.renameCollection(id, name),
    deleteCollection: (id: string) => ctx.library.deleteCollection(id),
    exportLibrary: async () => {
      const r = await dialog.showSaveDialog(ctx.win!, { title: 'Exporter ma bibliothèque', defaultPath: join(app.getPath('documents'), `AppJeux-bibliotheque-${today()}.json`), filters: [{ name: 'Bibliothèque AppJeux', extensions: ['json'] }] })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, ctx.library.exportData(), 'utf8')
      return r.filePath
    },
    importLibrary: async () => {
      const r = await dialog.showOpenDialog(ctx.win!, { title: 'Importer une bibliothèque', properties: ['openFile'], filters: [{ name: 'Bibliothèque AppJeux', extensions: ['json'] }] })
      if (r.canceled || !r.filePaths[0]) return false
      const text = await readFile(r.filePaths[0], 'utf8')
      let count = 0
      try {
        const parsed = JSON.parse(text) as { games?: unknown[] }
        if (!Array.isArray(parsed.games)) throw new Error()
        count = parsed.games.length
      } catch {
        throw new Error("Ce fichier n'est pas une bibliothèque AppJeux")
      }
      if (ctx.library.running) throw new Error('Termine la partie en cours avant d’importer une bibliothèque')
      const answer = await ctx.askUser({
        tone: 'danger',
        title: 'Importer une bibliothèque',
        message: `Remplacer ta bibliothèque actuelle (${ctx.library.games.length} jeux) par celle du fichier (${count} jeux) ?`,
        detail: 'Ta bibliothèque actuelle est d’abord copiée dans le dossier des sauvegardes.',
        buttons: ['Annuler', 'Remplacer'],
        defaultId: 0,
        cancelId: 0
      })
      if (answer !== 1) return false
      await ctx.library.flush()
      await mkdir(backupDir(), { recursive: true })
      await writeFile(join(backupDir(), `bibliotheque-avant-import-${Date.now()}.json`), ctx.library.exportData(), 'utf8')
      ctx.library.importData(text)
      return true
    }
  }) satisfies Partial<Handlers>
