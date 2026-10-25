import { app, nativeImage, type NativeImage } from 'electron'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { Fiche, VisualKind } from '@shared/types'
import type { ImageSources } from './sources'
import { debugFetch } from './debugLog'

export const imagesRoot = () => join(app.getPath('userData'), 'images')
const gameDir = (gameId: string) => join(imagesRoot(), gameId)
const localUrl = (gameId: string, file: string) => `appjeux://img/${gameId}/${encodeURIComponent(file)}`

function extFrom(url: string, type: string | null): string {
  if (type?.includes('png')) return '.png'
  if (type?.includes('webp')) return '.webp'
  if (type?.includes('gif')) return '.gif'
  if (type?.includes('jpeg') || type?.includes('jpg')) return '.jpg'
  const e = extname(new URL(url).pathname).toLowerCase()
  return ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(e) ? e : '.jpg'
}

/** Largeur d'affichage maximale par visuel (d'après le début du nom de fichier) : au-delà, l'image est réduite. */
const MAX_WIDTH: Record<string, number> = { jaquette: 600, banniere: 1920, logo: 800, capture: 1920 }

/** Vrai si un pixel au moins n'est pas opaque (BGRA). */
function hasTransparency(img: NativeImage): boolean {
  const bmp = img.toBitmap()
  for (let i = 3; i < bmp.length; i += 4) if (bmp[i] < 255) return true
  return false
}

/**
 * Réduit un visuel trop grand pour l'affichage et le réencode en JPEG (PNG s'il a de la transparence, toujours
 * pour un logo). Les GIF et WebP, souvent animés, restent tels quels. Garde l'original si rien n'est gagné.
 * Une bannière PNG de 6 Mo tombe ainsi à quelques centaines de Ko, bien plus rapide à décoder.
 */
export function shrinkImage(buf: Buffer, name: string, ext: string): { buf: Buffer; ext: string } {
  const max = MAX_WIDTH[name.split('-')[0]]
  if (!max || !['.png', '.jpg', '.jpeg'].includes(ext.toLowerCase())) return { buf, ext }
  const img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) return { buf, ext }
  const { width } = img.getSize()
  const isJpeg = ext.toLowerCase() !== '.png'
  if (width <= max && isJpeg) return { buf, ext }
  const sized = width > max ? img.resize({ width: max, quality: 'best' }) : img
  const png = name.startsWith('logo') || (!isJpeg && hasTransparency(sized))
  const out = png ? sized.toPNG() : sized.toJPEG(86)
  return out.length < buf.length ? { buf: out, ext: png ? '.png' : '.jpg' } : { buf, ext }
}

/** Enregistre un visuel dans le dossier du jeu, réduit si besoin ; renvoie son URL locale. */
async function writeVisual(gameId: string, name: string, buf: Buffer, ext: string): Promise<string> {
  const small = shrinkImage(buf, name, ext)
  const file = name + small.ext
  await writeFile(join(gameDir(gameId), file), small.buf)
  return localUrl(gameId, file)
}

/**
 * Réduit une image déjà en cache. Renvoie la nouvelle URL (fichier suffixé « -o »), ou l'ancienne s'il n'y a
 * rien à gagner. L'ancien fichier est laissé au ménage des images, une fois la Fiche enregistrée.
 */
export async function shrinkCached(url: string): Promise<string> {
  const path = localPathOf(url)
  const m = url.match(/^appjeux:\/\/img\/([^/]+)\//)
  if (!path || !m) return url
  const ext = extname(path)
  const name = basename(path, ext)
  if (name.endsWith('-o')) return url
  const buf = await readFile(path).catch(() => null)
  if (!buf) return url
  const small = shrinkImage(buf, name, ext)
  if (small.buf === buf) return url
  const file = `${name}-o${small.ext}`
  await writeFile(join(gameDir(m[1]), file), small.buf)
  return localUrl(m[1], file)
}

/** Télécharge la première image disponible de la liste ; renvoie son URL locale. */
async function downloadFirst(gameId: string, name: string, urls: string[], timeoutMs = 20000): Promise<string | undefined> {
  for (const url of urls) {
    try {
      const res = await debugFetch(url, { signal: AbortSignal.timeout(timeoutMs) }, 'Cache images')
      const type = res.headers.get('content-type')
      if (!res.ok || !type?.startsWith('image/')) continue
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length < 2000) continue
      return await writeVisual(gameId, name, buf, extFrom(url, type))
    } catch {
      // essaie la source suivante
    }
  }
  return undefined
}

/** Met en cache les visuels d'une Fiche pour un affichage hors ligne. */
export async function cacheFicheImages(gameId: string, fiche: Fiche, sources: ImageSources): Promise<Fiche> {
  await mkdir(gameDir(gameId), { recursive: true })
  // Noms datés : l'ancienne Fiche reste affichée (et en cache) tant que la nouvelle n'est pas prête.
  const stamp = Date.now()
  const [cover, hero, logo] = await Promise.all([
    downloadFirst(gameId, `jaquette-${stamp}`, sources.cover),
    downloadFirst(gameId, `banniere-${stamp}`, sources.hero),
    downloadFirst(gameId, `logo-${stamp}`, sources.logo)
  ])
  const screenshots: string[] = []
  for (const [i, url] of fiche.screenshots.entries()) {
    const local = await downloadFirst(gameId, `capture-${i + 1}-${stamp}`, [url])
    if (local) screenshots.push(local)
  }
  // Les visuels de l'ancienne Fiche sont retirés une fois la nouvelle téléchargée.
  const kept = new Set([cover, hero, logo, ...screenshots].filter((u): u is string => !!u).map((u) => decodeURIComponent(u.split('/').pop()!)))
  for (const file of await readdir(gameDir(gameId)).catch(() => [] as string[])) {
    if (!kept.has(file)) await rm(join(gameDir(gameId), file), { force: true }).catch(() => undefined)
  }
  return { ...fiche, cover, hero, logo, screenshots }
}

const VISUAL_NAMES: Record<VisualKind, string> = { cover: 'jaquette', hero: 'banniere', logo: 'logo' }

/** Remplace un visuel par une image locale choisie par l'utilisateur. */
export async function setLocalImage(gameId: string, kind: VisualKind, source: string): Promise<string> {
  await mkdir(gameDir(gameId), { recursive: true })
  return writeVisual(gameId, `${VISUAL_NAMES[kind]}-perso-${Date.now()}`, await readFile(source), extname(source).toLowerCase() || '.jpg')
}

/** Remplace un visuel par une image en ligne (SteamGridDB), mise en cache pour l'affichage hors ligne. */
export async function setRemoteImage(gameId: string, kind: VisualKind, url: string): Promise<string> {
  await mkdir(gameDir(gameId), { recursive: true })
  // Les visuels animés pèsent souvent plusieurs Mo : on leur laisse le temps de descendre.
  const local = await downloadFirst(gameId, `${VISUAL_NAMES[kind]}-sgdb-${Date.now()}`, [url], 180_000)
  if (!local) throw new Error("Impossible de télécharger l'image choisie")
  return local
}

/** Enregistre l'aperçu fixe d'un visuel animé. */
export async function savePoster(gameId: string, kind: VisualKind, data: Uint8Array): Promise<string> {
  await mkdir(gameDir(gameId), { recursive: true })
  const file = `${VISUAL_NAMES[kind]}-apercu-${Date.now()}.webp`
  await writeFile(join(gameDir(gameId), file), Buffer.from(data))
  return localUrl(gameId, file)
}

/** Fichier sur le disque d'une image en cache (adresse appjeux://img/…). */
export function localPathOf(url: string): string | null {
  const m = url.match(/^appjeux:\/\/img\/([^/]+)\/(.+)$/)
  return m ? join(imagesRoot(), m[1], decodeURIComponent(m[2])) : null
}

/**
 * Retire du dossier d'un jeu les images que plus rien n'utilise (visuels remplacés à la main). Les fichiers
 * de moins d'une minute sont épargnés : un visuel ou un aperçu peut être en cours d'enregistrement.
 */
export async function pruneGameImages(gameId: string, used: (url: string) => boolean): Promise<number> {
  let removed = 0
  for (const file of await readdir(gameDir(gameId)).catch(() => [] as string[])) {
    if (used(localUrl(gameId, file))) continue
    const path = join(gameDir(gameId), file)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile() || Date.now() - info.mtimeMs < 60_000) continue
    if (await rm(path, { force: true }).then(() => true, () => false)) removed++
  }
  return removed
}

export async function removeGameImages(gameId: string): Promise<void> {
  await rm(gameDir(gameId), { recursive: true, force: true })
}
