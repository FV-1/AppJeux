// Lecture des vrais journaux du PC (Riot Client, VALORANT), désactivée par défaut :
//   $env:APPJEUX_TEST_RIOT = '1'; npx vitest run src/main/riotPlaytime.manual.test.ts
import { describe, expect, it } from 'vitest'
import { readRiotSessions } from './riotPlaytime'

describe.runIf(process.env['APPJEUX_TEST_RIOT'] === '1')('Journaux Riot réels', () => {
  it('retrouve les parties terminées, sans chevauchement', async () => {
    const found = await readRiotSessions()
    for (const [id, list] of found) {
      const hours = list.reduce((n, s) => n + (s.end - s.start), 0) / 3_600_000
      console.log(id, `${list.length} parties, ${hours.toFixed(1)} h`)
      for (const s of list) console.log('  ', new Date(s.start).toLocaleString('fr-FR'), '→', new Date(s.end).toLocaleTimeString('fr-FR'), `${Math.round((s.end - s.start) / 60_000)} min`)
      for (let i = 1; i < list.length; i++) expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end)
    }
    expect(found.size).toBeGreaterThan(0)
  }, 60_000)
})
