// Notes d'une release GitHub : la section de la version dans CHANGELOG.md (utilisé par .github/workflows/release.yml).
// Usage : node scripts/release-notes.mjs 0.9.18
import { readFileSync } from 'node:fs'
import { releaseSection } from './changelog.mjs'

const [version] = process.argv.slice(2)
if (!version) throw new Error('Usage : node scripts/release-notes.mjs <version>')
const notes = releaseSection(readFileSync('CHANGELOG.md', 'utf8'), version) || `AppJeux ${version}`
process.stdout.write(
  `${notes}\n\n---\n\nInstaller : télécharger \`AppJeux-Setup-${version}.exe\` ci-dessous et le lancer. ` +
    "L'installateur n'est pas signé : Windows SmartScreen peut afficher « Informations complémentaires › Exécuter quand même ».\n"
)
