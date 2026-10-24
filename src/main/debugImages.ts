import { createHash } from 'node:crypto'
import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, join, relative, resolve, sep } from 'node:path'
import type { Game, DiscoverItem } from '@shared/types'
import type { DebugImage } from '@shared/debug'
import type { DebugLog } from './debugLog'

const LIMIT = 5000
const idOf = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 24)
export async function inventoryImages(root: string, games: Game[], discover: DiscoverItem[], log: DebugLog): Promise<{ rows: DebugImage[]; truncated: boolean }> {
  root = resolve(root)
  const realRoot = await realpath(root).catch(() => root)
  const rows: DebugImage[] = [], references = new Set<string>()
  let truncated = false
  const add = async (title: string, role: string, url: string | undefined, gameId?: string) => {
    if (!url) return
    if (rows.length >= LIMIT) { truncated = true; return }
    const entry: DebugImage = { id: idOf(`${gameId || title}:${role}:${url}`), gameId, title, role, url: log.url(url), status: 'remote' }
    if (/^https?:\/\//.test(url)) { rows.push(entry); return }
    if (!url.startsWith('appjeux://img/')) return
    try {
      const parsed = new URL(url)
      const file = resolve(root, '.' + decodeURIComponent(parsed.pathname))
      if (!file.startsWith(root + sep)) return
      entry.path = file; entry.preview = url
      references.add(file.toLowerCase())
      try {
        const actual = await realpath(file)
        if (!actual.startsWith(realRoot + sep)) { entry.status = 'missing'; entry.preview = undefined; rows.push(entry); return }
        const info = await stat(file)
        entry.status = info.isFile() ? 'present' : 'missing'; entry.bytes = info.size; entry.modifiedAt = info.mtimeMs
      } catch { entry.status = 'missing' }
      rows.push(entry)
    } catch { /* URL de cache invalide : ne jamais sortir du dossier d'images. */ }
  }
  for (const game of games) {
    const title = game.customName || game.fiche?.title || basename(game.folder)
    const fiche = game.fiche
    if (!fiche) continue
    for (const role of ['cover', 'hero', 'logo', 'coverOriginal'] as const) await add(title, role, fiche[role], game.id)
    for (const [i, url] of (fiche.screenshots || []).entries()) await add(title, `capture ${i + 1}`, url, game.id)
    for (const [role, url] of Object.entries(fiche.posters || {})) await add(title, `aperçu ${role}`, url, game.id)
  }
  for (const item of discover) {
    await add(item.title, 'Découvrir / jaquette', item.cover)
    await add(item.title, 'Découvrir / bandeau', item.header)
  }
  const walk = async (folder: string, depth: number): Promise<void> => {
    if (depth > 3) return
    for (const file of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      if (rows.length >= LIMIT) { truncated = true; return }
      const location = join(folder, file.name)
      if (file.isDirectory()) { await walk(location, depth + 1); continue }
      if (!file.isFile() || !/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name) || references.has(location.toLowerCase())) continue
      const info = await stat(location).catch(() => undefined)
      if (!info) continue
      const rel = relative(root, location).split(sep), gameId = rel[0]
      const game = games.find(g => g.id === gameId)
      rows.push({ id: idOf(location), gameId, title: game?.customName || game?.fiche?.title || (game ? basename(game.folder) : 'Sans jeu référencé'), role: 'Cache non référencé', url: `appjeux://img/${rel.map(encodeURIComponent).join('/')}`, preview: `appjeux://img/${rel.map(encodeURIComponent).join('/')}`, path: location, status: 'orphan', bytes: info.size, modifiedAt: info.mtimeMs })
    }
  }
  await walk(root, 0)
  return { rows, truncated }
}
