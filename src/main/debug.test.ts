import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { DebugInput } from './debugData'
import { DebugLog, captureNodeNetwork, debugFetch, debugLog } from './debugLog'
import { debugDatasets } from './debugData'
import { inventoryImages } from './debugImages'
import { debugCsv } from './debugService'
import { DebugService } from './debugService'
import { captureChromiumNetwork } from './debugElectron'
import type { Session } from 'electron'
import { runDebugQuery, validateDebugSql, stopDebugQueries, type DebugDataset } from './debugSql'
import { debugBrowserQuery } from '@shared/debugQuery'

afterEach(() => { vi.unstubAllGlobals(); debugLog.clear('all'); debugLog.capturing = true; stopDebugQueries() })
const table: DebugDataset = { name: 'jeux', label: 'Jeux', source: 'test', count: 3, columns: [{ name: 'id', type: 'TEXT' }, { name: 'titre', type: 'TEXT' }, { name: 'taille', type: 'REAL' }], rows: [{ id: 'one', titre: "L'archive", taille: 10 }, { id: 'two', titre: 'Abzu', taille: 20 }, { id: 'three', titre: 'Demo', taille: null }] }
const input: DebugInput = { library: { games: [], collections: [], candidates: [], settings: { igdbClientSecret: 'igdb-private', steamGridDbKey: 'sgdb-private' }, scanning: false, running: null, themeProgress: null } as unknown as DebugInput['library'], discover: [], downloads: [] }

describe('Diagnostic et confidentialité', () => {
  it('observe Chromium y compris le cache, sans modifier ni bloquer les requêtes', () => {
    const handlers: Record<string, (...args: unknown[]) => void> = {}
    const webRequest = Object.fromEntries(['onBeforeRequest', 'onSendHeaders', 'onResponseStarted', 'onBeforeRedirect', 'onCompleted', 'onErrorOccurred'].map(name => [name, vi.fn((filter, handler) => { if (handler) handlers[name] = handler })]))
    const log = new DebugLog(), stop = captureChromiumNetwork({ webRequest } as unknown as Session, log)
    const callback = vi.fn(), details = { id: 42, url: 'https://example.test/image.png', method: 'GET', resourceType: 'image', requestHeaders: { Cookie: 'private-cookie', Accept: 'image/png' } }
    handlers.onBeforeRequest(details, callback); handlers.onSendHeaders(details)
    handlers.onResponseStarted({ ...details, fromCache: true, statusCode: 200, responseHeaders: { 'content-type': ['image/png'], 'content-length': ['256'] } })
    handlers.onCompleted({ ...details, statusCode: 200, fromCache: true })
    expect(callback).toHaveBeenCalledWith({})
    expect(log.snapshot().network[0]).toMatchObject({ status: 200, cached: true, pending: false, bytes: 256 })
    expect(log.snapshot().network[0].requestHeaders?.Cookie).toContain('masqu')
    expect(details.requestHeaders.Cookie).toBe('private-cookie')
    stop(); expect(webRequest.onBeforeRequest).toHaveBeenLastCalledWith(null)
  })
  it('masque les clés imbriquées, les cookies, les fragments MEGA et les URL signées', () => {
    const log = new DebugLog(); log.protect('known-private')
    const safe = log.redact({ settings: { steamGridDbKey: 'sgdb-private', igdbClientSecret: 'igdb-private' }, headers: { Authorization: 'Bearer sensitive', Cookie: 'accountToken=secret' }, url: 'https://mega.nz/file/ID#PRIVATE', signed: 'https://example.test/a?token=PRIVATE&name=Abzu', text: 'known-private', title: 'Abzu' })
    const json = JSON.stringify(safe)
    for (const secret of ['sgdb-private', 'igdb-private', 'Bearer sensitive', 'accountToken=secret', '#PRIVATE', 'token=PRIVATE', 'known-private']) expect(json).not.toContain(secret)
    expect(json).toContain('Abzu'); expect(json).toContain('masqu')
  })
  it('borne les journaux, permet la pause et les vide sans conserver d’anciens corps', () => {
    const log = new DebugLog()
    for (let i = 0; i < 1100; i++) log.start('test', 'GET', 'https://example.test/' + i)
    for (let i = 0; i < 600; i++) log.event('info', 'test', String(i))
    expect(log.snapshot().network).toHaveLength(1000); expect(log.snapshot().events).toHaveLength(500)
    log.capturing = false; log.start('test', 'GET', 'https://example.test/secret'); log.event('error', 'test', 'new')
    expect(log.snapshot().network[0].url).not.toContain('secret')
    log.clear('all'); expect(log.snapshot()).toEqual({ network: [], events: [] })
  })
  it('capture de vraies requêtes Node sans remplacer fetch et conserve erreurs et durées', async () => {
    const log = new DebugLog(), stop = captureNodeNetwork(log)
    const server = createServer((_req, res) => { res.writeHead(418, { 'Content-Type': 'text/plain' }); res.end('test') })
    try {
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
      const address = server.address() as { port: number }
      const response = await fetch(`http://127.0.0.1:${address.port}/test?api_key=PRIVATE`)
      await response.text()
      await vi.waitFor(() => expect(log.snapshot().network[0]?.pending).toBe(false))
      expect(log.snapshot().network[0]).toMatchObject({ status: 418, method: 'GET', source: 'Node / bibliothèques' })
      expect(log.snapshot().network[0].url).not.toContain('PRIVATE')
      expect(log.snapshot().network[0].durationMs).toBeGreaterThanOrEqual(0)
    } finally { stop(); await new Promise<void>(resolve => server.close(() => resolve())) }
  })
  it('observe les JSON sans changer la réponse, et ne copie pas les binaires', async () => {
    const secret = 'api-private'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({ token: secret, title: 'Demo' }), { headers: { 'content-type': 'application/json', 'content-length': '40' } })).mockResolvedValueOnce(new Response('binary bytes', { headers: { 'content-type': 'application/vnd.rar', 'content-length': '12' } }))
    vi.stubGlobal('fetch', fetcher)
    const response = await debugFetch('https://example.test/api', { headers: { Authorization: 'Bearer private' }, method: 'POST', body: JSON.stringify({ client_secret: secret, title: 'Demo' }) }, 'Test API')
    expect((await response.json() as { token: string }).token).toBe(secret)
    await vi.waitFor(() => expect(debugLog.snapshot().network[0].responseBody).toContain('Demo'))
    expect(JSON.stringify(debugLog.snapshot())).not.toContain(secret)
    await debugFetch('https://example.test/game.rar')
    expect(debugLog.snapshot().network[0].responseBody).toBeUndefined()
  })
  it('crée les tables de l’application avec paramètres et JSON masqués', () => {
    const datasets = debugDatasets(input, [], new DebugLog())
    expect(datasets).toHaveLength(14)
    const json = JSON.stringify(datasets)
    expect(json).not.toContain('igdb-private'); expect(json).not.toContain('sgdb-private')
    expect(datasets.find(t => t.name === 'catalogue')?.count).toBe(858)
    expect(datasets.find(t => t.name === 'catalogue')?.rows.some(r => r.id === '852' || r.id === '853')).toBe(false)
  })
  it('exporte un CSV échappé, avec neutralisation des formules', () => {
    const csv = debugCsv([{ titre: '=HYPERLINK("test")', note: 'a;b\nc' }])
    expect(csv).toContain("'=HYPERLINK"); expect(csv).toContain('"a;b\nc"')
    expect(csv).toContain('""test""')
  })
})

describe('Explorateur SQL en lecture seule', () => {
  it('exécute SELECT, filtres, agrégations et jointures sur un vrai SQLite isolé', async () => {
    const result = await runDebugQuery([table], 'SELECT a.titre, COUNT(b.id) AS nombre FROM jeux a LEFT JOIN jeux b ON b.taille <= a.taille WHERE a.taille IS NOT NULL GROUP BY a.id ORDER BY a.taille DESC')
    expect(result.rows).toEqual([{ titre: 'Abzu', nombre: 2 }, { titre: "L'archive", nombre: 1 }])
    expect(result.truncated).toBe(false)
    expect(table.rows).toHaveLength(3)
  })
  it('applique les filtres visuels et échappe les apostrophes', async () => {
    const sql = debugBrowserQuery(table, "L'archive", [{ column: 'taille', operator: '>', value: '5' }], 'titre', false, 0)
    const result = await runDebugQuery([table], sql)
    expect(result.rows).toHaveLength(1); expect(result.rows[0].id).toBe('one'); expect(result.rows[0].__total).toBe(1)
    expect((await runDebugQuery([table], debugBrowserQuery(table, '', [{ column: 'taille', operator: 'empty', value: '' }], '', false, 0))).rows[0].id).toBe('three')
  })
  it.each(['DELETE FROM jeux', 'SELECT 1; DROP TABLE jeux', "WITH a AS (SELECT 1) DELETE FROM jeux", "SELECT load_extension('file')", "ATTACH DATABASE 'test.db' AS x", 'SELECT zeroblob(1000000000)', 'PRAGMA query_only=OFF'])('refuse les écritures et accès extérieurs : %s', sql => {
    expect(() => validateDebugSql(sql)).toThrow()
  })
  it('accepte commentaires et mots SQL dans les chaînes sans ouvrir une seconde instruction', () => {
    expect(() => validateDebugSql("-- lecture\nSELECT 'DELETE FROM jeux; UPDATE' AS texte; -- fin")).not.toThrow()
    expect(() => validateDebugSql('SELECT 1 /* ; DROP TABLE jeux */;')).not.toThrow()
    expect(() => validateDebugSql('SELECT 1; /* fin */ DELETE FROM jeux')).toThrow()
  })
  it('limite les lignes renvoyées et signale les tables vides', async () => {
    const result = await runDebugQuery([table], 'WITH RECURSIVE x(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM x WHERE n < 1000) SELECT n FROM x')
    expect(result.rows).toHaveLength(500); expect(result.truncated).toBe(true)
    expect((await runDebugQuery([table], 'SELECT * FROM jeux WHERE 0')).rows).toEqual([])
  })
  it('interrompt une requête trop coûteuse sans bloquer le processus principal', async () => {
    await expect(runDebugQuery([table], 'WITH RECURSIVE x(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM x WHERE n < 1000000000) SELECT SUM(n) FROM x')).rejects.toThrow('5 secondes')
  }, 10_000)
})

describe('Inventaire d’images', () => {
  it('relie le service, le schéma, les données et la requête SQL à un même instantané', async () => {
    const root = await mkdtemp(join(tmpdir(), 'appjeux-debug-service-'))
    try {
      const service = new DebugService(() => input, { data: root, images: join(root, 'images'), version: 'test' }, new DebugLog())
      const state = await service.state()
      expect(state.tables).toHaveLength(14); expect(state.counts.catalogue).toBe(858)
      expect((await service.query('SELECT COUNT(*) AS nombre FROM catalogue')).rows[0].nombre).toBe(858)
      const settings = await service.query('SELECT * FROM parametres')
      expect(JSON.stringify(settings)).not.toContain('igdb-private')
      service.stop()
    } finally { if (root.startsWith(join(tmpdir(), 'appjeux-debug-service-'))) await rm(root, { recursive: true, force: true }) }
  })
  it('distingue images présentes, manquantes, distantes et cache non référencé', async () => {
    const root = await mkdtemp(join(tmpdir(), 'appjeux-debug-images-'))
    try {
      await mkdir(join(root, 'game')); await writeFile(join(root, 'game', 'cover.png'), 'fixture'); await writeFile(join(root, 'game', 'old.png'), 'fixture')
      const games = [{ id: 'game', folder: 'D:/Games/Demo', fiche: { title: 'Demo', cover: 'appjeux://img/game/cover.png', hero: 'appjeux://img/game/missing.png', logo: 'https://example.test/logo.png?token=PRIVATE', screenshots: [] } }] as unknown as DebugInput['library']['games']
      const { rows } = await inventoryImages(root, games, [], new DebugLog())
      expect(rows.map(r => r.status).sort()).toEqual(['missing', 'orphan', 'present', 'remote'])
      expect(rows.find(r => r.status === 'remote')?.preview).toBeUndefined()
      expect(JSON.stringify(rows)).not.toContain('PRIVATE')
      expect(rows.find(r => r.status === 'present')?.path).toBe(join(root, 'game', 'cover.png'))
    } finally { if (root.startsWith(join(tmpdir(), 'appjeux-debug-images-'))) await rm(root, { recursive: true, force: true }) }
  })
})
