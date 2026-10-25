import { app } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import embedded from '../../data/liens_extraits_clean.json'

export type CatalogueEntry = (typeof embedded)[number]

/**
 * Catalogue de remplacement : déposé dans le dossier de données, il est pris sans republier AppJeux.
 * Hors d'Electron (tests, scripts), seule la copie intégrée existe.
 */
export const catalogueOverride = (): string | null => (app ? join(app.getPath('userData'), 'catalogue.json') : null)

let cached: { entries: CatalogueEntry[]; source: string } | null = null

/** Vrai si le contenu ressemble au catalogue : une liste d'entrées avec id, titre et fichiers. */
export function isCatalogue(value: unknown): value is CatalogueEntry[] {
  return Array.isArray(value) && value.every((e) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.titre === 'string' && Array.isArray(e.fichiers))
}

/** Catalogue des liens : catalogue.json du dossier de données s'il est lisible, sinon la copie intégrée. */
export function catalogue(): { entries: CatalogueEntry[]; source: string } {
  if (cached) return cached
  const path = catalogueOverride()
  if (path && existsSync(path)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8').trimStart())
      if (isCatalogue(parsed)) return (cached = { entries: parsed, source: path })
      console.warn('catalogue.json ignoré : ce n’est pas un catalogue de liens')
    } catch (err) {
      console.warn('catalogue.json illisible, copie intégrée utilisée', err)
    }
  }
  return (cached = { entries: embedded, source: 'copie intégrée' })
}
