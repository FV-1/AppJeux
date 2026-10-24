import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import type { DownloadTask } from '@shared/types'
import { VirusTotal, virusTotalReport, VT_MAX_UPLOAD } from './virusTotal'

let root: string, task: DownloadTask
const key = 'a'.repeat(64)
const sha = createHash('sha256').update('archive fixture').digest('hex')
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const report = (stats: Record<string, number> = { undetected: 70, malicious: 0, suspicious: 0 }, id = sha) => json({ data: { id, attributes: { sha256: id, size: 15, last_analysis_date: 1_700_000_000, last_analysis_stats: stats } } })
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'appjeux-vt-test-'))
  const path = join(root, 'archive.rar'); writeFileSync(path, 'archive fixture')
  task = { id: 'test', sourceId: 'source', title: 'Demo', name: 'archive.rar', path, status: 'completed', total: 15, received: 15, speed: 0 }
})
afterEach(() => { if (root.startsWith(join(tmpdir(), 'appjeux-vt-test-'))) rmSync(root, { recursive: true, force: true }) })

describe('VirusTotal', () => {
  it('conserve le rapport précédent lorsque l’archive a été supprimée après extraction', async () => {
    const result = { status: 'no-detections' as const, message: 'Rapport précédent', sha256: sha }
    task.virusTotal = result; task.archiveDeleted = true
    const fetcher = vi.fn<typeof fetch>()
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal).toBe(result); expect(fetcher).not.toHaveBeenCalled()
  })
  it('calcule le SHA-256 et ne transmet que l’empreinte pour une consultation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(report())
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal).toMatchObject({ status: 'no-detections', sha256: sha, engines: 70, fileSize: 15, hashedBytes: 15 })
    expect(fetcher).toHaveBeenCalledOnce()
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://www.virustotal.com/api/v3/files/' + sha)
    expect(init?.body).toBeUndefined(); expect(init?.headers).toMatchObject({ 'x-apikey': key })
    expect(task.virusTotal?.message).toContain('ne garantit pas')
    expect(JSON.stringify(task)).not.toContain(key)
  })
  it('ne considère pas une empreinte inconnue comme un fichier sûr et n’envoie rien', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({}, 404))
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal?.status).toBe('unknown'); expect(fetcher).toHaveBeenCalledOnce()
  })
  it('calcule l’empreinte sans clé et indique que l’antivirus n’est pas configuré', async () => {
    const fetcher = vi.fn<typeof fetch>()
    await new VirusTotal(() => '', fetcher, 0).check(task)
    expect(task.virusTotal).toMatchObject({ status: 'not-configured', sha256: sha })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('distingue les détections malveillantes, suspectes et les moteurs sans résultat', async () => {
    const result = virusTotalReport({ last_analysis_stats: { malicious: 2, suspicious: 1, undetected: 60, timeout: 3, 'type-unsupported': 4 }, last_analysis_results: { EngineA: { category: 'malicious', result: 'Trojan.Test' } } })
    expect(result).toMatchObject({ status: 'flagged', malicious: 2, suspicious: 1, engines: 63, incomplete: 7, detections: [{ engine: 'EngineA', result: 'Trojan.Test' }] })
    expect(virusTotalReport({ last_analysis_stats: { timeout: 30, 'type-unsupported': 40 } }).status).toBe('unknown')
    expect(() => virusTotalReport({ last_analysis_stats: { malicious: -1 } })).toThrow()
    expect(() => virusTotalReport({})).toThrow()
  })
  it.each([401, 403, 429, 500])('ne valide jamais un fichier en cas d’erreur HTTP %s', async status => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({}, status))
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal?.status).toBe('error')
  })
  it('rejette un rapport qui ne correspond pas aux octets téléchargés', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(report(undefined, 'b'.repeat(64)))
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal?.status).toBe('error'); expect(task.virusTotal?.message).toContain('ne correspond pas')
  })
  it('ne réutilise pas le verdict d’un fichier modifié', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(report()).mockResolvedValueOnce(json({}, 404))
    const vt = new VirusTotal(() => key, fetcher, 0)
    await vt.check(task); writeFileSync(task.path, 'modified file')
    await vt.check(task)
    expect(task.virusTotal?.status).toBe('unknown'); expect(task.virusTotal?.sha256).not.toBe(sha)
  })
  it('envoie seulement sur demande explicite puis consulte l’analyse de cette empreinte', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ data: { id: 'analysis-test' } })).mockResolvedValueOnce(json({ data: { attributes: { status: 'completed', stats: { undetected: 68, malicious: 0, suspicious: 0 }, date: 1_700_000_000 } } }))
    const vt = new VirusTotal(() => key, fetcher, 0)
    await vt.check(task, true)
    expect(task.virusTotal).toMatchObject({ status: 'pending', analysisId: 'analysis-test', sha256: sha })
    const form = fetcher.mock.calls[0][1]?.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(await (form.get('file') as Blob).text()).toBe('archive fixture')
    await vt.check(task)
    expect(fetcher.mock.calls[1][0]).toBe('https://www.virustotal.com/api/v3/analyses/analysis-test')
    expect(task.virusTotal?.status).toBe('no-detections')
  })
  it('utilise l’URL dédiée aux archives de plus de 32 Mo et refuse les destinations étrangères', async () => {
    truncateSync(task.path, 33_000_000)
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ data: 'https://www.virustotal.com/_ah/upload/example' })).mockResolvedValueOnce(json({ data: { id: 'large-analysis' } }))
    await new VirusTotal(() => key, fetcher, 0).check(task, true)
    expect(fetcher.mock.calls.map(call => call[0])).toEqual(['https://www.virustotal.com/api/v3/files/upload_url', 'https://www.virustotal.com/_ah/upload/example'])
    expect(task.virusTotal?.status).toBe('pending')
    const badFetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ data: 'https://example.com/collect' }))
    await new VirusTotal(() => key, badFetcher, 0).check(task, true)
    expect(badFetcher).toHaveBeenCalledOnce(); expect(task.virusTotal?.status).toBe('error')
  })
  it('refuse les envois au-delà de la limite et les téléchargements incomplets', async () => {
    const fetcher = vi.fn<typeof fetch>()
    truncateSync(task.path, VT_MAX_UPLOAD + 1)
    await new VirusTotal(() => key, fetcher, 0).check(task, true)
    expect(task.virusTotal?.status).toBe('error'); expect(task.virusTotal?.message).toContain('650 Mo')
    task.status = 'downloading'
    await new VirusTotal(() => key, fetcher, 0).check(task)
    expect(task.virusTotal?.status).toBe('error'); expect(fetcher).not.toHaveBeenCalled()
  })
  it('espace les requêtes et interrompt les vérifications à la fermeture', async () => {
    const starts: number[] = []
    const fetcher = vi.fn<typeof fetch>(async () => { starts.push(Date.now()); return report() })
    const vt = new VirusTotal(() => key, fetcher, 30)
    await vt.check(task); await vt.check(task)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(27)
    vt.stop(); await vt.check(task)
    expect(task.virusTotal?.status).toBe('error'); expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
