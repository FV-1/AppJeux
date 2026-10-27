import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { LaunchMonitor, type LaunchGameWindow } from './launchMonitor'
import { launchTransitionPage, type LaunchArtwork } from './launchTransitionPage'
import { focusLaunchGame } from './xinput'

/** Écran indépendant du launcher : reste derrière le jeu, sans « toujours au premier plan ». */
export class LaunchTransition {
  private win: BrowserWindow | null = null
  private monitor: LaunchMonitor | null = null
  private settle: ((ready: boolean) => void) | null = null
  private retiring = new Set<BrowserWindow>()

  constructor(private onTimeout: () => void, private reveal: () => Promise<void>, private preload = join(__dirname, '../preload/launch.js')) {}

  async show(art: LaunchArtwork, launcher: BrowserWindow | null): Promise<boolean> {
    this.dismiss()
    const display = launcher && !launcher.isDestroyed() ? screen.getDisplayMatching(launcher.getBounds()) : screen.getPrimaryDisplay()
    const w = new BrowserWindow({
      ...display.bounds, show: false, frame: false, fullscreen: true,
      backgroundColor: '#080b13', title: `Lancement — ${art.title}`,
      resizable: false, minimizable: false, maximizable: false, skipTaskbar: true,
      autoHideMenuBar: true, hasShadow: false,
      webPreferences: {
        preload: this.preload, sandbox: true, contextIsolation: true,
        nodeIntegration: false, backgroundThrottling: false, spellcheck: false
      }
    })
    this.win = w
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', e => e.preventDefault())
    w.webContents.on('will-redirect', e => e.preventDefault())
    w.webContents.ipc.on('launch-screen-dismiss', event => {
      if (this.win !== w || event.senderFrame !== w.webContents.mainFrame) return
      this.dismiss()
      // Le bouton de sortie ne ferme ni le jeu, ni l'émulateur, ni ses éventuelles questions.
      void this.reveal().catch(() => undefined)
    })
    w.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); this.dismiss() }
    })
    w.on('closed', () => {
      if (this.win !== w) return
      this.win = null
      this.monitor?.stop()
      this.monitor = null
      this.settle?.(false)
    })
    w.webContents.on('render-process-gone', () => { if (this.win === w) this.dismiss() })
    const painted = await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => done(false), 3000)
      const done = (ready: boolean) => { clearTimeout(timer); if (this.settle === done) this.settle = null; resolve(ready) }
      this.settle = done
      w.webContents.ipc.once('launch-screen-ready', event => done(event.senderFrame === w.webContents.mainFrame))
      void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(launchTransitionPage(art))).catch(() => done(false))
    })
    if (!painted || this.win !== w || w.isDestroyed()) {
      if (this.win === w) this.dismiss()
      return false
    }
    // Le fond est déjà peint avant de masquer le launcher et de démarrer le jeu.
    w.show()
    return true
  }

  watch(probe: () => Promise<LaunchGameWindow | null>): void {
    const w = this.win
    if (!w || w.isDestroyed()) return
    const handle = w.getNativeWindowHandle()
    const expectedForeground = handle.length >= 8 ? handle.readBigUInt64LE().toString() : handle.readUInt32LE().toString()
    this.monitor?.stop()
    this.monitor = new LaunchMonitor({
      probe, focused: () => !w.isDestroyed() && w.isFocused(), focus: pid => focusLaunchGame([pid], expectedForeground),
      ready: () => { if (this.win === w) this.dismiss(true) },
      waiting: () => { if (!w.isDestroyed()) w.webContents.send('launch-screen-state', 'waiting') },
      timeout: () => {
        if (this.win !== w) return
        const focused = w.isFocused()
        this.dismiss()
        if (focused) this.onTimeout()
      }
    })
    this.monitor.start()
  }

  dismiss(fade = false): boolean {
    this.monitor?.stop()
    this.monitor = null
    this.settle?.(false)
    const w = this.win
    this.win = null
    if (!w || w.isDestroyed()) return false
    if (fade) {
      this.retiring.add(w)
      w.setIgnoreMouseEvents(true)
      w.webContents.send('launch-screen-state', 'leaving')
      setTimeout(() => { this.retiring.delete(w); if (!w.isDestroyed()) w.destroy() }, 180)
    } else w.destroy()
    return true
  }

  destroy(): void {
    this.dismiss()
    for (const w of this.retiring) if (!w.isDestroyed()) w.destroy()
    this.retiring.clear()
  }
}
