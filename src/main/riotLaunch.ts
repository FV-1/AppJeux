// Lancement des jeux Riot (VALORANT, League of Legends…). Constaté le 2026-12-15 :
// - VALORANT.exe lancé directement est refusé par Windows (EPERM) : seul le Riot Client peut le démarrer ;
// - `RiotClientServices.exe --launch-product=…` n'ouvre plus que la page du jeu (drapeau Riot `autoLaunch.disabled`).
// AppJeux ouvre donc le Riot Client si besoin, puis lui demande de lancer le jeu par son API locale
// (port et mot de passe du lockfile), comme le fait son bouton « Jouer ».
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { request } from 'node:https'
import { join } from 'node:path'
import type { Game } from '@shared/types'

export interface RiotTarget {
  product: string
  patchline: string
}

/** Produit Riot à lancer pour ce jeu (`valorant.live`), qu'il ait été importé ou ajouté à la main ; null hors Riot. */
export function riotLaunchTarget(game: Pick<Game, 'platform' | 'platformId'>): RiotTarget | null {
  if (game.platform !== 'riot' || !game.platformId) return null
  const m = game.platformId.match(/^([a-z0-9_]+)\.([a-z0-9_]+)$/i)
  return m ? { product: m[1].toLowerCase(), patchline: m[2].toLowerCase() } : null
}

/** Port et mot de passe de l'API locale, lus dans le lockfile (`nom:pid:port:motdepasse:protocole`). */
export function parseLockfile(text: string): { port: number; password: string } | null {
  const parts = text.trim().split(':')
  if (parts.length < 5) return null
  const port = Number(parts[2])
  if (!Number.isInteger(port) || port <= 0 || !parts[3]) return null
  return { port, password: parts[3] }
}

export interface RiotLaunchDeps {
  clientPath: () => Promise<string | null>
  readLockfile: () => Promise<string | null>
  spawnClient: (exe: string, args: string[]) => Promise<void>
  /** Statut HTTP de la requête ; lève une erreur si l'API ne répond pas. */
  post: (port: number, password: string, path: string) => Promise<number>
  sleep: (ms: number) => Promise<void>
  now: () => number
}

const POLL_MS = 1500

/**
 * Fait lancer le jeu par le Riot Client. Réessaie tant que le client démarre, attend la connexion du joueur ou
 * met le jeu à jour ; 'timeout' si le client n'a pas accepté dans le délai.
 */
export async function launchRiotGame(target: RiotTarget, deps: RiotLaunchDeps, timeoutMs = 180_000): Promise<'launched' | 'timeout'> {
  const path = `/product-launcher/v1/products/${target.product}/patchlines/${target.patchline}`
  const deadline = deps.now() + timeoutMs
  let spawned = false
  const openClient = async () => {
    const client = await deps.clientPath()
    if (!client) throw new Error('Riot Client introuvable : réinstalle-le ou lance le jeu depuis le Riot Client')
    // Ouvert sur la page du jeu : c'est là que le joueur se connecte si besoin.
    await deps.spawnClient(client, [`--launch-product=${target.product}`, `--launch-patchline=${target.patchline}`])
    spawned = true
  }
  for (;;) {
    const lock = parseLockfile((await deps.readLockfile()) ?? '')
    if (lock) {
      try {
        const status = await deps.post(lock.port, lock.password, path)
        // 423 : « already launched », le jeu démarre déjà (demande précédente restée sans réponse) ou tourne.
        if ((status >= 200 && status < 300) || status === 423) return 'launched'
      } catch {
        // API muette : lockfile resté après un arrêt brutal du client, ou client en train de démarrer.
        if (!spawned) await openClient()
      }
    } else if (!spawned) await openClient()
    if (deps.now() >= deadline) return 'timeout'
    await deps.sleep(POLL_MS)
  }
}

/** Riot Client installé, d'après RiotClientInstalls.json ; null s'il est absent. */
export async function riotClientPath(programData = process.env['ProgramData'] ?? 'C:\\ProgramData'): Promise<string | null> {
  const raw = await readFile(join(programData, 'Riot Games', 'RiotClientInstalls.json'), 'utf8').catch(() => '{}')
  let installs: { rc_default?: string; rc_live?: string } = {}
  try {
    installs = JSON.parse(raw)
  } catch {
    return null
  }
  const client = (installs.rc_live || installs.rc_default)?.replace(/\//g, '\\')
  return client && existsSync(client) ? client : null
}

/** Dépendances réelles : lockfile du Riot Client, API locale en HTTPS (certificat du client, sur 127.0.0.1 seulement). */
export function systemRiotDeps(localAppData = process.env['LOCALAPPDATA'] ?? ''): RiotLaunchDeps {
  const lockfile = join(localAppData, 'Riot Games', 'Riot Client', 'Config', 'lockfile')
  return {
    clientPath: () => riotClientPath(),
    readLockfile: () => readFile(lockfile, 'utf8').catch(() => null),
    spawnClient: (exe, args) =>
      new Promise<void>((resolve, reject) => {
        const child = spawn(exe, args, { detached: true, stdio: 'ignore' })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          resolve()
        })
      }),
    post: (port, password, path) =>
      new Promise<number>((resolve, reject) => {
        const req = request(
          {
            host: '127.0.0.1',
            port,
            path,
            method: 'POST',
            rejectUnauthorized: false,
            // Le client répond quand le lancement est engagé : il arrête d'abord ses mises à jour (plusieurs secondes).
            timeout: 30_000,
            headers: { Authorization: 'Basic ' + Buffer.from(`riot:${password}`).toString('base64'), 'Content-Length': 0 }
          },
          (res) => {
            res.resume()
            resolve(res.statusCode ?? 0)
          }
        )
        req.on('timeout', () => req.destroy(new Error('API du Riot Client muette')))
        req.on('error', reject)
        req.end()
      }),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now()
  }
}
