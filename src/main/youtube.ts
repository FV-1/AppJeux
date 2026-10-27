import type { Session } from 'electron'

/** Identité de l'application requise par YouTube pour un lecteur intégré depuis un fichier local. */
export function installYoutubeIdentity(session: Session, isLauncher: (id: number) => boolean): void {
  session.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*'] }, (details, callback) => {
    const headers = { ...details.requestHeaders }
    if (details.webContentsId !== undefined && isLauncher(details.webContentsId) && details.resourceType === 'subFrame'
      && /^\/embed\/[A-Za-z0-9_-]{11}$/.test(new URL(details.url).pathname)) {
      for (const key of Object.keys(headers)) if (key.toLowerCase() === 'referer') delete headers[key]
      headers.Referer = 'https://fr.appjeux.launcher/'
    }
    callback({ requestHeaders: headers })
  })
}
