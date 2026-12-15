import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { mergeRiotSessions, readRiotSessions, riotClientSessions, shooterGameSession } from './riotPlaytime'

const local = (iso: string) => new Date(iso).getTime()
const utc = (iso: string) => new Date(iso + 'Z').getTime()

/** Extrait d'un journal du Riot Client (format réel, lignes raccourcies). */
const clientLog = [
  '000000.000| ALWAYS| Logging started at 2026-11-25T17:28:32.854',
  '000000.712|   OKAY| SDK: product-session: Created product session for riot_client on patchline  with version 0',
  '000000.712|   OKAY| SDK: product-session: Created Product Session for host_app',
  '000091.765|   OKAY| SDK: product-session: Created product session for valorant on patchline live with version C63CEA38FDBDC2A5',
  '000132.733|   OKAY| SDK: product-session: Session for valorant.live updated phase from None to Idle after 5160744ms.',
  '008997.306|   OKAY| SDK: product-session: Session for valorant.live terminated with exit code 0 ',
  '015005.194|   OKAY| SDK: product-session: Created product session for valorant on patchline live with version C63CEA38FDBDC2A5',
  '021928.966|   OKAY| SDK: product-session: Session for valorant.live terminated with exit code 0 ',
  '022000.000|   OKAY| SDK: product-session: Created product session for league_of_legends on patchline live with version 1',
  '023261.072|   OKAY| SDK: product-session: Session for riot_client. terminated with exit code -1 '
].join('\r\n')

const shooterHead = '﻿Log file open, 11/30/26 20:28:01\r\nTime Zone UTC/GMT 1:00\r\nLogStreaming: Warning: ...\r\n[2026.11.30-19.28.01:404][  0]LogConfig: Applying CVar settings\r\n'
const shooterTail = 'dans une ligne coupée]\r\n[2026.11.30-22.16.28:530][969]LogMemory: Warning: trim.\r\n[2026.11.30-22.16.28:552][969]Log file closed, 11/30/26 23:16:28\r\n'

describe('Journaux du Riot Client', () => {
  it('donne les parties terminées de chaque produit, à l’heure locale du journal', () => {
    expect(riotClientSessions(clientLog)).toEqual([
      { installId: 'valorant.live', start: local('2026-11-25T17:28:32.854') + 91_765, end: local('2026-11-25T17:28:32.854') + 8_997_306 },
      { installId: 'valorant.live', start: local('2026-11-25T17:28:32.854') + 15_005_194, end: local('2026-11-25T17:28:32.854') + 21_928_966 }
    ])
  })

  it('ignore un journal sans heure de départ', () => {
    expect(riotClientSessions(clientLog.split('\r\n').slice(1).join('\r\n'))).toEqual([])
  })
})

describe('Journaux de VALORANT', () => {
  it('lit le début et la fin (heures UTC) d’un journal refermé', () => {
    expect(shooterGameSession(shooterHead, shooterTail)).toEqual({ start: utc('2026-11-30T19:28:01.404'), end: utc('2026-11-30T22:16:28.552'), closed: true })
  })

  it('journal encore ouvert : signalé comme non refermé', () => {
    expect(shooterGameSession(shooterHead, '[2026.11.30-20.00.00:000][1]LogNet: ok\r\n')?.closed).toBe(false)
  })

  it('journal sans ligne datée : rien', () => {
    expect(shooterGameSession('Log file open\r\n', 'rien\r\n')).toBeNull()
  })
})

describe('Fusion des deux sources', () => {
  it('garde les heures du journal de VALORANT et ajoute les parties que lui seul ne connaît plus', () => {
    const game = [{ installId: 'valorant.live', start: 1_010, end: 2_000 }]
    const client = [
      { installId: 'valorant.live', start: 1_000, end: 2_010 },
      { installId: 'valorant.live', start: 100, end: 500 },
      { installId: 'league_of_legends.live', start: 1_000, end: 1_500 }
    ]
    expect(mergeRiotSessions(game, client)).toEqual([
      { installId: 'valorant.live', start: 100, end: 500 },
      { installId: 'league_of_legends.live', start: 1_000, end: 1_500 },
      { installId: 'valorant.live', start: 1_010, end: 2_000 }
    ])
  })
})

describe('Lecture du disque', () => {
  let root = ''
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true })
  })

  it('journal courant pas refermé ignoré, journal archivé compté même sans fermeture (plantage)', async () => {
    root = await mkdtemp(join(tmpdir(), 'appjeux-riot-'))
    const logs = join(root, 'VALORANT', 'Saved', 'Logs')
    await mkdir(logs, { recursive: true })
    await mkdir(join(root, 'Riot Games', 'Riot Client', 'Logs', 'Riot Client Logs'), { recursive: true })
    await writeFile(join(logs, 'ShooterGame.log'), shooterHead + '[2026.11.30-20.00.00:000][1]LogNet: en cours\r\n')
    await writeFile(join(logs, 'ShooterGame-backup-2026.11.29-22.09.01.log'), '[2026.11.29-19.20.03:411][0]Log\r\n[2026.11.29-22.09.01:000][9]LogNet: dernier\r\n')
    await writeFile(join(logs, 'cef3.log'), '[1125/213849.511:VERBOSE1:x] y\r\n')
    await writeFile(join(root, 'Riot Games', 'Riot Client', 'Logs', 'Riot Client Logs', '2026-11-25T17-28-32_21976_Riot Client.log'), clientLog)
    const found = await readRiotSessions(root)
    expect(found.get('valorant.live')).toEqual([
      { start: local('2026-11-25T17:28:32.854') + 91_765, end: local('2026-11-25T17:28:32.854') + 8_997_306 },
      { start: local('2026-11-25T17:28:32.854') + 15_005_194, end: local('2026-11-25T17:28:32.854') + 21_928_966 },
      { start: utc('2026-11-29T19:20:03.411'), end: utc('2026-11-29T22:09:01.000') }
    ])
  })

  it('aucun dossier Riot : rien, sans erreur', async () => {
    root = await mkdtemp(join(tmpdir(), 'appjeux-riot-'))
    expect((await readRiotSessions(root)).size).toBe(0)
  })
})
