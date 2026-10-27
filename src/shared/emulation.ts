// Système d'un jeu (PC ou console émulée), partagé par le processus principal et l'interface.
import { SYSTEM_NAMES, type EmuSystem, type Game } from './types'

/** Systèmes affichés dans les filtres, PC en premier. */
export const SYSTEM_LABELS = ['PC', ...Object.values(SYSTEM_NAMES)]

/** Nom du système d'un jeu : « PC » ou celui de sa console émulée. */
export const systemLabel = (g: Pick<Game, 'emulation'>): string => (g.emulation ? SYSTEM_NAMES[g.emulation.system] : 'PC')

export const isEmulated = (g: Pick<Game, 'emulation'>): g is Pick<Game, 'emulation'> & { emulation: NonNullable<Game['emulation']> } => !!g.emulation

/** Extensions de Fichiers de jeu reconnues pour chaque système. */
export const SYSTEM_EXTENSIONS: Record<EmuSystem, string[]> = { switch: ['nsp', 'xci'] }

/** Identifiant de titre Switch : 16 chiffres hexadécimaux commençant par 01. */
export const TITLE_ID = /^01[0-9a-f]{14}$/i

/**
 * Titre de base d'un identifiant de titre Switch : les mises à jour finissent par 800, les contenus additionnels
 * portent le numéro du jeu + 1 sur le quatrième chiffre en partant de la fin (ex. 0100EA80032EB001 → 0100EA80032EA000).
 */
export function baseTitleId(id: string): string {
  const n = BigInt('0x' + id)
  const low = n & 0xfffn
  if (low === 0n || low === 0x800n) return (n & ~0xfffn).toString(16).padStart(16, '0').toUpperCase()
  return ((n & ~0xfffn) - 0x1000n).toString(16).padStart(16, '0').toUpperCase()
}

/** Contenu désigné par un identifiant de titre Switch. */
export function contentOfTitleId(id: string): 'base' | 'update' | 'dlc' {
  const low = BigInt('0x' + id) & 0xfffn
  return low === 0n ? 'base' : low === 0x800n ? 'update' : 'dlc'
}
