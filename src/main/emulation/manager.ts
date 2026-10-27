// Gestionnaire d'émulation : registre des émulateurs, détection, dossiers et import des jeux, préparation et
// démarrage du lancement, sonde de la Session. Le suivi du Temps de jeu reste celui des jeux PC (SessionTracker).
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { EMULATOR_NAMES, type EmuFileInfo, type EmulatorId, type EmulatorStatus, type EmuScanReport, type EmuSystem, type Game, type Settings } from '@shared/types'
import { SYSTEM_EXTENSIONS } from '@shared/emulation'
import type { Library } from '../library'
import { listProcesses, type ProcessInfo } from '../windows'
import { ADAPTERS, adapterFor, defaultAdapter, detectInstallation, validateExecutable, type EmulatorAdapter, type LaunchCommand } from './adapters'
import { inspectRom, RomError, type RomInfo } from './romInfo'
import { findGameFiles } from './scanner'

/** Erreur montrée telle quelle à l'utilisateur ; `code` permet de proposer la bonne suite (paramètres, localiser…). */
export class EmuError extends Error {
  constructor(
    message: string,
    readonly code: 'no-emulator' | 'missing-file' | 'launch-failed' | 'not-a-game' | 'busy'
  ) {
    super(message)
  }
}

export const noEmulatorMessage = (name: string) => `${name} n'a pas été trouvé sur cet ordinateur. Sélectionnez son emplacement dans les paramètres d'émulation.`
export const missingFileMessage = 'Le fichier du jeu est introuvable. Voulez-vous rechercher son nouvel emplacement ?'
export const launchFailedMessage = (name: string) => `Impossible de démarrer le jeu avec ${name}. Consultez les détails de l'erreur.`

const samePath = (a: string, b: string) => a.toLowerCase().replace(/[\\/]+$/, '') === b.toLowerCase().replace(/[\\/]+$/, '')

/**
 * États d'une Session de jeu émulé. `failed` : rien n'a été joué (émulateur introuvable, refusé, fermé avant
 * le jeu) ; aucune Session n'est alors comptée.
 */
export type EmuSessionState = 'idle' | 'starting' | 'running' | 'stopping' | 'completed' | 'failed'
const NEXT: Record<EmuSessionState, EmuSessionState[]> = {
  idle: ['starting', 'failed'],
  starting: ['running', 'stopping', 'failed'],
  running: ['stopping', 'completed'],
  stopping: ['completed', 'failed'],
  completed: [],
  failed: []
}

/** Session d'un jeu émulé : état explicite, transitions vérifiées. */
export class EmuSession {
  state: EmuSessionState = 'idle'
  /** Lancement confirmé (le jeu est affiché par l'émulateur) : début du Temps de jeu. */
  confirmedAt?: number
  child: ChildProcess | null = null
  exited = false
  /** Code de sortie de l'émulateur, s'il s'est fermé. */
  exitCode: number | null = null

  constructor(
    readonly gameId: string,
    readonly adapter: EmulatorAdapter
  ) {}

  get pid(): number | undefined {
    return this.child?.pid
  }

  to(next: EmuSessionState): boolean {
    if (!NEXT[this.state].includes(next)) return false
    this.state = next
    return true
  }
}

export interface EmulationDeps {
  library: Library
  log: (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) => void
  /** Démarre un programme (remplacé dans les tests). */
  spawn?: typeof spawn
  processes?: () => Promise<ProcessInfo[]>
}

export class EmulationManager {
  scanning = false
  private readonly spawnFn: typeof spawn
  private readonly processes: () => Promise<ProcessInfo[]>

  constructor(private deps: EmulationDeps) {
    this.spawnFn = deps.spawn ?? spawn
    this.processes = deps.processes ?? listProcesses
  }

  private get settings(): Settings['emulation'] {
    return this.deps.library.settings.emulation
  }

  /* ---------- Émulateurs ---------- */

  async status(id: EmulatorId): Promise<EmulatorStatus> {
    const a = adapterFor(id)
    const path = this.settings.emulators[id] ?? null
    const base = { id, name: a.name, systems: a.systems, path }
    if (!path) return { ...base, state: 'not-configured', message: noEmulatorMessage(a.name) }
    if (!existsSync(path)) return { ...base, state: 'missing', message: `${a.name} n'est plus à cet emplacement (déplacé ou supprimé).` }
    const err = await validateExecutable(a, path)
    return err ? { ...base, state: 'invalid', message: err } : { ...base, state: 'ok' }
  }

  statuses(): Promise<EmulatorStatus[]> {
    return Promise.all((Object.keys(ADAPTERS) as EmulatorId[]).map((id) => this.status(id)))
  }

  /** Cherche l'émulateur dans les emplacements courants et enregistre le chemin trouvé. */
  async detect(id: EmulatorId): Promise<EmulatorStatus> {
    const a = adapterFor(id)
    const found = await detectInstallation(a)
    if (found) {
      this.setPathUnchecked(id, found)
      this.deps.log('info', `${a.name} détecté`, { chemin: found })
    }
    return this.status(id)
  }

  /** Émulateurs pas encore configurés (ou déplacés) : détection automatique au démarrage, sans rien demander. */
  async detectMissing(): Promise<void> {
    for (const s of await this.statuses()) if (s.state !== 'ok') await this.detect(s.id)
  }

  /** Chemin choisi à la main : vérifié avant d'être enregistré. */
  async setPath(id: EmulatorId, path: string): Promise<EmulatorStatus> {
    const err = await validateExecutable(adapterFor(id), path)
    if (err) throw new EmuError(err, 'no-emulator')
    this.setPathUnchecked(id, path)
    return this.status(id)
  }

  private setPathUnchecked(id: EmulatorId, path: string): void {
    this.deps.library.setEmulation({ emulators: { ...this.settings.emulators, [id]: path } })
  }

  /** Chemin valide de l'émulateur ; détecté de nouveau s'il a été déplacé ; EmuError sinon. */
  async executable(id: EmulatorId): Promise<string> {
    let s = await this.status(id)
    if (s.state !== 'ok') s = await this.detect(id)
    if (s.state !== 'ok' || !s.path) throw new EmuError(noEmulatorMessage(EMULATOR_NAMES[id]), 'no-emulator')
    return s.path
  }

  /* ---------- Dossiers et import ---------- */

  addFolder(path: string, system: EmuSystem): void {
    if (this.settings.folders.some((f) => samePath(f.path, path))) return
    this.deps.library.setEmulation({ folders: [...this.settings.folders, { path, system }] })
  }

  removeFolder(path: string): void {
    this.deps.library.setEmulation({ folders: this.settings.folders.filter((f) => !samePath(f.path, path)) })
  }

  private ignored(file: string): boolean {
    return this.deps.library.settings.ignored.some((p) => samePath(p, file))
  }

  /**
   * Scan des dossiers de jeux émulés : ajoute les nouveaux jeux, retrouve les jeux déplacés, garde tout ce qui
   * est déjà connu (Fiche, sessions, collections). Les mises à jour et contenus additionnels ne sont pas des jeux.
   */
  async scan(): Promise<EmuScanReport> {
    if (this.scanning) throw new EmuError('Un Scan est déjà en cours', 'busy')
    this.scanning = true
    this.deps.library.changed(false)
    const report: EmuScanReport = { at: Date.now(), files: 0, added: 0, known: 0, relinked: 0, extras: [], problems: [] }
    const added: string[] = []
    try {
      this.deps.library.refreshMissing()
      const folders = this.settings.folders.map((f) => ({ ...f }))
      for (const folder of folders) {
        const found = await findGameFiles(folder.path, SYSTEM_EXTENSIONS[folder.system], this.settings.recursive)
        report.problems.push(...found.problems)
        for (const file of found.files) {
          report.files++
          if (this.ignored(file)) continue
          let info: RomInfo
          try {
            info = await inspectRom(file)
          } catch (err) {
            report.problems.push({ path: file, message: err instanceof RomError ? err.message : 'Fichier illisible' })
            continue
          }
          if (info.content === 'update' || info.content === 'dlc') {
            report.extras.push({ file, content: info.content })
            continue
          }
          const outcome = this.merge(file, folder.system, info)
          if (outcome.kind === 'added') {
            report.added++
            added.push(outcome.id)
          } else if (outcome.kind === 'known') report.known++
          else if (outcome.kind === 'relinked') report.relinked++
          else report.problems.push({ path: file, message: outcome.message })
        }
        folder.lastScanAt = Date.now()
      }
      this.deps.library.setEmulation({ folders: this.settings.folders.map((f) => folders.find((x) => samePath(x.path, f.path)) ?? f), lastScan: report })
      this.deps.log('info', 'Scan des jeux émulés', { fichiers: report.files, ajoutes: report.added, retrouves: report.relinked, autres: report.extras.length, problemes: report.problems.length })
    } finally {
      this.scanning = false
      this.deps.library.changed(false)
    }
    // Fiches cherchées ensuite, une par une (le jeu est déjà jouable).
    void (async () => {
      for (const id of added) await this.deps.library.findEmulatedFiche(id).catch(() => undefined)
    })()
    return report
  }

  /** Place un Fichier de jeu dans la Bibliothèque : déjà connu, retrouvé (déplacé), doublon, ou nouveau. */
  private merge(file: string, system: EmuSystem, info: RomInfo): { kind: 'added'; id: string } | { kind: 'known'; id: string } | { kind: 'relinked'; id: string } | { kind: 'duplicate'; message: string } {
    const lib = this.deps.library
    const existing = lib.findEmulated(file, { system, titleId: info.titleId, fileSize: info.sizeBytes })
    if (existing?.emulation) {
      if (samePath(existing.emulation.file, file)) {
        // Fichier déjà connu : complète ce qui manquait sans rien écraser.
        if ((!existing.emulation.titleId && info.titleId) || (!existing.emulation.version && info.version))
          lib.relinkEmulated(existing.id, file, { titleId: info.titleId, version: existing.emulation.version ?? info.version, fileSize: info.sizeBytes })
        return { kind: 'known', id: existing.id }
      }
      if (existing.missing || !existsSync(existing.emulation.file)) {
        lib.relinkEmulated(existing.id, file, { format: info.format, titleId: info.titleId, version: info.version, fileSize: info.sizeBytes })
        return { kind: 'relinked', id: existing.id }
      }
      const name = existing.customName || existing.fiche?.title || basename(existing.emulation.file)
      return { kind: 'duplicate', message: `Doublon de « ${name} » (${basename(existing.emulation.file)}) : non ajouté` }
    }
    const game = lib.addEmulated({ system, emulatorId: defaultAdapter(system).id, file, format: info.format, titleId: info.titleId, version: info.version, fileSize: info.sizeBytes }, info.name, false)
    return { kind: 'added', id: game.id }
  }

  /** Lit un fichier choisi pour l'ajout manuel (rien n'est ajouté). */
  async inspect(file: string, system: EmuSystem): Promise<EmuFileInfo> {
    let info: RomInfo
    try {
      info = await inspectRom(file)
    } catch (err) {
      throw new EmuError(err instanceof RomError ? err.message : 'Fichier illisible', 'not-a-game')
    }
    const duplicate = this.deps.library.findEmulated(file, { system, titleId: info.titleId, fileSize: info.sizeBytes })
    return {
      file,
      system,
      emulatorId: defaultAdapter(system).id,
      format: info.format,
      name: info.name,
      titleId: info.titleId,
      version: info.version,
      content: info.content,
      sizeBytes: info.sizeBytes,
      duplicateOf: duplicate?.id
    }
  }

  /** Ajout manuel : le fichier est relu (rien n'est repris tel quel de l'interface). Renvoie l'identifiant du jeu. */
  async addManual(file: string, system: EmuSystem, name: string): Promise<string> {
    const info = await this.inspect(file, system)
    if (info.content === 'update') throw new EmuError('Ce fichier est une mise à jour : installe-la dans Eden (Fichier › Installer des fichiers), elle s’appliquera au jeu.', 'not-a-game')
    if (info.content === 'dlc') throw new EmuError('Ce fichier est un contenu additionnel : installe-le dans Eden (Fichier › Installer des fichiers).', 'not-a-game')
    const lib = this.deps.library
    if (this.ignored(file)) lib.unignore(file)
    const rom: RomInfo = { format: info.format, content: info.content, titleId: info.titleId, version: info.version, name: info.name, sizeBytes: info.sizeBytes }
    const outcome = this.merge(file, system, rom)
    if (outcome.kind === 'duplicate') {
      const existing = lib.findEmulated(file, { system, titleId: rom.titleId, fileSize: rom.sizeBytes })
      if (existing) return existing.id
      throw new EmuError(outcome.message, 'not-a-game')
    }
    if (outcome.kind === 'added') {
      const clean = name.trim().slice(0, 200)
      if (clean && clean !== rom.name) lib.updateGame(outcome.id, { customName: clean })
      void lib.findEmulatedFiche(outcome.id).catch(() => undefined)
    }
    return outcome.id
  }

  /** Nouvel emplacement choisi pour le Fichier d'un jeu introuvable. */
  async relocate(gameId: string, file: string): Promise<void> {
    const g = this.deps.library.game(gameId)
    if (!g.emulation) throw new Error('Ce jeu n’est pas un jeu émulé')
    const info = await this.inspect(file, g.emulation.system)
    if (info.duplicateOf && info.duplicateOf !== gameId) throw new EmuError('Ce fichier est déjà celui d’un autre jeu de la bibliothèque', 'not-a-game')
    this.deps.library.relinkEmulated(gameId, file, { format: info.format, titleId: info.titleId, version: info.version, fileSize: info.sizeBytes })
  }

  /* ---------- Lancement ---------- */

  /**
   * Prépare la ligne de commande d'un jeu émulé : émulateur trouvé et valide, Fichier de jeu présent. Rien de ce
   * qui est exécuté ne vient de l'interface : l'exécutable vient des réglages vérifiés, le jeu de la Bibliothèque.
   */
  async prepare(game: Game): Promise<{ adapter: EmulatorAdapter; command: LaunchCommand }> {
    const emu = game.emulation
    if (!emu) throw new Error('Ce jeu n’est pas un jeu émulé')
    const adapter = adapterFor(emu.emulatorId)
    const executable = await this.executable(emu.emulatorId)
    if (!existsSync(emu.file)) throw new EmuError(missingFileMessage, 'missing-file')
    return { adapter, command: adapter.buildLaunchCommand(executable, emu.file, { fullscreen: this.settings.fullscreen }) }
  }

  /** Test de lancement : ouvre l'émulateur seul, sans jeu (l'utilisateur le referme lui-même). */
  async testLaunch(id: EmulatorId): Promise<void> {
    const adapter = adapterFor(id)
    const executable = await this.executable(id)
    await this.start(new EmuSession('', adapter), { executable, args: [], cwd: dirname(executable) })
    this.deps.log('info', `Test de lancement de ${adapter.name}`, { chemin: executable })
  }

  /** Instances de l'émulateur déjà ouvertes (par l'utilisateur ou une partie précédente). */
  async runningInstances(executable: string): Promise<number[]> {
    const name = basename(executable).toLowerCase()
    return (await this.processes().catch(() => [] as ProcessInfo[]))
      .filter((p) => (p.ExecutablePath ? samePath(p.ExecutablePath, executable) : p.Name.toLowerCase() === name))
      .map((p) => p.ProcessId)
  }

  /** Démarre l'émulateur sans shell, arguments en tableau ; la Session passe à `starting`, ou `failed`. */
  start(session: EmuSession, command: LaunchCommand): Promise<void> {
    return new Promise((resolve, reject) => {
      let child: ChildProcess
      try {
        child = this.spawnFn(command.executable, command.args, { cwd: command.cwd, detached: true, stdio: 'ignore', windowsHide: false, shell: false })
      } catch (err) {
        session.to('failed')
        this.deps.log('error', 'Lancement de l’émulateur impossible', { erreur: String(err) })
        return reject(new EmuError(launchFailedMessage(session.adapter.name), 'launch-failed'))
      }
      session.child = child
      child.once('exit', (code) => {
        session.exited = true
        session.exitCode = code
        this.deps.log(code ? 'warn' : 'info', `${session.adapter.name} fermé`, { code, etat: session.state })
      })
      child.once('error', (err) => {
        session.exited = true
        if (session.state === 'idle') {
          session.to('failed')
          this.deps.log('error', 'Lancement de l’émulateur impossible', { erreur: err.message, code: (err as NodeJS.ErrnoException).code })
          reject(new EmuError(launchFailedMessage(session.adapter.name), 'launch-failed'))
        }
      })
      child.once('spawn', () => {
        session.to('starting')
        // AppJeux peut se fermer sans fermer l'émulateur ; la Session suit tout de même la sortie du processus.
        child.unref()
        resolve()
      })
    })
  }

  /**
   * Sonde de la Session pour SessionTracker : vrai tant que la fenêtre de l'émulateur lancé par AppJeux affiche
   * un jeu. Faux si l'émulateur est fermé ou revenu à sa liste de jeux (le jeu a été arrêté).
   */
  probe(session: EmuSession, title: (pid: number) => Promise<{ title: string } | 'gone' | null>, onVersion?: (v: string) => void): () => Promise<boolean> {
    return async () => {
      const pid = session.pid
      if (session.exited || !pid) return false
      const t = await title(pid)
      if (t === 'gone') return false
      if (!t) throw new Error('Titre de la fenêtre illisible')
      const game = session.adapter.gameFromWindowTitle(t.title)
      if (game?.version) onVersion?.(game.version)
      return !!game
    }
  }
}
