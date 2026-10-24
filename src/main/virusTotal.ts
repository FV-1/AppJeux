import { createHash } from 'node:crypto'
import { createReadStream, openAsBlob } from 'node:fs'
import { stat } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import type { DownloadTask, VirusTotalResult } from '@shared/types'
import { debugFetch } from './debugLog'

export const VT_MAX_UPLOAD = 650_000_000
const BASE = 'https://www.virustotal.com/api/v3/'
type Json = { data?: { id?: string; attributes?: Record<string, unknown> } | string }
const failure = (e: unknown) => e instanceof Error ? e.message : 'VirusTotal est indisponible.'

export function virusTotalReport(attributes: Record<string, unknown>, analysis = false): Partial<VirusTotalResult> {
  const stats = attributes[analysis ? 'stats' : 'last_analysis_stats'] as Record<string, unknown> | undefined
  const categories = ['malicious', 'suspicious', 'harmless', 'undetected', 'timeout', 'confirmed-timeout', 'failure', 'type-unsupported']
  if (!stats || categories.some(k => stats[k] !== undefined && (!Number.isSafeInteger(stats[k]) || Number(stats[k]) < 0))) throw new Error('Rapport VirusTotal invalide ou incomplet.')
  const count = (key: string) => Number(stats[key] ?? 0)
  const malicious = count('malicious'), suspicious = count('suspicious')
  const engines = malicious + suspicious + count('harmless') + count('undetected')
  const incomplete = count('timeout') + count('confirmed-timeout') + count('failure') + count('type-unsupported')
  const results = attributes[analysis ? 'results' : 'last_analysis_results'] as Record<string, { category?: string; result?: string }> | undefined
  const detections = Object.entries(results ?? {}).filter(([, r]) => r && (r.category === 'malicious' || r.category === 'suspicious')).map(([engine, r]) => ({ engine: engine.slice(0, 100), result: String(r.result || r.category).slice(0, 200) })).slice(0, 100)
  const flagged = malicious + suspicious > 0 || detections.length > 0
  const status = flagged ? 'flagged' : engines ? 'no-detections' : 'unknown'
  const date = attributes[analysis ? 'date' : 'last_analysis_date']
  return { status, malicious, suspicious, engines, incomplete, detections,
    analysisAt: typeof date === 'number' && Number.isFinite(date) ? date * 1000 : undefined,
    message: flagged ? `${malicious} détection(s) malveillante(s), ${suspicious} suspecte(s) sur ${engines} moteurs. Extraction automatique suspendue.`
      : engines ? `Aucune détection parmi ${engines} moteurs. Cela ne garantit pas l’absence de virus.${incomplete ? ` ${incomplete} moteur(s) sans résultat exploitable.` : ''}`
        : 'Aucun moteur n’a fourni de résultat exploitable. Archive non vérifiée.' }
}

/** Recherche par empreinte seulement ; l'envoi du fichier exige une action distincte. */
export class VirusTotal {
  private queue: Promise<unknown> = Promise.resolve()
  private nextRequest = 0
  private abort = new AbortController()
  constructor(private key: () => string, private fetcher: typeof fetch = (input, init) => debugFetch(input, init, 'VirusTotal'), private interval = 16_000) {}
  stop(): void { this.abort.abort() }

  private request(endpoint: string, key: string, init: RequestInit = {}): Promise<{ status: number; body: Json }> {
    const request = this.queue.catch(() => {}).then(async () => {
      await delay(Math.max(0, this.nextRequest - Date.now()), undefined, { signal: this.abort.signal })
      this.nextRequest = Date.now() + this.interval
      const url = new URL(endpoint, BASE)
      if (url.protocol !== 'https:' || url.hostname !== 'www.virustotal.com' || url.port || url.username || url.password || !/^\/(api\/v3\/|_ah\/upload(?:\/|$))/.test(url.pathname)) throw new Error('Adresse VirusTotal inattendue : envoi refusé.')
      const response = await this.fetcher(url.href, { ...init, redirect: 'error', headers: { 'x-apikey': key, accept: 'application/json' }, signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(init.method === 'POST' ? 10 * 60_000 : 60_000)]) })
      if (response.status === 404) return { status: 404, body: {} }
      if (response.status === 401) throw new Error('Clé VirusTotal invalide. Vérifie-la dans les paramètres.')
      if (response.status === 403) throw new Error('Ce compte VirusTotal n’autorise pas cette opération.')
      if (response.status === 429) {
        const retry = Number(response.headers.get('retry-after'))
        this.nextRequest = Date.now() + Math.max(60_000, Number.isFinite(retry) ? retry * 1000 : 0)
        throw new Error('Quota VirusTotal atteint. Réessaie plus tard (API gratuite : 4 requêtes/minute et 500/jour).')
      }
      if (!response.ok) throw new Error(`VirusTotal est indisponible (HTTP ${response.status}).`)
      return { status: response.status, body: await response.json() as Json }
    })
    this.queue = request
    return request
  }

  async check(task: DownloadTask, upload = false, changed: () => void = () => {}): Promise<void> {
    if (task.archiveDeleted) return // Le rapport enregistré reste disponible sans hacher un fichier supprimé.
    const previous = task.virusTotal
    let current: VirusTotalResult = { status: 'hashing', message: 'Calcul de l’empreinte SHA-256…', hashedBytes: 0 }
    const update = (patch: Partial<VirusTotalResult>) => { current = { ...current, ...patch }; task.virusTotal = current; changed() }
    try {
      if (task.status !== 'completed') throw new Error('Attends la fin du téléchargement avant la vérification.')
      update({})
      const info = await stat(task.path)
      if (!info.isFile()) throw new Error('Le téléchargement n’est pas un fichier ordinaire.')
      update({ fileSize: info.size, fileMtime: info.mtimeMs })
      if (upload && info.size > VT_MAX_UPLOAD) throw new Error('Archive trop volumineuse : VirusTotal accepte au maximum 650 Mo par envoi. La recherche par empreinte reste disponible.')
      const hash = createHash('sha256')
      let hashedBytes = 0, lastUpdate = 0
      for await (const chunk of createReadStream(task.path, { signal: this.abort.signal, highWaterMark: 4 * 1024 * 1024 })) {
        hash.update(chunk); hashedBytes += chunk.length
        if (Date.now() - lastUpdate >= 250) { lastUpdate = Date.now(); update({ hashedBytes }) }
      }
      const after = await stat(task.path)
      if (info.size !== after.size || info.mtimeMs !== after.mtimeMs || hashedBytes !== info.size) throw new Error('Le fichier a changé pendant la vérification. Réessaie.')
      const sha256 = hash.digest('hex')
      update({ sha256, hashedBytes, status: 'checking', message: 'Consultation de VirusTotal…' })
      const key = this.key().trim()
      if (!key) { update({ status: 'not-configured', message: 'Empreinte calculée. Ajoute ta clé API VirusTotal dans les paramètres pour consulter le rapport.' }); return }
      if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('Clé VirusTotal invalide. Vérifie-la dans les paramètres.')
      if (upload) {
        update({ status: 'uploading', message: 'Envoi de l’archive à VirusTotal…' })
        let endpoint = 'files'
        if (info.size > 32_000_000) {
          const { body } = await this.request('files/upload_url', key)
          if (typeof body.data !== 'string') throw new Error('Adresse d’envoi VirusTotal manquante.')
          endpoint = body.data
        }
        const form = new FormData()
        form.append('file', await openAsBlob(task.path), 'archive' + (task.path.match(/\.[a-z0-9]+$/i)?.[0] ?? '.bin'))
        const { body } = await this.request(endpoint, key, { method: 'POST', body: form })
        const id = typeof body.data === 'object' && body.data?.id
        if (!id) throw new Error('VirusTotal n’a pas renvoyé de numéro d’analyse.')
        update({ status: 'pending', analysisId: id, checkedAt: Date.now(), message: 'Archive envoyée. Analyse VirusTotal en attente : utilise « Actualiser l’analyse ».' })
      } else if (previous?.analysisId && previous.sha256 === sha256 && previous.status === 'pending') {
        const { status, body } = await this.request('analyses/' + encodeURIComponent(previous.analysisId), key)
        if (status === 404) throw new Error('Analyse VirusTotal introuvable. Relance la recherche par empreinte.')
        const attributes = typeof body.data === 'object' && body.data?.attributes
        if (!attributes) throw new Error('Rapport d’analyse VirusTotal manquant.')
        if (attributes.status !== 'completed') update({ status: 'pending', analysisId: previous.analysisId, message: 'L’analyse VirusTotal est encore en cours. Actualise dans quelques instants.' })
        else update({ ...virusTotalReport(attributes, true), checkedAt: Date.now() })
      } else {
        const { status, body } = await this.request('files/' + sha256, key)
        if (status === 404) { update({ status: 'unknown', checkedAt: Date.now(), message: 'Empreinte inconnue de VirusTotal. Aucun verdict disponible pour cette archive.' }); return }
        const data = typeof body.data === 'object' ? body.data : undefined
        if (!data?.attributes || data.id?.toLowerCase() !== sha256 || (data.attributes.sha256 && data.attributes.sha256 !== sha256) || (data.attributes.size !== undefined && data.attributes.size !== info.size)) throw new Error('Le rapport VirusTotal ne correspond pas au fichier téléchargé.')
        update({ ...virusTotalReport(data.attributes), checkedAt: Date.now() })
      }
    } catch (e) { update({ status: 'error', message: this.abort.signal.aborted ? 'Vérification interrompue à la fermeture.' : failure(e) }) }
  }
}
