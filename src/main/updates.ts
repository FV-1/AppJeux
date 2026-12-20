// Format du dossier de publication ; scripts/release.mjs écrit les mêmes fichiers.
import { join } from 'node:path'

/** Fiche décrivant la dernière version publiée, déposée à côté de l'installateur. */
export interface ReleaseInfo {
  version: string
  file: string
  notes: string
  date: string
}

export const RELEASE_INFO_FILE = 'derniere-version.json'

/** Dossier de publication par défaut : %LOCALAPPDATA%\AppJeux-mises-a-jour */
export const defaultUpdatesFolder = () => join(process.env['LOCALAPPDATA'] ?? '', 'AppJeux-mises-a-jour')

/** Compare deux versions « x.y.z » : positif si a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0)
  return 0
}

/** Dépôt dont les releases (publiées par .github/workflows/release.yml) sont des mises à jour. */
export const GITHUB_REPO = 'FV-1/AppJeux'

/** Release GitHub réduite à ce qu'il faut pour l'annoncer, puis télécharger et vérifier son installateur. */
export interface GithubRelease extends ReleaseInfo {
  /** Adresse API de l'installateur (fonctionne aussi pour un dépôt privé, avec le token). */
  assetUrl: string
  size: number
  /** « sha256:… » fourni par GitHub, s'il existe. */
  digest?: string
}

interface GithubReleaseJson {
  tag_name?: string
  body?: string | null
  published_at?: string
  draft?: boolean
  prerelease?: boolean
  assets?: { name?: string; url?: string; size?: number; digest?: string | null; state?: string }[]
}

/** Notes d'une release : le résumé de la version (premier paragraphe de sa section du CHANGELOG), sans le pied « Installer : ». */
export function releaseNotes(body: string | null | undefined): string {
  const text = (body ?? '').replace(/\r\n/g, '\n').split(/\n-{3,}\n/)[0].trim()
  return text.split(/\n\s*\n/)[0].trim()
}

/** Release « latest » de l'API GitHub → mise à jour, ou null sans installateur Windows prêt. */
export function parseGithubRelease(json: GithubReleaseJson): GithubRelease | null {
  if (!json || json.draft || json.prerelease) return null
  const version = (json.tag_name ?? '').replace(/^v/i, '')
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null
  const asset = (json.assets ?? []).find((a) => /^AppJeux[-. ]Setup[-. ][\d.]+\.exe$/i.test(a.name ?? '') && (a.state ?? 'uploaded') === 'uploaded')
  if (!asset?.name || !asset.url || !asset.size) return null
  return {
    version,
    file: asset.name,
    notes: releaseNotes(json.body),
    date: json.published_at ?? '',
    assetUrl: asset.url,
    size: asset.size,
    digest: asset.digest || undefined
  }
}
