// Installateur à l'image d'AppJeux (installer/) : une fenêtre WPF qui embarque l'installateur NSIS et le lance en silencieux.
// À lancer après electron-builder. Produit dist/AppJeux-Installation-X.Y.Z.exe, pour la première installation ;
// les mises à jour automatiques gardent l'installateur NSIS (AppJeux-Setup-X.Y.Z.exe).
// Usage : node scripts/build-installation.mjs
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const setup = join('dist', `AppJeux Setup ${version}.exe`)
if (!existsSync(setup)) throw new Error(`Installateur introuvable : ${setup} (lancer electron-builder avant)`)

const sizeOf = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((sum, e) => sum + (e.isDirectory() ? sizeOf(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0)
const installedSize = existsSync(join('dist', 'win-unpacked')) ? sizeOf(join('dist', 'win-unpacked')) : 0

const work = join('dist', 'installation')
rmSync(work, { recursive: true, force: true })
mkdirSync(work, { recursive: true })
copyFileSync(setup, join(work, 'setup.exe'))

execFileSync('dotnet', ['build', join('installer', 'AppJeuxInstallation.csproj'), '-c', 'Release', '-nologo', `-p:Version=${version}`, `-p:InstalledSize=${installedSize}`, '-o', join(work, 'out')], { stdio: 'inherit' })

const out = join('dist', `AppJeux-Installation-${version}.exe`)
copyFileSync(join(work, 'out', 'AppJeux-Installation.exe'), out)
console.log(`${out} (${Math.round(statSync(out).size / 1024 / 1024)} Mo)`)
