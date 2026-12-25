// Noms affichés des cartes, agents et modes de VALORANT, d'après les noms internes écrits dans ses journaux.
import type { ValorantMatch } from './types'

const MAPS: Record<string, string> = {
  Ascent: 'Ascent', Bonsai: 'Split', Canyon: 'Fracture', Duality: 'Bind', Foxtrot: 'Breeze', Infinity: 'Abyss', Jam: 'Lotus', Juliett: 'Sunset',
  Pitt: 'Pearl', Plummet: 'Summit', Port: 'Icebox', Rook: 'Corrode', Triad: 'Haven',
  HURM_Alley: 'District', HURM_Bowl: 'Kasbah', HURM_Helix: 'Drift', HURM_HighTide: 'Glitch', HURM_Yard: 'Piazza'
}

const AGENTS: Record<string, string> = {
  AggroBot: 'Gekko', BountyHunter: 'Fade', Breach: 'Breach', Cable: 'Deadlock', Cashew: 'Tejo', Clay: 'Raze', Deadeye: 'Chamber', Grenadier: 'KAY/O',
  Guide: 'Skye', Gumshoe: 'Cypher', Hunter: 'Sova', Iris: 'Miks', Killjoy: 'Killjoy', Mage: 'Harbor', Nox: 'Vyse', Pandemic: 'Viper', Paprika: 'Hush',
  Phoenix: 'Phoenix', Pine: 'Veto', Rift: 'Astra', Sarge: 'Brimstone', Sequoia: 'Iso', Smonk: 'Clove', Sprinter: 'Neon', Stealth: 'Yoru',
  Terra: 'Waylay', Thorne: 'Sage', Vampire: 'Reyna', Wraith: 'Omen', Wushu: 'Jett'
}

/** Compétitif et non classé partagent le même mode dans les journaux : « Standard » ne tranche pas. */
const MODES: Record<string, string> = { Bomb: 'Standard', Skirmish: 'Escarmouche', HURM: 'Combat à mort par équipe', Deathmatch: 'Combat à mort', QuickBomb: 'Spike Rush' }

// Carte, agent ou mode sorti après cette version : son nom interne vaut mieux que rien.
export const mapName = (code: string): string => MAPS[code] ?? code.replace(/^Skirmish_(\w)$/, 'Escarmouche $1')
export const agentName = (code: string): string => AGENTS[code] ?? code
export const modeName = (code: string): string => MODES[code] ?? code

/** Score « 13 – 7 » (le tien d'abord), seulement si les manches le donnent sans deviner. */
export function matchScore(m: ValorantMatch): string | null {
  if (m.mode !== 'Bomb' || !m.rounds || m.won === undefined || m.rounds < 13) return null
  // Prolongations (12 – 12) : gagnées de deux manches ; un total impair ne correspond à aucun score connu.
  if (m.rounds > 24 && m.rounds % 2) return null
  const winner = m.rounds > 24 ? m.rounds / 2 + 1 : 13
  const loser = m.rounds - winner
  return m.won ? `${winner} – ${loser}` : `${loser} – ${winner}`
}

export interface MatchTally {
  code: string
  played: number
  won: number
}

/** Parties et victoires par carte ou par agent, les plus joués d'abord ; parties sans résultat connu ignorées. */
export function tally(matches: ValorantMatch[], key: 'map' | 'agent'): MatchTally[] {
  const by = new Map<string, MatchTally>()
  for (const m of matches) {
    const code = m[key]
    if (!code || m.won === undefined) continue
    const t = by.get(code) ?? { code, played: 0, won: 0 }
    t.played++
    if (m.won) t.won++
    by.set(code, t)
  }
  return [...by.values()].sort((a, b) => b.played - a.played || b.won - a.won || a.code.localeCompare(b.code))
}
