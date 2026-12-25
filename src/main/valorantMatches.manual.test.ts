// À la main : $env:APPJEUX_TEST_RIOT = '1'; npx vitest run src/main/valorantMatches.manual.test.ts (lit les vrais journaux, n'écrit rien).
import { describe, expect, it } from 'vitest'
import { agentName, mapName, matchScore } from '@shared/valorant'
import { readValorantMatches } from './valorantMatches'

describe.runIf(process.env['APPJEUX_TEST_RIOT'] === '1')('Parties de VALORANT de ce PC', () => {
  it('se lisent', async () => {
    const found = await readValorantMatches()
    for (const m of found) console.log(new Date(m.end).toLocaleString('fr-FR'), m.mode, mapName(m.map), m.agent && agentName(m.agent), m.won, m.rounds, matchScore(m))
    expect(found.length).toBeGreaterThan(0)
  }, 60_000)
})
