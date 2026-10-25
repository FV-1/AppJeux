import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API_KEY_FIELDS, hasApiKeys, type ApiKeys } from '@shared/secrets'

const file = () => join(app.getPath('userData'), 'cles-api.bin')

/** Dernier contenu écrit (ou lu) : le fichier n'est réécrit que si une clé change. */
let stored: string | null = null

/** Clés enregistrées dans le stockage sécurisé Windows ; null si absentes ou illisibles. */
export function readApiKeys(): Partial<ApiKeys> | null {
  if (!existsSync(file()) || !safeStorage.isEncryptionAvailable()) return null
  try {
    const raw = JSON.parse(safeStorage.decryptString(readFileSync(file()))) as Record<string, unknown>
    const keys = Object.fromEntries(API_KEY_FIELDS.filter((k) => typeof raw[k] === 'string').map((k) => [k, raw[k]])) as Partial<ApiKeys>
    stored = JSON.stringify(keys)
    return keys
  } catch (err) {
    console.warn('Clés API illisibles (cles-api.bin)', err)
    return null
  }
}

/**
 * Enregistre les clés chiffrées. Renvoie false si le stockage sécurisé est indisponible :
 * les clés restent alors dans bibliotheque.json, comme avant.
 */
export function storeApiKeys(keys: ApiKeys): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false
  const json = JSON.stringify(keys)
  if (json === stored) return true
  try {
    if (!hasApiKeys(keys)) rmSync(file(), { force: true })
    else {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(file() + '.tmp', safeStorage.encryptString(json))
      renameSync(file() + '.tmp', file())
    }
    stored = json
    return true
  } catch (err) {
    console.warn('Clés API non enregistrées dans le stockage sécurisé', err)
    return false
  }
}
