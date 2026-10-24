import { app, safeStorage } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const file = () => join(app.getPath('userData'), 'virustotal-key.bin')
export function virusTotalKey(): string {
  if (!existsSync(file())) return ''
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Le stockage sécurisé Windows est indisponible.')
  try { return safeStorage.decryptString(readFileSync(file())) }
  catch { throw new Error('La clé VirusTotal ne peut pas être déchiffrée. Enregistre-la à nouveau dans les paramètres.') }
}
export function virusTotalConfigured(): boolean { return existsSync(file()) }
export function setVirusTotalKey(value: string): void {
  const key = value.trim()
  if (!key) { rmSync(file(), { force: true }); return }
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('La clé VirusTotal doit comporter 64 caractères hexadécimaux.')
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Le stockage sécurisé Windows est indisponible. La clé n’a pas été enregistrée.')
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(file() + '.tmp', safeStorage.encryptString(key))
  renameSync(file() + '.tmp', file())
}
