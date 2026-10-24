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
