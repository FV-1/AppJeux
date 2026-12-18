// Teinte des jaquettes : pour une couleur choisie, trouve pour chaque jeu la jaquette (actuelle ou
// proposée par SteamGridDB) dont l'image est la plus proche de cette couleur.
import { app, nativeImage } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { oklab } from '@shared/color'
import { debugFetch } from './debugLog'

/**
 * Échantillons d'une image : 24 × 36 pixels en OKLab, arrondis au millième (assez précis, et
 * léger à garder en cache). Renvoie null si l'image ne se décode pas.
 */
export function samplesOf(buffer: Buffer): number[] | null {
  const img = nativeImage.createFromBuffer(buffer)
  if (img.isEmpty()) return null
  const small = img.resize({ width: 24, height: 36, quality: 'good' })
  const bmp = small.toBitmap() // BGRA
  const out: number[] = []
  for (let i = 0; i + 3 < bmp.length; i += 4) {
    const [L, A, B] = oklab(bmp[i + 2], bmp[i + 1], bmp[i])
    out.push(Math.round(L * 1000), Math.round(A * 1000), Math.round(B * 1000))
  }
  return out
}

/** Clarté d'une image : moyenne (OKLab L, de 0 à 1) et part des pixels sombres, sur les pixels visibles seulement. */
export interface ImageLight {
  light: number
  dark: number
}

/** Pixel sombre : moins clair qu'un gris #444, difficile à voir sur une bannière sombre. */
const DARK_L = 0.35

/** Clarté d'une image BGRA (pixels transparents ignorés) ; null si aucun pixel visible. */
export function lightOfBitmap(bgra: Uint8Array): ImageLight | null {
  let n = 0
  let sum = 0
  let dark = 0
  for (let i = 0; i + 3 < bgra.length; i += 4) {
    if (bgra[i + 3] < 128) continue
    const L = oklab(bgra[i + 2], bgra[i + 1], bgra[i])[0]
    n++
    sum += L
    if (L < DARK_L) dark++
  }
  return n ? { light: sum / n, dark: dark / n } : null
}

/** Clarté d'une image encodée (PNG, JPEG), mesurée sur une copie de 48 px de côté au plus. */
export function imageLightOf(buffer: Buffer): ImageLight | null {
  const img = nativeImage.createFromBuffer(buffer)
  if (img.isEmpty()) return null
  const { width, height } = img.getSize()
  const scale = Math.min(1, 48 / Math.max(width, height))
  const small = img.resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), quality: 'good' })
  return lightOfBitmap(small.toBitmap())
}

/* ---------------- Cache des analyses ---------------- */

export interface AnalyzedCover {
  /** Image en taille réelle à télécharger si elle est retenue (vide = jaquette actuelle). */
  url: string
  samples: number[]
  /** Copie déjà téléchargée, réutilisée si on revient à cette couleur. */
  local?: string
}

const cacheDir = () => join(app.getPath('userData'), 'teintes')
const cacheFile = (gameId: string) => join(cacheDir(), `${gameId}.json`)

export async function loadAnalysis(gameId: string): Promise<AnalyzedCover[] | null> {
  if (!existsSync(cacheFile(gameId))) return null
  try {
    return JSON.parse(await readFile(cacheFile(gameId), 'utf8')) as AnalyzedCover[]
  } catch {
    return null
  }
}

export async function saveAnalysis(gameId: string, covers: AnalyzedCover[]): Promise<void> {
  await mkdir(cacheDir(), { recursive: true })
  await writeFile(cacheFile(gameId), JSON.stringify(covers), 'utf8')
}

export async function fetchBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await debugFetch(url, { signal: AbortSignal.timeout(15000) }, 'Analyse images')
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

/** Oublie l'analyse d'un jeu (nouvelle Fiche ou jaquette choisie à la main). */
export async function forgetAnalysis(gameId: string): Promise<void> {
  await rm(cacheFile(gameId), { force: true })
}

/**
 * Couleur dominante et vive d'une image (pour la barre lumineuse de la manette) : les pixels
 * sont regroupés par teinte, pondérés par leur saturation, puis la teinte gagnante est ravivée.
 */
export function vividColor(buffer: Buffer): [number, number, number] | null {
  const img = nativeImage.createFromBuffer(buffer)
  if (img.isEmpty()) return null
  const bmp = img.resize({ width: 24, height: 36, quality: 'good' }).toBitmap() // BGRA
  const buckets = Array.from({ length: 24 }, () => ({ w: 0, h: 0 }))
  for (let i = 0; i + 3 < bmp.length; i += 4) {
    const r = bmp[i + 2] / 255
    const g = bmp[i + 1] / 255
    const b = bmp[i] / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const sat = max ? (max - min) / max : 0
    if (sat < 0.25 || max < 0.2) continue
    const d = max - min
    let h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d
    h = ((h * 60) % 360 + 360) % 360
    const k = Math.floor(h / 15)
    buckets[k].w += sat * max
    buckets[k].h += h * sat * max
  }
  const best = buckets.reduce((a, b) => (b.w > a.w ? b : a))
  if (best.w < 0.5) return null // image presque grise : on garde la couleur de l'appli
  const h = best.h / best.w
  // Teinte pleinement saturée et lumineuse (TSV → RVB).
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return [f(5), f(3), f(1)]
}
