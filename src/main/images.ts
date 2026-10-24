import { app } from 'electron'
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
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

/** Télécharge la première image disponible de la liste ; renvoie son URL locale. */
async function downloadFirst(gameId: string, name: string, urls: string[], timeoutMs = 20000): Promise<string | undefined> {
  for (const url of urls) {
    try {
      const res = await debugFetch(url, { signal: AbortSignal.timeout(timeoutMs) }, 'Cache images')
      const type = res.headers.get('content-type')
      if (!res.ok || !type?.startsWith('image/')) continue
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length < 2000) continue
      const file = name + extFrom(url, type)
      await writeFile(join(gameDir(gameId), file), buf)
      return localUrl(gameId, file)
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
  const file = `${VISUAL_NAMES[kind]}-perso-${Date.now()}${extname(source).toLowerCase() || '.jpg'}`
  await copyFile(source, join(gameDir(gameId), file))
  return localUrl(gameId, file)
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
