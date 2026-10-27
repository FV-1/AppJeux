// Appels IPC de l'émulation. L'interface ne fournit jamais d'exécutable ni de commande : les chemins
// d'émulateur viennent d'une fenêtre de Windows ou de la détection, et sont vérifiés avant usage.
import { dialog } from 'electron'
import { dirname, extname } from 'node:path'
import { SYSTEM_NAMES, type EmulationSettings, type EmulatorId, type EmuSystem } from '@shared/types'
import { SYSTEM_EXTENSIONS } from '@shared/emulation'
import { ADAPTERS } from '../emulation/adapters'
import { pickFolder, type Handlers, type MainContext } from './context'

const emulatorId = (id: unknown): EmulatorId => {
  if (typeof id !== 'string' || !(id in ADAPTERS)) throw new Error('Émulateur inconnu')
  return id as EmulatorId
}
const system = (s: unknown): EmuSystem => {
  if (typeof s !== 'string' || !(s in SYSTEM_NAMES)) throw new Error('Système inconnu')
  return s as EmuSystem
}
/** Système d'un Fichier de jeu d'après son extension. */
export const systemOfFile = (file: string): EmuSystem => {
  const ext = extname(file).slice(1).toLowerCase()
  const found = (Object.keys(SYSTEM_EXTENSIONS) as EmuSystem[]).find((s) => SYSTEM_EXTENSIONS[s].includes(ext))
  if (!found) throw new Error('Format de fichier non pris en charge')
  return found
}

const OPTIONS = ['recursive', 'scanOnStart', 'fullscreen', 'closeAfterGame'] as const

export const emulationHandlers = (ctx: MainContext) =>
  ({
    emulators: () => ctx.emulation.statuses(),
    emulatorDetect: (id: EmulatorId) => ctx.emulation.detect(emulatorId(id)),
    emulatorPick: async (id: EmulatorId) => {
      const eid = emulatorId(id)
      const current = ctx.library.settings.emulation.emulators[eid]
      const r = await dialog.showOpenDialog(ctx.win!, {
        title: `Choisir l'exécutable de ${ADAPTERS[eid].name}`,
        defaultPath: current ? dirname(current) : 'C:\\',
        properties: ['openFile'],
        filters: [{ name: ADAPTERS[eid].name, extensions: ['exe'] }]
      })
      if (r.canceled || !r.filePaths[0]) return null
      return ctx.emulation.setPath(eid, r.filePaths[0])
    },
    emulatorTest: async (id: EmulatorId) => {
      if (ctx.library.running) throw new Error('Termine la partie en cours avant de tester l’émulateur')
      await ctx.emulation.testLaunch(emulatorId(id))
    },
    emuOptions: (patch: Partial<Pick<EmulationSettings, (typeof OPTIONS)[number]>>) => {
      const clean: Partial<EmulationSettings> = {}
      for (const k of OPTIONS) if (typeof patch?.[k] === 'boolean') clean[k] = patch[k]
      ctx.library.setEmulation(clean)
    },
    emuAddFolder: async (s: EmuSystem) => {
      const sys = system(s)
      const path = await pickFolder(ctx, `Ajouter un dossier de jeux ${SYSTEM_NAMES[sys]}`)
      if (!path) return
      ctx.emulation.addFolder(path, sys)
      void ctx.emuScan().catch(() => undefined)
    },
    emuRemoveFolder: (path: string) => {
      if (typeof path !== 'string') throw new Error('Dossier inconnu')
      ctx.emulation.removeFolder(path)
    },
    emuScan: () => ctx.emuScan(),
    emuPickGame: async (s: EmuSystem) => {
      const sys = system(s)
      const r = await dialog.showOpenDialog(ctx.win!, {
        title: `Choisir un jeu ${SYSTEM_NAMES[sys]}`,
        properties: ['openFile'],
        filters: [{ name: `Jeux ${SYSTEM_NAMES[sys]}`, extensions: SYSTEM_EXTENSIONS[sys] }]
      })
      if (r.canceled || !r.filePaths[0]) return null
      return ctx.emulation.inspect(r.filePaths[0], sys)
    },
    emuAddGame: (file: string, name: string) => {
      if (typeof file !== 'string' || typeof name !== 'string') throw new Error('Jeu invalide')
      return ctx.emulation.addManual(file, systemOfFile(file), name)
    }
  }) satisfies Partial<Handlers>
