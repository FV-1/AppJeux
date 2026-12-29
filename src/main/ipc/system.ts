// Appels IPC du système : réglages, fenêtre, manette, son, alimentation, mises à jour, overlay.
import { app, dialog, net } from 'electron'
import { execFile } from 'node:child_process'
import { basename } from 'node:path'
import type { Settings } from '@shared/types'
import { unmaskPatch } from '@shared/secrets'
import { debugLog } from '../debugLog'
import { allowFps, fpsStatus, installPresentMon } from '../fps'
import { hardware, powershell } from '../windows'
import { audioOutputs, focusProcesses, setAudioOutput, systemVolume, xinputBattery, xinputRumble } from '../xinput'
import type { Handlers, MainContext } from './context'

export const systemHandlers = (ctx: MainContext) =>
  ({
    updateSettings: (raw: Partial<Settings>) => {
      // Chemins des émulateurs et dossiers de jeux émulés : seulement par les appels emu… (vérifiés).
      // Emplacement de DS4Windows (programme lancé par AppJeux) : seulement par controllerChooseDs4windows.
      const { emulation: _emulation, ds4windowsPath: _ds4, ...rest } = raw ?? {}
      const patch = unmaskPatch(rest)
      debugLog.protect(patch.igdbClientSecret || '', patch.steamGridDbKey || '', patch.igdbClientId || '', patch.steamApiKey || '')
      const steamChanged = (patch.steamApiKey !== undefined && patch.steamApiKey !== ctx.library.settings.steamApiKey) || (patch.steamId !== undefined && patch.steamId !== ctx.library.settings.steamId)
      const updatesChanged = patch.updatesFolder !== undefined && patch.updatesFolder !== ctx.library.settings.updatesFolder
      ctx.library.updateSettings(patch)
      if (updatesChanged) void ctx.updater.check({ manual: true })
      if (steamChanged) void ctx.steamLibrary.refresh(true).catch(() => undefined)
      if (patch.autoStart !== undefined || patch.padStartup !== undefined) ctx.applyLoginItem(ctx.library.settings)
      if (patch.overlayHotkey !== undefined) ctx.applyOverlayHotkey()
      if (Object.keys(patch).some((k) => k.startsWith('overlay') && k !== 'overlayHotkey')) ctx.overlay.refresh()
    },
    xinputRumble: (ms: number, strength: number) => xinputRumble(ms, strength),
    setFullScreen: (on: boolean) => {
      ctx.setPadMode(!!on)
    },
    startupPadMode: () => ctx.startInPadMode,
    focusApp: () => ctx.showWindow(),
    backToGame: async () => {
      if (!ctx.win) return
      const pids = await ctx.gamePids()
      await ctx.unmuteGame()
      if (ctx.library.settings.minimizeToTray) ctx.win.hide()
      else ctx.win.minimize()
      // Le jeu repasse devant, même si d'autres fenêtres s'étaient ouvertes entre-temps.
      if (pids.length) await focusProcesses(pids)
    },
    answerAsk: (id: number, response: number) => ctx.answerAsk(id, response),
    audioOutputs: () => audioOutputs(),
    setAudioOutput: (id: string) => {
      if (typeof id !== 'string') throw new Error('Sortie audio inconnue')
      return setAudioOutput(id)
    },
    padBattery: () => xinputBattery(),
    volume: (cmd: 'get' | 'set' | 'mute', value?: number) => systemVolume(cmd, value),
    controllerStatus: (force?: boolean) => ctx.compat.status(force === true),
    /** Choix de DS4Windows.exe (classique ou Nexus) dans un dossier inhabituel ; `reset` revient à la recherche automatique. */
    controllerChooseDs4windows: async (reset?: boolean) => {
      if (reset === true) ctx.library.updateSettings({ ds4windowsPath: undefined })
      else {
        const r = await dialog.showOpenDialog(ctx.win!, {
          title: 'Emplacement de DS4Windows',
          defaultPath: ctx.library.settings.ds4windowsPath,
          properties: ['openFile'],
          filters: [{ name: 'DS4Windows', extensions: ['exe'] }]
        })
        if (r.canceled || !r.filePaths[0]) return ctx.compat.status()
        if (basename(r.filePaths[0]).toLowerCase() !== 'ds4windows.exe') throw new Error('Choisis le fichier DS4Windows.exe')
        ctx.library.updateSettings({ ds4windowsPath: r.filePaths[0] })
      }
      // Le produit (« DS4Windows » ou « DS4Windows Nexus ») est vérifié par la détection, relancée tout de suite.
      return ctx.compat.status(true)
    },
    power: async (kind: 'sleep' | 'restart' | 'shutdown') => {
      if (kind === 'sleep') {
        await ctx.library.flush()
        await powershell("Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)")
        return
      }
      await ctx.library.flush()
      execFile('shutdown.exe', [kind === 'restart' ? '/r' : '/s', '/t', '0'], { windowsHide: true })
    },
    hardware: (freshDisks?: boolean) => hardware(freshDisks === true),
    checkUpdates: () => ctx.updater.check({ manual: true }),
    installUpdate: async () => {
      // Quitter arrête les transferts (ceux de MEGA ne reprennent pas) et les extractions en cours.
      if (ctx.downloads.hasActive()) {
        const answer = await ctx.askUser({
          tone: 'warning',
          title: 'Mise à jour',
          message: 'Des téléchargements ou extractions sont en cours. Installer la mise à jour maintenant ?',
          detail: 'AppJeux va se fermer : les transferts en cours seront arrêtés et devront être relancés.',
          buttons: ['Annuler', 'Installer quand même'],
          defaultId: 0,
          cancelId: 0
        })
        if (answer !== 1) return
      }
      await ctx.updater.install(() => ctx.quit())
    },
    updatesFolder: () => ctx.updater.resolvedFolder(),
    overlayToggle: () => ctx.overlay.toggle(),
    fpsStatus: () => fpsStatus(app.getPath('userData')),
    fpsInstall: async () => {
      await installPresentMon(app.getPath('userData'), (input, init) => net.fetch(String(input), init))
      ctx.overlay.refresh()
      return fpsStatus(app.getPath('userData'))
    },
    fpsAllow: async () => {
      await allowFps()
      ctx.overlay.refresh()
      return fpsStatus(app.getPath('userData'))
    }
  }) satisfies Partial<Handlers>
