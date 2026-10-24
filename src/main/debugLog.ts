import { AsyncLocalStorage } from 'node:async_hooks'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { format } from 'node:util'
import type { DebugEvent, DebugNetwork } from '@shared/debug'

const SECRET = /secret|password|passwd|authorization|cookie|api.?key|token|client.?id|key$|signature|^sid$|^auth$/i
const MASK = '[masqué]'
const ownFetch = new AsyncLocalStorage<boolean>()
async function jsonPreview(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let length = 0, ended = false
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) { ended = true; break }
      length += value.byteLength
      if (length > 16_000) return { note: 'Réponse plus volumineuse que prévu, aperçu non conservé.' }
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally { if (!ended) void reader.cancel().catch(() => {}) }
}

export class DebugLog {
  capturing = true
  readonly networkLimit = 1000
  readonly eventLimit = 500
  private sequence = 0
  private requests: DebugNetwork[] = []
  private messages: DebugEvent[] = []
  private secrets = new Set<string>()
  protect(...values: string[]): void { for (const value of values) if (value?.length >= 6) this.secrets.add(value) }
  text(value: string): string {
    let result = value
    for (const secret of this.secrets) result = result.split(secret).join(MASK)
    return result.replace(/(Bearer\s+)[^\s"',;]+/gi, '$1' + MASK)
      .replace(/((?:api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|password|accountToken)["']?\s*[=:]\s*["']?)[^\s"'&,;}]+/gi, '$1' + MASK)
      .replace(/https?:\/\/[^\s"'<>]+/g, url => this.url(url))
  }
  url(value: string): string {
    try {
      const url = new URL(value)
      if (url.username) url.username = MASK
      if (url.password) url.password = MASK
      if (url.hash) url.hash = MASK
      for (const key of [...url.searchParams.keys()]) if (SECRET.test(key) || /^(sid|key|token|sig|auth|code)$/i.test(key)) url.searchParams.set(key, MASK)
      url.pathname = url.pathname.split('/').map(part => /^[a-z0-9_-]{80,}$/i.test(part) ? MASK : part).join('/')
      let result = url.href
      for (const secret of this.secrets) result = result.split(secret).join(MASK)
      return result
    } catch { return value.slice(0, 4000) }
  }
  redact(value: unknown, depth = 0): unknown {
    if (depth > 12) return '[profondeur limitée]'
    if (typeof value === 'string') return this.text(value)
    if (typeof value === 'bigint') return value.toString()
    if (value instanceof Error) return this.text(value.stack || value.message)
    if (Array.isArray(value)) return value.slice(0, 10_000).map(v => this.redact(v, depth + 1))
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 300).map(([key, v]) => [key, SECRET.test(key) ? (v ? MASK : '') : this.redact(v, depth + 1)]))
    return value
  }
  headers(value: Record<string, unknown> | Headers | undefined): Record<string, string> {
    const entries = value instanceof Headers ? [...value.entries()] : Object.entries(value || {})
    return Object.fromEntries(entries.slice(0, 100).map(([key, v]) => [key, SECRET.test(key) ? MASK : this.text(String(v)).slice(0, 4000)]))
  }
  event(level: DebugEvent['level'], source: string, message: string, detail?: unknown, durationMs?: number): void {
    if (!this.capturing) return
    this.messages.unshift({ id: ++this.sequence, at: Date.now(), level, source, message: this.text(message).slice(0, 8000), detail: detail === undefined ? undefined : JSON.stringify(this.redact(detail), null, 2)?.slice(0, 16_000), durationMs })
    this.messages.length = Math.min(this.messages.length, this.eventLimit)
  }
  start(source: string, method: string, address: string, type = 'fetch', headers?: Record<string, unknown> | Headers): number | undefined {
    if (!this.capturing || !/^https?:/i.test(address)) return
    const url = this.url(address)
    let host = ''
    try { host = new URL(address).host } catch { /* URL de diagnostic seulement */ }
    const entry: DebugNetwork = { id: ++this.sequence, source, method, url, host, type, startedAt: Date.now(), pending: true, requestHeaders: this.headers(headers) }
    this.requests.unshift(entry); this.requests.length = Math.min(this.requests.length, this.networkLimit)
    return entry.id
  }
  update(id: number | undefined, patch: Partial<DebugNetwork>): void {
    if (id === undefined) return
    const entry = this.requests.find(r => r.id === id)
    if (entry) Object.assign(entry, this.redact(patch))
  }
  end(id: number | undefined, patch: Partial<DebugNetwork>): void {
    const entry = this.requests.find(r => r.id === id)
    if (entry) this.update(id, { ...patch, pending: false, durationMs: Date.now() - entry.startedAt })
  }
  snapshot(): { network: DebugNetwork[]; events: DebugEvent[] } { return { network: this.requests.map(r => ({ ...r })), events: this.messages.map(e => ({ ...e })) } }
  clear(kind: 'network' | 'events' | 'all'): void {
    if (kind === 'network' || kind === 'all') this.requests = []
    if (kind === 'events' || kind === 'all') this.messages = []
  }
}
export const debugLog = new DebugLog()

/** Métadonnées uniquement pour les requêtes internes des bibliothèques (dont MEGA). */
export function captureNodeNetwork(log = debugLog): () => void {
  const ids = new WeakMap<object, number | undefined>()
  type Request = { origin: string; path: string; method: string; headers?: string | string[] }
  const handlers: [string, (message: unknown) => void][] = [
    ['undici:request:create', message => {
      if (ownFetch.getStore()) return
      const { request } = message as { request: Request }
      const id = log.start('Node / bibliothèques', request.method, String(request.origin) + request.path)
      ids.set(request, id)
    }],
    ['undici:request:headers', message => {
      const { request, response } = message as { request: Request; response: { statusCode: number; headers: Buffer[] } }
      const headers: Record<string, string> = {}
      for (let i = 0; i + 1 < response.headers.length; i += 2) headers[response.headers[i].toString()] = response.headers[i + 1].toString()
      log.update(ids.get(request), { status: response.statusCode, responseHeaders: log.headers(headers), bytes: Number(headers['content-length']) || undefined })
    }],
    ['undici:request:trailers', message => { const { request } = message as { request: Request }; log.end(ids.get(request), {}) }],
    ['undici:request:error', message => { const { request, error } = message as { request: Request; error: Error }; log.end(ids.get(request), { error: error.message }) }]
  ]
  // Un problème d'observation ne doit jamais casser une requête de l'application.
  const guarded = handlers.map(([name, handler]) => [name, (message: unknown) => { try { handler(message) } catch { /* Diagnostic facultatif */ } }] as const)
  for (const [name, handler] of guarded) subscribe(name, handler)
  return () => { for (const [name, handler] of guarded) unsubscribe(name, handler) }
}

/** Observe fetch sans modifier les réponses ni conserver les fichiers binaires. */
export async function debugFetch(input: string | URL | Request, init?: RequestInit, source = 'API'): Promise<Response> {
  if (!debugLog.capturing) return fetch(input, init)
  const address = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const method = init?.method || (input instanceof Request ? input.method : 'GET')
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
  const id = debugLog.start(source, method, address, 'fetch', headers)
  if (typeof init?.body === 'string' && init.body.length <= 16_000) {
    try { debugLog.update(id, { requestBody: JSON.stringify(debugLog.redact(JSON.parse(init.body)), null, 2) }) }
    catch { debugLog.update(id, { requestBody: '[corps texte non JSON, non collecté]' }) }
  } else if (init?.body) debugLog.update(id, { requestBody: '[corps binaire ou formulaire, non collecté]' })
  try {
    const response = await ownFetch.run(true, () => fetch(input, init))
    const type = response.headers.get('content-type') || ''
    debugLog.end(id, { status: response.status, responseHeaders: debugLog.headers(response.headers), bytes: Number(response.headers.get('content-length')) || undefined })
    // Seulement les petits JSON explicitement bornés ; aucune copie des archives ou images.
    const length = Number(response.headers.get('content-length'))
    if (/application\/json/i.test(type) && length > 0 && length <= 16_000) {
      void jsonPreview(response.clone()).then(body => debugLog.update(id, { responseBody: JSON.stringify(debugLog.redact(body), null, 2).slice(0, 20_000) }), () => {})
    }
    return response
  } catch (error) {
    debugLog.end(id, { error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

export function captureConsole(log = debugLog): () => void {
  const original = { warn: console.warn, error: console.error, info: console.info, log: console.log }
  for (const level of ['warn', 'error', 'info', 'log'] as const) console[level] = (...args: unknown[]) => {
    try { log.event(level === 'log' ? 'info' : level, 'Processus principal', format(...args)) } catch { /* La console originale reste toujours fonctionnelle. */ }
    original[level].apply(console, args)
  }
  return () => { Object.assign(console, original) }
}
