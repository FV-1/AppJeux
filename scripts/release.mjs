// Publie une nouvelle version d'AppJeux dans le dossier de mises à jour, puis sur GitHub.
// Usage : npm run release -- "Nouveautés de la version" [patch|minor|major]
//   Dossier : %LOCALAPPDATA%\AppJeux-mises-a-jour, ou la variable APPJEUX_UPDATES.
//   GitHub : commit « AppJeux X.Y.Z », tag vX.Y.Z et envoi ; le workflow Release construit l'installateur
//   et publie la release. APPJEUX_NO_GITHUB=1 s'en tient au dossier local.
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanOut, cleanOldInstallers } from './clean.mjs'
import { addRelease } from './changelog.mjs'

const [notes = '', bump = 'patch'] = process.argv.slice(2)
if (!['patch', 'minor', 'major'].includes(bump)) throw new Error(`Type de version inconnu : ${bump}`)

const folder = process.env.APPJEUX_UPDATES || join(process.env.LOCALAPPDATA ?? '', 'AppJeux-mises-a-jour')
// Lancé depuis VS Code, Electron hérite parfois de ce mode qui casse la construction.
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const sh = (cmd) => execSync(cmd, { stdio: 'inherit', env })

sh(`npm version ${bump} --no-git-tag-version`)
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
cleanOut()
sh('npx electron-vite build')
sh('npx electron-builder --win')

const file = `AppJeux Setup ${version}.exe`
if (!existsSync(join('dist', file))) throw new Error(`Installateur introuvable : dist/${file}`)
mkdirSync(folder, { recursive: true })
copyFileSync(join('dist', file), join(folder, file))
writeFileSync(
  join(folder, 'derniere-version.json'),
  JSON.stringify({ version, file, notes, date: new Date().toISOString() }, null, 2)
)

// On garde les deux dernières versions, pour pouvoir revenir en arrière.
const installers = readdirSync(folder)
  .filter((f) => /^AppJeux Setup [\d.]+\.exe$/.test(f))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
for (const old of installers.slice(0, -2)) rmSync(join(folder, old))
cleanOldInstallers()

// « Non publié » du CHANGELOG devient la section de cette version.
if (existsSync('CHANGELOG.md')) writeFileSync('CHANGELOG.md', addRelease(readFileSync('CHANGELOG.md', 'utf8'), version, notes))

console.log(`\nAppJeux ${version} publié dans ${folder}`)

if (process.env.APPJEUX_NO_GITHUB) console.log('GitHub : ignoré (APPJEUX_NO_GITHUB)')
else publishOnGitHub(version, notes)

/** Commit de tout le projet, tag vX.Y.Z et envoi sur la branche suivie (origin/main). Un échec n'annule pas la publication locale. */
function publishOnGitHub(version, notes) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const tag = `v${version}`
  let remote = 'origin'
  let branch = 'main'
  try {
    const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')
    ;[remote, branch] = [upstream.slice(0, upstream.indexOf('/')), upstream.slice(upstream.indexOf('/') + 1)]
    git('add', '-A')
    git('commit', '-m', `AppJeux ${version}`, ...(notes.trim() ? ['-m', notes.trim()] : []))
    git('tag', '-a', tag, '-m', `AppJeux ${version}`)
    sh(`git push ${remote} HEAD:${branch}`)
    sh(`git push ${remote} ${tag}`)
    console.log(`GitHub : ${tag} envoyé sur ${remote}/${branch}. La release se construit dans l'onglet Actions du dépôt (environ 10 min).`)
  } catch (err) {
    const detail = String(err.stderr || err.message).trim()
    console.warn(`\nGitHub : envoi incomplet (${detail}).\nLa version locale est bien publiée. Pour finir à la main :`)
    console.warn(`  git push ${remote} HEAD:${branch}\n  git push ${remote} ${tag}`)
    process.exitCode = 1
  }
}
