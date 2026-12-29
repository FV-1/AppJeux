import { app, nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import { parseThumbUrl } from '@shared/thumbs'
import { debugFetch } from './debugLog'
import { imagesRoot, localPathOf } from './images'

/** Vignettes des jaquettes (voir shared/thumbs.ts) : fabriquées une fois, puis relues sur le disque. */
const thumbsRoot = () => join(app.getPath('userData'), 'vignettes')

/** Au-delà, le dossier est vidé au démarrage : il se reconstruit au fil de l'affichage. */
const MAX_FILES = 6000
const MAX_SOURCE_BYTES = 20 * 1024 * 1024
/** Version du format des vignettes : la relever les fait refaire (2 : réduction « best », JPEG 92, plus nettes). */
const THUMB_VERSION = 2

interface Image {
  buf: Buffer
  type: string
}

function sniff(buf: Buffer): string | null {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG') return 'image/png'
  if (buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif'
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** PNG animé : le chunk acTL précède les données d'image. Réduit, il perdrait son animation. */
function isAnimatedPng(buf: Buffer): boolean {
  const actl = buf.indexOf('acTL', 8, 'latin1')
  return actl > 0 && actl < buf.indexOf('IDAT', 8, 'latin1')
}

function hasTransparency(bitmap: Buffer): boolean {
  for (let i = 3; i < bitmap.length; i += 4) if (bitmap[i] < 255) return true
  return false
}

async function readSource(src: string): Promise<Buffer | null> {
  if (src.startsWith('appjeux://img/')) {
    const root = imagesRoot()
    const path = localPathOf(src)
    if (!path || !normalize(path).startsWith(root + sep)) return null
    return readFile(path).catch(() => null)
  }
  const res = await debugFetch(src, { signal: AbortSignal.timeout(20_000) }, 'Vignettes').catch(() => null)
  if (!res?.ok || !res.headers.get('content-type')?.startsWith('image/')) return null
  const buf = Buffer.from(await res.arrayBuffer())
  return buf.length <= MAX_SOURCE_BYTES ? buf : null
}

/** Réduit une image à `width` pixels de large ; l'original est gardé s'il est déjà assez petit ou animé. */
function shrink(buf: Buffer, width: number): { image: Image; keep: boolean } | null {
  const type = sniff(buf)
  if (!type) return null
  if (type !== 'image/jpeg' && type !== 'image/png') return { image: { buf, type }, keep: false }
  if (type === 'image/png' && isAnimatedPng(buf)) return { image: { buf, type }, keep: false }
  const img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) return null
  if (img.getSize().width <= width * 1.15) return { image: { buf, type }, keep: true }
  const small = img.resize({ width, quality: 'best' })
  const png = type === 'image/png' && hasTransparency(small.toBitmap())
  return { image: png ? { buf: small.toPNG(), type: 'image/png' } : { buf: small.toJPEG(92), type: 'image/jpeg' }, keep: true }
}

const inflight = new Map<string, Promise<Image | null>>()
/** Les réductions passent une par une : un écran plein de nouvelles jaquettes ne bloque pas le processus principal d'un coup. */
let queue: Promise<unknown> = Promise.resolve()
const oneAtATime = <T>(job: () => T): Promise<T> => {
  const run = queue.then(() => new Promise<T>((resolve, reject) => setImmediate(() => { try { resolve(job()) } catch (e) { reject(e) } })))
  queue = run.catch(() => undefined)
  return run
}

async function make(src: string, width: number, file: string): Promise<Image | null> {
  const cached = await readFile(file).catch(() => null)
  if (cached) {
    const type = sniff(cached)
    if (type) return { buf: cached, type }
  }
  const source = await readSource(src)
  if (!source) return null
  const out = await oneAtATime(() => shrink(source, width)).catch(() => null)
  if (!out) return null
  if (out.keep) {
    await mkdir(thumbsRoot(), { recursive: true })
    await writeFile(file, out.image.buf).catch(() => undefined)
  }
  return out.image
}

/** Réponse à une adresse appjeux://vignette/<largeur>?src=<image>. */
export async function serveThumb(url: string): Promise<Response> {
  const req = parseThumbUrl(url)
  if (!req) return new Response('Interdit', { status: 403 })
  const key = createHash('sha1').update(`${THUMB_VERSION}|${req.width}|${req.src}`).digest('hex')
  let job = inflight.get(key)
  if (!job) {
    job = make(req.src, req.width, join(thumbsRoot(), key)).finally(() => inflight.delete(key))
    inflight.set(key, job)
  }
  const image = await job
  if (!image) return new Response('Introuvable', { status: 404 })
  return new Response(new Uint8Array(image.buf), {
    headers: {
      'Content-Type': image.type,
      'Access-Control-Allow-Origin': '*',
      // Une vignette suit son adresse d'origine, qui ne change jamais de contenu (voir le protocole appjeux://img).
      'Cache-Control': 'public, max-age=31536000, immutable'
    }
  })
}

/** Vide le dossier des vignettes s'il est devenu trop gros (catalogue Découvrir parcouru en entier, par exemple). */
export async function pruneThumbs(): Promise<void> {
  const files = await readdir(thumbsRoot()).catch(() => [] as string[])
  if (files.length > MAX_FILES) await rm(thumbsRoot(), { recursive: true, force: true }).catch(() => undefined)
}
