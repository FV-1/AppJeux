// Nettoyage des seuls fichiers générés ; les sources et données de l'application restent hors cible.
import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'))
function removeGenerated(target, recursive = false) {
  const absolute = resolve(target)
  const inside = relative(root, absolute)
  if (!inside || inside.startsWith('..' + sep) || inside === '..') throw new Error('Nettoyage hors du projet refusé.')
  if (!existsSync(absolute)) return
  if (lstatSync(absolute).isSymbolicLink() || realpathSync(absolute) !== absolute) throw new Error('Nettoyage via un lien refusé : ' + absolute)
  rmSync(absolute, { recursive, force: true })
}

export function cleanOut() {
  removeGenerated(join(root, 'out'), true)
}

export function cleanOldInstallers() {
  const folder = join(root, 'dist')
  if (!existsSync(folder)) return
  if (lstatSync(folder).isSymbolicLink() || realpathSync(folder) !== folder) throw new Error('Dossier dist redirigé : nettoyage refusé.')
  const installers = readdirSync(folder).filter(name => /^AppJeux Setup \d+\.\d+\.\d+\.exe$/.test(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  for (const name of installers.slice(0, -2)) {
    removeGenerated(join(folder, name))
    removeGenerated(join(folder, name + '.blockmap'))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  if (mode && !['--out', '--dist'].includes(mode)) throw new Error('Option attendue : --out ou --dist.')
  if (mode !== '--dist') cleanOut()
  if (mode !== '--out') cleanOldInstallers()
  console.log('Nettoyage terminé (deux installateurs récents conservés).')
}
