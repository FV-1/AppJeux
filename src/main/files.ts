import { readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { ExeFile } from './naming'

/** Taille réelle d'un dossier (Poids), en octets. */
export async function dirSize(root: string): Promise<number> {
  let total = 0
  const stack = [root]
  while (stack.length) {
    const dir = stack.pop()!
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    const files: string[] = []
    for (const e of entries) {
      const p = join(dir, e.name)
      if (e.isDirectory()) stack.push(p)
      else if (e.isFile()) files.push(p)
    }
    // Lots de stat en parallèle : beaucoup plus rapide sur des dossiers de jeux à milliers de fichiers.
    for (let i = 0; i < files.length; i += 64) {
      const sizes = await Promise.all(files.slice(i, i + 64).map((f) => stat(f).then((s) => s.size, () => 0)))
      for (const s of sizes) total += s
    }
  }
  return total
}

const SKIP_DIRS = /^(_commonredist|commonredist|redist|redistributables|directx|dotnet|vcredist|support|__installer|_installer|installers|prereqs?)$/i

/** Liste les .exe d'un Dossier d'installation (profondeur limitée). */
export async function findExes(root: string, maxDepth = 4, limit = 400): Promise<ExeFile[]> {
  const out: ExeFile[] = []
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (out.length >= limit) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = join(dir, e.name)
      if (e.isFile() && /\.exe$/i.test(e.name)) {
        const size = await stat(p).then((s) => s.size, () => 0)
        out.push({ rel: relative(root, p), size })
      }
    }
    if (depth >= maxDepth) return
    for (const e of entries) {
      if (e.isDirectory() && !SKIP_DIRS.test(e.name) && !e.name.startsWith('.appjeux-')) await walk(join(dir, e.name), depth + 1)
    }
  }
  await walk(root, 0)
  return out
}

export async function listSubfolders(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    return entries.filter((e) => e.isDirectory()).map((e) => join(root, e.name))
  } catch {
    return []
  }
}
