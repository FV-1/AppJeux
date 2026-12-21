import { PLATFORM_NAMES, SYSTEM_NAMES, type Game } from '@shared/types'

export const displayName = (g: Game) => g.customName || g.fiche?.title || g.folder.split(/[\\/]/).pop() || 'Jeu'

/** D'où vient le jeu : sa console (jeu émulé), sa Plateforme, ou « Hors plateforme ». */
export const sourceName = (g: Game) => (g.emulation ? SYSTEM_NAMES[g.emulation.system] : g.platform ? PLATFORM_NAMES[g.platform] : 'Hors plateforme')

/** Source affichée en complément (vide pour un jeu PC hors plateforme). */
export const sourceTag = (g: Game) => (g.emulation || g.platform ? sourceName(g) : '')

export function playtime(sec: number): string {
  if (!sec) return 'Jamais joué'
  if (sec < 60) return '< 1 min'
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return h < 10 && min % 60 ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${h} h`
}

/** Nombre à la française (« 52 606 ») : espace insécable ordinaire, car la fine insécable d'Intl manque dans la police de l'interface. */
export function count(n: number, digits = 0): string {
  return n.toLocaleString('fr-FR', { maximumFractionDigits: digits }).replace(/\u202f/g, '\u00a0')
}

export function size(bytes?: number): string {
  if (bytes == null) return '…'
  const gb = bytes / 1024 ** 3
  if (gb < 1) return `${Math.round(bytes / 1024 ** 2)} Mo`
  return `${gb.toFixed(1).replace('.', ',')} Go`
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' })

/** Taille d'un petit fichier ou dossier : Ko sous 1 Mo (une sauvegarde pèse souvent quelques Ko), puis Mo et Go. */
export function fileSize(bytes: number): string {
  if (bytes < 1024 ** 2) return `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1024))} Ko`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0).replace('.', ',')} Mo`
  return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} Go`
}

export function ago(ts?: number): string {
  if (!ts) return 'Jamais'
  const s = (ts - Date.now()) / 1000
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60]
  ]
  for (const [u, n] of units) if (Math.abs(s) >= n) return capitalize(rtf.format(Math.round(s / n), u))
  return "À l'instant"
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Teinte stable dérivée du nom, pour les visuels de secours. */
export function hue(s: string): number {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

export function errorMessage(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err)
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
