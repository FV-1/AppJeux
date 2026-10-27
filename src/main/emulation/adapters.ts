// Adaptateurs d'émulateurs : ce qui est propre à chacun (où le trouver, comment le reconnaître, sa ligne de
// commande, comment lire l'état de sa fenêtre). Le lancement, le suivi de la Session et les erreurs sont
// communs (voir emulation/manager.ts) : ajouter Dolphin, PCSX2 ou Cemu revient à écrire un adaptateur.
import { existsSync } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { EmulatorId, EmuSystem } from '@shared/types'

export interface LaunchCommand {
  executable: string
  args: string[]
  cwd: string
}

export interface LaunchOptions {
  fullscreen: boolean
}

export interface EmulatorAdapter {
  id: EmulatorId
  name: string
  systems: EmuSystem[]
  /** Emplacements courants de l'exécutable, vérifiés un par un (aucune recherche récursive). */
  candidatePaths(env: NodeJS.ProcessEnv): string[]
  /** Nom de fichier attendu de l'exécutable. */
  exeName: RegExp
  /** Arguments de lancement direct d'un jeu, en tableau (jamais une ligne passée à un shell). */
  buildLaunchCommand(executable: string, gameFile: string, options: LaunchOptions): LaunchCommand
  /**
   * Lit le titre de la fenêtre principale : null si aucun jeu n'y tourne (émulateur ouvert sur sa liste de
   * jeux), sinon le nom et la version du jeu affichés. Sert à savoir quand la partie commence et finit.
   */
  gameFromWindowTitle(title: string): { name: string; version?: string } | null
}

/**
 * Eden (dérivé de yuzu). Arguments vérifiés sur la version 0.2.1 : `-f` plein écran, `-g <fichier>` jeu à lancer.
 * Titre de la fenêtre : « Eden | v0.2.1 | Clang 22.1.4 » sur la liste des jeux, et
 * « Eden | v0.2.1 | Clang 22.1.4 | Captain Toad: Treasure Tracker (32-bit) | 1.0.0 | AMD » en jeu.
 * Arrêter le jeu (menu Émulation › Arrêter) laisse Eden ouvert sur sa liste de jeux.
 */
export const eden: EmulatorAdapter = {
  id: 'eden',
  name: 'Eden',
  systems: ['switch'],
  exeName: /^eden\.exe$/i,
  candidatePaths: (env) => {
    const roots = ['C:\\Emulation\\Eden', 'C:\\Emulateurs\\Eden', 'D:\\Emulation\\Eden', 'C:\\Eden']
    if (env['ProgramFiles']) roots.push(join(env['ProgramFiles'], 'Eden'))
    if (env['LOCALAPPDATA']) roots.push(join(env['LOCALAPPDATA'], 'Programs', 'Eden'), join(env['LOCALAPPDATA'], 'Eden'))
    if (env['USERPROFILE']) roots.push(join(env['USERPROFILE'], 'Emulation', 'Eden'), join(env['USERPROFILE'], 'Desktop', 'Eden'))
    return roots.map((r) => join(r, 'eden.exe'))
  },
  buildLaunchCommand: (executable, gameFile, { fullscreen }) => ({
    executable,
    args: [...(fullscreen ? ['-f'] : []), '-g', gameFile],
    cwd: dirname(executable)
  }),
  gameFromWindowTitle: (title) => {
    const parts = title.split(' | ').map((p) => p.trim())
    // Les trois premières parties (nom, version d'Eden, compilateur) sont toujours là ; le jeu vient ensuite.
    if (parts.length < 4 || !/^eden\b/i.test(parts[0])) return null
    const name = parts[3].replace(/\s*\((32|64)-bit\)$/i, '')
    const version = parts[4] && /^[\w.\-]{1,20}$/.test(parts[4]) ? parts[4] : undefined
    return name ? { name, version } : null
  }
}

/** Registre des émulateurs pris en charge. */
export const ADAPTERS: Record<EmulatorId, EmulatorAdapter> = { eden }

export function adapterFor(id: EmulatorId): EmulatorAdapter {
  const a = ADAPTERS[id]
  if (!a) throw new Error('Émulateur inconnu')
  return a
}

/** Émulateur par défaut d'un système. */
export function defaultAdapter(system: EmuSystem): EmulatorAdapter {
  const a = Object.values(ADAPTERS).find((x) => x.systems.includes(system))
  if (!a) throw new Error('Aucun émulateur pour ce système')
  return a
}

/**
 * Vérifie un exécutable d'émulateur : fichier existant, nom attendu, programme Windows (en-têtes MZ puis PE).
 * Renvoie le message d'erreur, ou null s'il est valide.
 */
export async function validateExecutable(adapter: EmulatorAdapter, path: string): Promise<string | null> {
  if (typeof path !== 'string' || !path) return 'Aucun chemin'
  const info = await stat(path).catch(() => null)
  if (!info) return `${adapter.name} est introuvable à cet emplacement`
  if (!info.isFile()) return 'Ce chemin n’est pas un fichier'
  if (!adapter.exeName.test(basename(path))) return `Ce fichier n’est pas l’exécutable de ${adapter.name} (${adapter.exeName.source.replace(/\\|\^|\$/g, '')} attendu)`
  const handle = await open(path, 'r').catch(() => null)
  if (!handle) return 'Fichier illisible'
  try {
    const head = Buffer.alloc(64)
    await handle.read(head, 0, 64, 0)
    if (head.toString('latin1', 0, 2) !== 'MZ') return 'Ce fichier n’est pas un programme Windows valide'
    const pe = head.readUInt32LE(0x3c)
    if (pe <= 0 || pe > info.size - 4) return 'Ce fichier n’est pas un programme Windows valide'
    const sig = Buffer.alloc(4)
    await handle.read(sig, 0, 4, pe)
    return sig.toString('latin1') === 'PE\0\0' ? null : 'Ce fichier n’est pas un programme Windows valide'
  } finally {
    await handle.close().catch(() => undefined)
  }
}

/** Premier emplacement courant qui contient l'émulateur, ou null. */
export async function detectInstallation(adapter: EmulatorAdapter, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  for (const path of adapter.candidatePaths(env)) {
    if (existsSync(path) && !(await validateExecutable(adapter, path))) return path
  }
  return null
}
