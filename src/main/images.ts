import { app, nativeImage, type NativeImage } from 'electron'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { Fiche, VisualKind } from '@shared/types'
import type { ImageSources } from './sources'
import { debugFetch } from './debugLog'
import { CARD_ART_SIZE, composeIcon, contentBox, FIGURE_FILL, hasTransparency as bitmapTransparent, ICON_FILL, iconSize, keyLightBackground, nearestScale, PIXEL_ART_MAX, squareCrop, TOP_BIAS } from './cardArt'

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
const MAX_WIDTH: Record<string, number> = { jaquette: 600, banniere: 1920, logo: 800, capture: 1920, carte: 900 }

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

/** Images des cartes à collectionner : un dossier à part, gardé quand un jeu est retiré (sa Série est archivée). */
const CARDS_DIR = 'cartes'

/** Préfixe des images de cartes remises au format commun (les plus anciennes sont retraitées). */
export const CARD_ART_PREFIX = 'carte2-'

/** Familles dont la photo est recadrée vers le haut (visages, titres de jaquette). */
const TOP_KINDS = new Set(['character', 'boss', 'cover'])

/**
 * Remet l'image d'une carte au format commun : carré de CARD_ART_SIZE, bords vides retirés. Une photo remplit
 * le carré ; une icône (détourée, ou sur fond blanc) y est centrée avec une marge fixe, sur un fond tiré de sa
 * couleur. Renvoie un JPEG, ou null si l'image est illisible.
 */
export function normalizeCardImage(buf: Buffer, kind: string): Buffer | null {
  let img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) return null
  // Les très grandes images sont d'abord réduites : les calculs pixel par pixel restent rapides.
  if (img.getSize().width > 1600) img = img.resize({ width: 1600, quality: 'good' })
  const { width, height } = img.getSize()
  const bmp = new Uint8Array(img.toBitmap())
  const keyed = keyLightBackground(bmp, width, height)
  const transparent = keyed || bitmapTransparent(bmp)
  const box = contentBox(bmp, width, height)
  // Peu de contenu au milieu d'un grand fond : c'est une icône, pas une photo.
  const icon = transparent || box.width * box.height < 0.7 * width * height
  if (!icon) {
    const crop = squareCrop(box.width, box.height, TOP_KINDS.has(kind) ? TOP_BIAS : 0.5)
    return img
      .crop({ x: box.x + crop.x, y: box.y + crop.y, width: crop.width, height: crop.height })
      .resize({ width: CARD_ART_SIZE, height: CARD_ART_SIZE, quality: 'best' })
      .toJPEG(86)
  }
  const source = keyed ? nativeImage.createFromBitmap(Buffer.from(bmp), { width, height }) : img
  const cropped = source.crop(box)
  const fill = kind === 'character' || kind === 'boss' ? FIGURE_FILL : ICON_FILL
  let square: Uint8Array
  if (Math.max(box.width, box.height) <= PIXEL_ART_MAX) {
    // Pixel art (icône de 16 à 128 px) : agrandi d'un facteur entier, sans flou.
    const factor = Math.floor((CARD_ART_SIZE * fill) / Math.max(box.width, box.height))
    square = composeIcon(nearestScale(new Uint8Array(cropped.toBitmap()), box.width, box.height, factor), box.width * factor, box.height * factor)
  } else {
    const size = iconSize(box.width, box.height, CARD_ART_SIZE, fill)
    square = composeIcon(new Uint8Array(cropped.resize({ ...size, quality: 'best' }).toBitmap()), size.width, size.height)
  }
  return nativeImage.createFromBitmap(Buffer.from(square), { width: CARD_ART_SIZE, height: CARD_ART_SIZE }).toJPEG(88)
}

/**
 * Adresse de téléchargement d'une image de carte. Fandom sert du WebP (illisible pour nativeImage) sauf si
 * l'on demande le format d'origine.
 */
export function cardDownloadUrl(url: string): string {
  if (!/^https:\/\/static\.wikia\.nocookie\.net\//.test(url) || /[?&]format=/.test(url)) return url
  return url + (url.includes('?') ? '&' : '?') + 'format=original'
}

/** Image d'origine d'une carte : visuel déjà en cache, ou image en ligne (même petite : icônes d'objets). */
async function cardSource(url: string): Promise<Buffer | null> {
  const local = localPathOf(url)
  if (local) return readFile(local).catch(() => null)
  try {
    // Sans navigateur identifié, Fandom répond par une page de vérification au lieu de l'image.
    const res = await debugFetch(cardDownloadUrl(url), { headers: { 'User-Agent': 'AppJeux/0.1 (launcher personnel)' }, signal: AbortSignal.timeout(20000) }, 'Cache images')
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    return null
  }
}

/**
 * Copie locale, au format commun, de l'image d'une carte obtenue : l'album reste lisible hors ligne et toutes
 * les cartes se ressemblent. Une image impossible à retraiter (GIF animé…) est gardée telle quelle. Undefined
 * si elle n'a pas pu être récupérée.
 */
export async function cacheCardImage(cardId: string, url: string, kind = ''): Promise<string | undefined> {
  const buf = await cardSource(url)
  if (!buf) return undefined
  await mkdir(gameDir(CARDS_DIR), { recursive: true })
  // Nom daté : une image n'est jamais réécrite sous le même nom (elle reste en cache dans l'interface).
  const name = `${cardId.replace(/[^a-z0-9-]+/gi, '-')}-${Date.now()}`
  let art: Buffer | null = null
  try {
    art = normalizeCardImage(buf, kind)
  } catch {
    art = null
  }
  if (art) {
    const file = `${CARD_ART_PREFIX}${name}.jpg`
    await writeFile(join(gameDir(CARDS_DIR), file), art)
    return localUrl(CARDS_DIR, file)
  }
  return writeVisual(CARDS_DIR, `carte-${name}`, buf, extFrom(url, null))
}

/** Supprime l'ancienne image locale d'une carte (remplacée par sa version au format commun). */
export async function removeCardImage(url: string): Promise<void> {
  const path = localPathOf(url)
  if (path && url.startsWith(`appjeux://img/${CARDS_DIR}/`)) await rm(path, { force: true }).catch(() => undefined)
}

/** Supprime les images de cartes que plus rien n'utilise (voir pruneGameImages). */
export const pruneCardImages = (used: (url: string) => boolean) => pruneGameImages(CARDS_DIR, used)

export async function removeCardImages(): Promise<void> {
  await rm(gameDir(CARDS_DIR), { recursive: true, force: true })
}
