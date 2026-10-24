import type { Session } from 'electron'
import { debugLog, type DebugLog } from './debugLog'

export function captureChromiumNetwork(session: Session, log: DebugLog = debugLog): () => void {
  const ids = new Map<number, number | undefined>()
  const filter = { urls: ['http://*/*', 'https://*/*'] }
  session.webRequest.onBeforeRequest(filter, (details, callback) => {
    try { ids.set(details.id, log.start('Chromium', details.method, details.url, details.resourceType)) }
    catch { /* Une erreur de diagnostic ne doit pas arrêter la navigation. */ }
    finally { callback({}) }
  })
  session.webRequest.onSendHeaders(filter, details => {
    try { log.update(ids.get(details.id), { requestHeaders: log.headers(details.requestHeaders) }) } catch { /* Observation uniquement */ }
  })
  session.webRequest.onResponseStarted(filter, details => {
    try {
      const headers = log.headers(details.responseHeaders)
      log.update(ids.get(details.id), { status: details.statusCode, responseHeaders: headers, cached: details.fromCache, bytes: Number(Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-length')?.[1]) || undefined })
    } catch { /* Observation uniquement */ }
  })
  session.webRequest.onBeforeRedirect(filter, details => {
    log.end(ids.get(details.id), { status: details.statusCode, responseHeaders: log.headers(details.responseHeaders) }); ids.delete(details.id)
  })
  session.webRequest.onCompleted(filter, details => { log.end(ids.get(details.id), { status: details.statusCode, cached: details.fromCache }); ids.delete(details.id) })
  session.webRequest.onErrorOccurred(filter, details => { log.end(ids.get(details.id), { error: details.error }); ids.delete(details.id) })
  return () => {
    session.webRequest.onBeforeRequest(null); session.webRequest.onSendHeaders(null); session.webRequest.onResponseStarted(null)
    session.webRequest.onBeforeRedirect(null); session.webRequest.onCompleted(null); session.webRequest.onErrorOccurred(null)
    ids.clear()
  }
}
