import type { Settings } from './types'

/** Clés API : enregistrées chiffrées à part (cles-api.bin), jamais dans bibliotheque.json, ses copies ou un export. */
export const API_KEY_FIELDS = ['igdbClientId', 'igdbClientSecret', 'steamGridDbKey', 'steamApiKey'] as const
export type ApiKeyField = (typeof API_KEY_FIELDS)[number]
export type ApiKeys = Pick<Settings, ApiKeyField>

/** Clés jamais renvoyées à l'interface : elle reçoit SECRET_MASK à la place d'une clé enregistrée. */
export const SECRET_FIELDS = ['igdbClientSecret', 'steamGridDbKey', 'steamApiKey'] as const
export const SECRET_MASK = '••••••••'

export const apiKeysOf = (s: Settings): ApiKeys => Object.fromEntries(API_KEY_FIELDS.map((k) => [k, s[k]])) as ApiKeys

export const hasApiKeys = (s: Partial<Settings>): boolean => API_KEY_FIELDS.some((k) => !!s[k])

/** Réglages sans les clés API (fichier de bibliothèque, copies, export). */
export const withoutApiKeys = (s: Settings): Settings => ({ ...s, ...Object.fromEntries(API_KEY_FIELDS.map((k) => [k, ''])) })

/** Réglages envoyés à l'interface : une clé enregistrée devient SECRET_MASK (présence connue, valeur cachée). */
export const maskSecrets = (s: Settings): Settings => ({ ...s, ...Object.fromEntries(SECRET_FIELDS.map((k) => [k, s[k] ? SECRET_MASK : ''])) })

/** Changement venant de l'interface : un masque renvoyé tel quel laisse la clé enregistrée inchangée. */
export function unmaskPatch(patch: Partial<Settings>): Partial<Settings> {
  const out = { ...patch }
  for (const k of SECRET_FIELDS) if (out[k] === SECRET_MASK) delete out[k]
  return out
}
