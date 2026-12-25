import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { matchScore, tally } from '@shared/valorant'
import type { ValorantMatch } from '@shared/types'
import { MatchReader, readValorantMatches } from './valorantMatches'

const ID = 'bcc40000-1111-2222-3333-444444444444'
const at = (time: string) => `[2026.12.23-${time}:000][  0]`
/** Lignes au format réel, raccourcies. `last` : numéro de la dernière manche annoncée. */
const match = (o: { team?: 1 | 2; winner?: string; last?: number; skip?: number; mode?: string; completion?: string; id?: string } = {}) => [
  ...(o.team ? [`${at('16.54.12')}LogVoice: Joining Team Voice Room ${o.id ?? ID}-tm${o.team} after retrieving match token`] : []),
  `${at('16.55.50')}LogPlatformCommon: Platform HTTP Query End. QueryName: [CoreGame_FetchMatch], URL [GET https://glz-eu-1.eu.a.pvp.net/core-game/v1/matches/${o.id ?? ID}], Response Code: [200]`,
  `${at('16.55.55')}LogShooterPlayerController: Warning: Shooter Player Controller received PlayerState. Current character: Default__Cashew_PC_C`,
  `${at('16.56.01')}LogMapLoadModel: Update: [Map Name: Jam | Changed: TRUE] [Local World: FALSE | Changed: FALSE] [Match Setup: FALSE | Changed: FALSE] [Map Ready: TRUE | Changed: TRUE] [Map Complete: FALSE | Changed: FALSE] [URL: 185.40.64.1:7163/Game/Maps/Jam/Jam?Name=Moi?game=/Game/GameModes/${o.mode ?? 'Bomb/BombGameMode.BombGameMode_C'}#wav]`,
  ...Array.from({ length: (o.last ?? 18) + 1 }, (_, i) => i).filter((i) => i !== o.skip).map((i) => `${at('17.00.00')}LogShooterGameState: Warning: AShooterGameState::OnRoundEnded for round '${i}'`),
  `${at('17.10.00')}LogBasePlayerController: Warning: Applying settings customizations. Current character: None`,
  `${at('17.29.18')}LogShooterGameState: Match Ended: Completion State: '${o.completion ?? 'Completed'}'. Winning Team: '${o.winner ?? 'Blue'}' (Attacker)`
]
const read = (...lines: string[][]) => {
  const r = new MatchReader()
  lines.flat().forEach((l) => r.line(l))
  return r.matches
}

describe('Parties de VALORANT', () => {
  it('lit la carte, l’agent, le résultat et le nombre de manches', () => {
    const [m] = read(match({ team: 1 }))
    expect(m).toEqual({ id: ID, start: Date.UTC(2026, 11, 23, 16, 56, 1), end: Date.UTC(2026, 11, 23, 17, 29, 18), map: 'Jam', mode: 'Bomb', agent: 'Cashew', won: true, rounds: 20 })
    expect(matchScore(m)).toBe('13 – 7')
  })

  it('équipe rouge : la victoire des bleus est une défaite', () => {
    const [m] = read(match({ team: 2 }))
    expect(m.won).toBe(false)
    expect(matchScore(m)).toBe('7 – 13')
  })

  it('équipe inconnue : aucun résultat inventé, et celle de la partie d’avant ne sert pas', () => {
    const found = read(match({ team: 1 }), match({ id: 'autre000-1111-2222-3333-444444444444' }))
    expect(found.map((m) => m.won)).toEqual([true, undefined])
  })

  it('manche manquante ou abandon : pas de score', () => {
    expect(read(match({ team: 1, skip: 4 }))[0].rounds).toBeUndefined()
    expect(read(match({ team: 1, completion: 'Surrendered' }))[0].rounds).toBeUndefined()
  })

  it('partie quittée avant la fin : pas rendue', () => {
    expect(read(match({ team: 1 }).slice(0, -1))).toEqual([])
  })

  it('lit le mode, même rangé dans un sous-dossier', () => {
    expect(read(match({ mode: '_Development/Swift/SwiftGameMode.SwiftGameMode_C' }))[0].mode).toBe('Swift')
  })
})

describe('Score et bilans', () => {
  const m = (o: Partial<ValorantMatch>): ValorantMatch => ({ id: 'x', start: 0, end: 1, map: 'Jam', mode: 'Bomb', won: true, rounds: 20, ...o })
  it('prolongations gagnées de deux manches', () => {
    expect(matchScore(m({ rounds: 26 }))).toBe('14 – 12')
    expect(matchScore(m({ rounds: 25 }))).toBeNull()
  })
  it('pas de score hors du mode standard ni sans résultat', () => {
    expect(matchScore(m({ mode: 'Skirmish' }))).toBeNull()
    expect(matchScore(m({ won: undefined }))).toBeNull()
  })
  it('compte par carte, sans les parties au résultat inconnu', () => {
    expect(tally([m({}), m({ won: false }), m({ map: 'Rook' }), m({ won: undefined })], 'map')).toEqual([
      { code: 'Jam', played: 2, won: 1 },
      { code: 'Rook', played: 1, won: 1 }
    ])
  })
})

describe('Lecture du disque', () => {
  let root = ''
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true })
  })
  it('réunit les journaux, du plus ancien au plus récent', async () => {
    root = await mkdtemp(join(tmpdir(), 'appjeux-valo-'))
    const logs = join(root, 'VALORANT', 'Saved', 'Logs')
    await mkdir(logs, { recursive: true })
    await writeFile(join(logs, 'ShooterGame.log'), match({ team: 1 }).join('\r\n'))
    await writeFile(join(logs, 'ShooterGame-backup-2026.12.22-20.59.00.log'), match({ team: 2, id: 'avant000-1111-2222-3333-444444444444'.replace(/[^0-9a-f-]/g, '0') }).join('\r\n').replaceAll('2026.12.23', '2026.12.22'))
    expect((await readValorantMatches(root)).map((x) => x.won)).toEqual([false, true])
    expect(await readValorantMatches(join(root, 'rien'))).toEqual([])
  })
})
