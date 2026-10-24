import { BrowserWindow, type Session } from 'electron'

export function isGoFileUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === 'https:' && (url.hostname === 'gofile.io' || url.hostname.endsWith('.gofile.io')) }
  catch { return false }
}

export function gofilePage(value: string): string {
  if (!isGoFileUrl(value)) throw new Error('Adresse GoFile invalide')
  const url = new URL(value)
  const id = url.pathname.match(/^\/contents\/([^/]+)/)?.[1]
  return id ? `https://gofile.io/d/${encodeURIComponent(decodeURIComponent(id))}` : url.href
}

export interface GoFileAccess {
  prepare(page: string, signal: AbortSignal): Promise<void>
  open(page: string, title: string, onClose: () => void): { id: number; close(): void }
  dispose(): void
}

/** Charge le site normal dans la session du téléchargement ; aucune API Premium. */
export class GoFileBrowser implements GoFileAccess {
  private windows = new Set<BrowserWindow>()
  constructor(private session: Session) {}
  private create(title: string, visible: boolean): BrowserWindow {
    const win = new BrowserWindow({ width: 1050, height: 780, show: visible, title, autoHideMenuBar: true,
      webPreferences: { session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } })
    this.windows.add(win)
    win.once('closed', () => this.windows.delete(win))
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isGoFileUrl(url)) void win.loadURL(url).catch(() => undefined)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event, url) => { if (!isGoFileUrl(url)) event.preventDefault() })
    return win
  }
  async prepare(page: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw new Error('Préparation arrêtée')
    const win = this.create('Préparation GoFile', false)
    let timer: ReturnType<typeof setTimeout> | undefined
    let poll: ReturnType<typeof setInterval> | undefined
    let onAbort = () => {}
    let settled = false
    try {
      await new Promise<void>((resolve, reject) => {
        onAbort = () => reject(new Error('Préparation arrêtée'))
        signal.addEventListener('abort', onAbort, { once: true })
        timer = setTimeout(() => reject(new Error('GoFile nécessite une ouverture de sa page')), 15_000)
        void win.loadURL(gofilePage(page)).then(() => {
          if (settled) return
          // Le site initialise sa session après le chargement du document.
          poll = setInterval(() => {
            void this.session.cookies.get({ domain: 'gofile.io', name: 'accountToken' }).then(cookies => {
              if (cookies.some(cookie => cookie.value)) resolve()
            }, reject)
          }, 300)
        }, reject)
      })
    } finally {
      settled = true
      clearTimeout(timer); clearInterval(poll); signal.removeEventListener('abort', onAbort)
      if (!win.isDestroyed()) win.destroy()
    }
  }
  open(page: string, title: string, onClose: () => void) {
    const win = this.create(`GoFile — ${title}`, true)
    win.once('closed', onClose)
    void win.loadURL(gofilePage(page)).catch(() => undefined)
    return { id: win.webContents.id, close: () => { if (!win.isDestroyed()) win.destroy() } }
  }
  dispose() { for (const win of this.windows) if (!win.isDestroyed()) win.destroy() }
}
