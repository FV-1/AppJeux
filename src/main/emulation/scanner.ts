// Recherche des Fichiers de jeu dans les dossiers de jeux émulés. Lecture seule : rien n'est déplacé, renommé ni supprimé.
import { readdir, realpath, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'

/** Profondeur maximale en mode récursif, et nombre maximal d'entrées lues par Scan (dossier gigantesque ou réseau lent). */
const MAX_DEPTH = 8
const MAX_ENTRIES = 50_000

export interface FoundFiles {
  files: string[]
  problems: { path: string; message: string }[]
}

/**
 * Liste les fichiers dont l'extension est dans `extensions` (sans point, en minuscules). Les liens symboliques et
 * jonctions sont suivis une seule fois (chemin réel déjà vu : ignoré), ce qui évite les boucles.
 */
export async function findGameFiles(root: string, extensions: string[], recursive: boolean): Promise<FoundFiles> {
  const out: FoundFiles = { files: [], problems: [] }
  const seen = new Set<string>()
  let entries = 0
  const walk = async (dir: string, depth: number): Promise<void> => {
    let real: string
    try {
      real = (await realpath(dir)).toLowerCase()
    } catch {
      out.problems.push({ path: dir, message: 'Dossier introuvable ou inaccessible' })
      return
    }
    if (seen.has(real)) return
    seen.add(real)
    let list
    try {
      list = await readdir(dir, { withFileTypes: true })
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      out.problems.push({ path: dir, message: code === 'EPERM' || code === 'EACCES' ? 'Accès refusé' : 'Dossier illisible' })
      return
    }
    const subdirs: string[] = []
    for (const e of list) {
      if (++entries > MAX_ENTRIES) {
        if (entries === MAX_ENTRIES + 1) out.problems.push({ path: root, message: `Scan arrêté après ${MAX_ENTRIES} éléments : choisis un dossier plus précis` })
        return
      }
      const p = join(dir, e.name)
      let isFile = e.isFile()
      let isDir = e.isDirectory()
      if (e.isSymbolicLink()) {
        const s = await stat(p).catch(() => null)
        isFile = !!s?.isFile()
        isDir = !!s?.isDirectory()
      }
      if (isFile && extensions.includes(extname(e.name).slice(1).toLowerCase())) out.files.push(p)
      else if (isDir && recursive && depth < MAX_DEPTH && !e.name.startsWith('.') && !e.name.startsWith('$')) subdirs.push(p)
    }
    for (const d of subdirs) await walk(d, depth + 1)
  }
  await walk(root, 0)
  return out
}
