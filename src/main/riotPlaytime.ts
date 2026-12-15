// Parties des jeux Riot (VALORANT, League of Legends…) lancées hors d'AppJeux, retrouvées dans les journaux du
// Riot Client et de VALORANT. Ces journaux tournent (une dizaine gardés) : AppJeux enregistre les parties qu'il y
// trouve pour que l'historique survive à leur rotation.
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Session } from '@shared/types'

/** Partie relevée dans un journal : produit Riot installé (`valorant.live`) et bornes en ms. */
export interface RiotSession extends Session {
  installId: string
}

/* ---------------- Journaux du Riot Client ---------------- */

/** « Logging started at 2026-11-25T17:28:32.854 » : heure locale du PC. */
const CLIENT_STARTED = /Logging started at (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?)/
/** Chaque ligne commence par les secondes écoulées depuis l'ouverture du journal. */
const CLIENT_SESSION = /^(\d+(?:\.\d+)?)\|[^|\r\n]*\|\s*SDK: product-session: (?:Created product session for ([a-z0-9_]+) on patchline ([a-z0-9_]+)|Session for ([a-z0-9_]+)\.([a-z0-9_]+) terminated)/gim

/** Parties d'un journal du Riot Client ; une partie sans fin (client encore ouvert ou arrêté net) n'est pas rendue. */
export function riotClientSessions(text: string): RiotSession[] {
  const started = text.match(CLIENT_STARTED)
  const base = started ? new Date(started[1]).getTime() : NaN
  if (!Number.isFinite(base)) return []
  const opened = new Map<string, number>()
  const out: RiotSession[] = []
  for (const m of text.matchAll(CLIENT_SESSION)) {
    const at = base + Math.round(parseFloat(m[1]) * 1000)
    if (m[2]) {
      if (m[2].toLowerCase() !== 'riot_client') opened.set(`${m[2]}.${m[3]}`.toLowerCase(), at)
      continue
    }
    const installId = `${m[4]}.${m[5]}`.toLowerCase()
    const start = opened.get(installId)
    opened.delete(installId)
    if (start != null && at > start) out.push({ installId, start, end: at })
  }
  return out
}

/* ---------------- Journaux de VALORANT (ShooterGame*.log) ---------------- */

/** « [2026.11.30-19.28.01:404] » : heure UTC de chaque ligne. */
const SHOOTER_STAMP = /^\[(\d{4})\.(\d\d)\.(\d\d)-(\d\d)\.(\d\d)\.(\d\d):(\d{3})\]/gm

const stampTime = (m: RegExpMatchArray) => Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7])

/**
 * Bornes d'un journal de VALORANT (un journal par lancement du jeu), d'après son début et sa fin. `closed` : le jeu
 * a refermé le journal en quittant.
 */
export function shooterGameSession(head: string, tail: string): (Session & { closed: boolean }) | null {
  const first = head.matchAll(SHOOTER_STAMP).next().value
  let last: RegExpMatchArray | undefined
  for (const m of tail.matchAll(SHOOTER_STAMP)) last = m
  if (!first || !last) return null
  const start = stampTime(first)
  const end = stampTime(last)
  return end > start ? { start, end, closed: /\]Log file closed,/.test(tail) } : null
}

/* ---------------- Fusion ---------------- */

const overlaps = (a: Session, b: Session) => a.start < b.end && b.start < a.end

/**
 * Parties des deux sources, sans double : les journaux de VALORANT (heures exactes) passent d'abord, une partie du
 * Riot Client ne s'ajoute que si elle n'en recouvre aucune. Triées par début.
 */
export function mergeRiotSessions(game: RiotSession[], client: RiotSession[]): RiotSession[] {
  const out = [...game]
  for (const s of client) if (!out.some((g) => g.installId === s.installId && overlaps(g, s))) out.push(s)
  return out.sort((a, b) => a.start - b.start)
}

/* ---------------- Lecture du disque ---------------- */

const HEAD_BYTES = 256 * 1024
const TAIL_BYTES = 64 * 1024

/** Résultats par fichier : un journal inchangé (même date et taille) n'est pas relu. */
const cache = new Map<string, { mtimeMs: number; size: number; sessions: RiotSession[] }>()

async function cached(path: string, read: (size: number) => Promise<RiotSession[]>): Promise<RiotSession[]> {
  const s = await stat(path)
  const hit = cache.get(path)
  if (hit && hit.mtimeMs === s.mtimeMs && hit.size === s.size) return hit.sessions
  const sessions = await read(s.size)
  cache.set(path, { mtimeMs: s.mtimeMs, size: s.size, sessions })
  return sessions
}

async function readEnds(path: string, size: number): Promise<[string, string]> {
  const fh = await open(path, 'r')
  try {
    const head = Buffer.alloc(Math.min(size, HEAD_BYTES))
    await fh.read(head, 0, head.length, 0)
    const tail = Buffer.alloc(Math.min(size, TAIL_BYTES))
    await fh.read(tail, 0, tail.length, size - tail.length)
    return [head.toString('utf8'), tail.toString('utf8')]
  } finally {
    await fh.close()
  }
}

async function listLogs(dir: string, match: RegExp): Promise<string[]> {
  return (await readdir(dir).catch(() => [] as string[])).filter((n) => match.test(n)).map((n) => join(dir, n))
}

/**
 * Parties de VALORANT : un journal archivé (« -backup- ») est celui d'un jeu refermé, même s'il a planté avant de
 * fermer son journal ; le journal courant ne compte qu'une fois refermé (sinon la partie est peut-être en cours).
 */
async function valorantSessions(localAppData: string): Promise<RiotSession[]> {
  const out: RiotSession[] = []
  for (const path of await listLogs(join(localAppData, 'VALORANT', 'Saved', 'Logs'), /^ShooterGame(-backup-[\d.-]+)?\.log$/i)) {
    const archived = /-backup-/i.test(path)
    const found = await cached(path, async (size) => {
      const s = shooterGameSession(...(await readEnds(path, size)))
      return s && (s.closed || archived) ? [{ installId: 'valorant.live', start: s.start, end: s.end }] : []
    }).catch(() => [])
    out.push(...found)
  }
  return out
}

async function clientSessions(localAppData: string): Promise<RiotSession[]> {
  const out: RiotSession[] = []
  for (const path of await listLogs(join(localAppData, 'Riot Games', 'Riot Client', 'Logs', 'Riot Client Logs'), /Riot Client\.log$/i)) {
    out.push(...(await cached(path, async () => riotClientSessions(await readFile(path, 'utf8'))).catch(() => [])))
  }
  return out
}

/** Parties terminées des jeux Riot retrouvées dans les journaux du PC, par produit installé (`valorant.live`). */
export async function readRiotSessions(localAppData = process.env['LOCALAPPDATA'] ?? ''): Promise<Map<string, Session[]>> {
  const byGame = new Map<string, Session[]>()
  if (!localAppData) return byGame
  const [game, client] = await Promise.all([valorantSessions(localAppData), clientSessions(localAppData)])
  for (const { installId, start, end } of mergeRiotSessions(game, client)) {
    const list = byGame.get(installId) ?? []
    list.push({ start, end })
    byGame.set(installId, list)
  }
  return byGame
}
