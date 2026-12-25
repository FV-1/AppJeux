// Parties de VALORANT (carte, agent, résultat, manches) relevées dans ses journaux ShooterGame*.log. Rien n'est demandé
// à Riot : tout est déjà écrit sur le PC. Les journaux tournent, AppJeux garde donc les parties qu'il y trouve.
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { ValorantMatch } from '@shared/types'

const STAMP = /^\[(\d{4})\.(\d\d)\.(\d\d)-(\d\d)\.(\d\d)\.(\d\d):(\d{3})\]/
/** Salon vocal d'équipe : « tm1 » est l'équipe bleue, « tm2 » la rouge (vérifié avec les poses de spike du joueur). */
const TEAM = /Joining Team Voice Room \S*tm([12])\b/
const MATCH_ID = /\/core-game\/v1\/matches\/([0-9a-f-]{36})/
const MAP = /LogMapLoadModel: Update: \[Map Name: (\w+) .*\[Map Ready: TRUE \| Changed: TRUE\].*\?game=\/Game\/GameModes\/(?:\w+\/)*?(\w+)\/\w+\.\w+/
const AGENT = /Current character: (?:Default__)?(\w+?)_PC_C/
const ROUND = /AShooterGameState::OnRoundEnded for round '(\d+)'/
const ENDED = /LogShooterGameState: Match Ended: Completion State: '(\w*)'\. Winning Team: '(\w*)'/

/** Lit un journal ligne à ligne. Une partie quittée avant la fin n'a pas de résultat : elle n'est pas rendue. */
export class MatchReader {
  readonly matches: ValorantMatch[] = []
  private team?: 'Blue' | 'Red'
  private id?: string
  private agent?: string
  private current?: { start: number; map: string; mode: string }
  private rounds = new Set<number>()

  line(l: string): void {
    let m: RegExpMatchArray | null
    if ((m = l.match(ROUND))) this.rounds.add(+m[1])
    else if ((m = l.match(TEAM))) this.team = m[1] === '1' ? 'Blue' : 'Red'
    else if ((m = l.match(MATCH_ID))) this.id = m[1]
    else if ((m = l.match(AGENT))) {
      if (m[1] !== 'None') this.agent = m[1]
    } else if ((m = l.match(MAP))) {
      const start = timeOf(l)
      if (start) this.current = { start, map: m[1], mode: m[2] }
      this.rounds.clear()
    } else if ((m = l.match(ENDED))) this.end(timeOf(l), m[1], m[2])
  }

  private end(end: number | null, completion: string, winner: string): void {
    const c = this.current
    if (c && end && end > c.start) {
      const match: ValorantMatch = { id: this.id ?? String(end), ...c, end }
      if (this.agent) match.agent = this.agent
      if (this.team && (winner === 'Blue' || winner === 'Red')) match.won = winner === this.team
      const rounds = completion === 'Completed' ? this.playedRounds() : undefined
      if (rounds) match.rounds = rounds
      this.matches.push(match)
    }
    this.current = this.team = this.id = this.agent = undefined
    this.rounds.clear()
  }

  /** Manches jouées : la dernière n'est pas annoncée. Un trou (abandon, reconnexion) : nombre inconnu. */
  private playedRounds(): number | undefined {
    const n = this.rounds.size
    for (let i = 0; i < n; i++) if (!this.rounds.has(i)) return undefined
    return n ? n + 1 : undefined
  }
}

function timeOf(l: string): number | null {
  const m = l.match(STAMP)
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) : null
}

/** Un journal inchangé n'est pas relu. */
const cache = new Map<string, { mtimeMs: number; size: number; matches: ValorantMatch[] }>()

async function readLog(path: string): Promise<ValorantMatch[]> {
  const s = await stat(path)
  const hit = cache.get(path)
  if (hit && hit.mtimeMs === s.mtimeMs && hit.size === s.size) return hit.matches
  const reader = new MatchReader()
  for await (const l of createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity })) reader.line(l)
  cache.set(path, { mtimeMs: s.mtimeMs, size: s.size, matches: reader.matches })
  return reader.matches
}

/** Parties terminées trouvées dans les journaux du PC, de la plus ancienne à la plus récente. */
export async function readValorantMatches(localAppData = process.env['LOCALAPPDATA'] ?? ''): Promise<ValorantMatch[]> {
  if (!localAppData) return []
  const dir = join(localAppData, 'VALORANT', 'Saved', 'Logs')
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => /^ShooterGame(-backup-[\d.-]+)?\.log$/i.test(n))
  const out: ValorantMatch[] = []
  for (const n of names) out.push(...(await readLog(join(dir, n)).catch(() => [])))
  return out.sort((a, b) => a.end - b.end)
}
