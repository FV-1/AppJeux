import type { DownloadTask } from '@shared/types'

/** Étapes qui suivent le transfert et avancent seules : vérification VirusTotal, extraction, ajout à la bibliothèque. */
export const isProcessing = (t: DownloadTask) =>
  ['waiting', 'checking', 'extracting', 'scanning'].includes(t.importStatus ?? '') ||
  t.archiveIntegrity === 'checking' ||
  ['hashing', 'checking', 'uploading'].includes(t.virusTotal?.status ?? '')

/**
 * Page Téléchargements : le transfert mis en avant (le premier qui avance, sinon le premier en pause),
 * ce qui reste « à suivre » (autres transferts, étapes après le transfert, extraction à confirmer),
 * et les terminés (ajoutés, à extraire, arrêtés, interrompus).
 */
export function downloadGroups(tasks: DownloadTask[]) {
  const featured = tasks.find((t) => t.status === 'downloading') ?? tasks.find((t) => t.status === 'paused')
  const rest = tasks.filter((t) => t !== featured)
  const next = rest.filter((t) => t.status === 'downloading' || t.status === 'paused' || (t.status === 'completed' && (isProcessing(t) || t.importStatus === 'blocked')))
  const done = rest.filter((t) => !next.includes(t))
  return { featured, next, done }
}

/** Sous-titre de la page : « 1 en cours · 2 à suivre · 3 terminés ». */
export function downloadSummary(tasks: DownloadTask[]): string {
  if (!tasks.length) return 'Aucun transfert en cours'
  const { featured, next, done } = downloadGroups(tasks)
  const running = tasks.filter((t) => t.status === 'downloading').length
  const waiting = next.filter((t) => t.status !== 'downloading').length + (featured && featured.status !== 'downloading' ? 1 : 0)
  const parts = [running && `${running} en cours`, waiting && `${waiting} à suivre`, done.length && `${done.length} terminé${done.length > 1 ? 's' : ''}`]
  return parts.filter(Boolean).join(' · ')
}

/** Pourcentage reçu, arrondi vers le bas (jamais « 100 % » avant la fin) ; undefined si la taille est inconnue. */
export const downloadPercent = (t: DownloadTask) => (t.total > 0 ? Math.min(100, Math.floor((t.received / t.total) * 100)) : undefined)

/** Temps restant au débit actuel et heure de fin estimée. */
export function downloadEta(t: DownloadTask, now = Date.now()): { seconds: number; end: Date } | undefined {
  if (t.status !== 'downloading' || t.speed <= 0 || t.total <= t.received) return undefined
  const seconds = Math.ceil((t.total - t.received) / t.speed)
  return { seconds, end: new Date(now + seconds * 1000) }
}

/** Durée arrondie une seule fois, puis découpée : jamais « 60 s » ni « 1 h 60 min ». */
export function duration(seconds: number): string {
  const s = Math.ceil(seconds), m = Math.ceil(s / 60)
  return s < 60 ? `${s} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}

/* ---------------- Débit récent (courbe du transfert mis en avant) ---------------- */

export interface SpeedSample { t: number; v: number }
/** Cinq minutes de débit, un relevé toutes les deux secondes au plus (la liste est relue toutes les 0,7 s). */
const SPAN = 5 * 60_000
const STEP = 2_000
const speeds = new Map<string, SpeedSample[]>()

/** Note le débit des transferts en cours ; oublie ceux qui ont disparu de la liste. */
export function recordSpeeds(tasks: DownloadTask[], now = Date.now()) {
  const ids = new Set(tasks.map((t) => t.id))
  for (const id of speeds.keys()) if (!ids.has(id)) speeds.delete(id)
  for (const t of tasks) {
    if (t.status !== 'downloading' || t.notice) continue
    const list = speeds.get(t.id) ?? []
    const last = list[list.length - 1]
    if (last && now - last.t < STEP) continue
    list.push({ t: now, v: t.speed })
    while (list.length && list[0].t < now - SPAN) list.shift()
    speeds.set(t.id, list)
  }
}

export const speedHistory = (id: string): SpeedSample[] => speeds.get(id) ?? []
export const clearSpeeds = () => speeds.clear()

/** Tracé de la courbe (ligne et aire) dans une boîte w × h, et la durée couverte ; undefined sous deux relevés. */
export function sparkline(samples: SpeedSample[], w = 300, h = 56): { line: string; area: string; minutes: number; min: number; max: number } | undefined {
  if (samples.length < 2) return undefined
  const t0 = samples[0].t, t1 = samples[samples.length - 1].t
  if (t1 <= t0) return undefined
  const values = samples.map((s) => s.v)
  const max = Math.max(...values), min = Math.min(...values)
  const top = max || 1
  const x = (t: number) => (((t - t0) / (t1 - t0)) * w).toFixed(1)
  const y = (v: number) => (h - 2 - (v / top) * (h - 6)).toFixed(1)
  const line = samples.map((s, i) => `${i ? 'L' : 'M'}${x(s.t)} ${y(s.v)}`).join(' ')
  return { line, area: `${line} L${w} ${h} L0 ${h} Z`, minutes: Math.max(1, Math.round((t1 - t0) / 60_000)), min, max }
}
