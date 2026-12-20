import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ app: { getVersion: () => '1.0.0', isPackaged: false } }))
import { Updater } from './updater'

let updater: Updater | null = null
let folder = ''
afterEach(() => {
  updater?.stop()
  if (folder) rmSync(folder, { recursive: true, force: true })
})

const publish = (version: string) => {
  writeFileSync(join(folder, `AppJeux Setup ${version}.exe`), 'installateur')
  writeFileSync(join(folder, 'derniere-version.json'), JSON.stringify({ version, file: `AppJeux Setup ${version}.exe`, notes: 'Nouveautés', date: '2026-11-02' }))
}

describe('Détection des mises à jour', () => {
  it('annonce une version publiée pendant que l’appli tourne, sans attendre la relecture régulière', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    const onChange = vi.fn()
    updater = new Updater(() => folder, onChange)
    updater.start()
    await vi.waitFor(() => expect(updater!.status.checkedAt).toBeDefined())
    expect(updater.status.available).toBeUndefined()
    publish('1.1.0')
    await vi.waitFor(() => expect(updater!.status.available?.version).toBe('1.1.0'), { timeout: 6000, interval: 100 })
  }, 10_000)

  it('ignore une version plus ancienne ou sans installateur', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    updater = new Updater(() => folder, () => undefined)
    publish('0.9.0')
    expect((await updater.check()).available).toBeUndefined()
    writeFileSync(join(folder, 'derniere-version.json'), JSON.stringify({ version: '2.0.0', file: 'absent.exe', notes: '', date: '' }))
    expect((await updater.check()).available).toBeUndefined()
  })

  it('relit au retour au premier plan, au plus une fois par minute', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    updater = new Updater(() => folder, () => undefined)
    await updater.check()
    publish('1.2.0')
    updater.checkSoon()
    await new Promise((r) => setTimeout(r, 50))
    expect(updater.status.available).toBeUndefined()
    updater.status.checkedAt = Date.now() - 61_000
    updater.checkSoon()
    await vi.waitFor(() => expect(updater!.status.available?.version).toBe('1.2.0'))
  })
})

describe('Mises à jour depuis GitHub', () => {
  const installer = Buffer.from('installateur AppJeux 1.3.0')
  const sha = `sha256:${createHash('sha256').update(installer).digest('hex')}`
  const latest = (version = '1.3.0', digest = sha) => ({
    tag_name: `v${version}`,
    published_at: '2026-12-20T10:00:00Z',
    body: 'Résumé de la version.\n\n- Détail\n\n---\n\nInstaller : …',
    assets: [{ name: `AppJeux-Setup-${version}.exe`, url: 'https://api.github.com/repos/o/r/releases/assets/7', size: installer.length, digest, state: 'uploaded' }]
  })
  const fakeGithub = (respond: (url: string, init: RequestInit) => Response) => {
    const calls: { url: string; headers: Record<string, string>; redirect?: string }[] = []
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: { ...(init.headers as Record<string, string>) }, redirect: init.redirect })
      return respond(url, init)
    })
    return { calls, fetch }
  }

  it('annonce la dernière release, avec le résumé de ses notes ; à égalité, le dossier local l’emporte', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    const gh = fakeGithub(() => Response.json(latest()))
    updater = new Updater(() => folder, () => undefined, { repo: 'o/r', token: () => '', fetch: gh.fetch })
    const s = await updater.check()
    expect(s.available).toMatchObject({ version: '1.3.0', source: 'github', notes: 'Résumé de la version.', file: 'AppJeux-Setup-1.3.0.exe' })
    expect(gh.calls[0].url).toBe('https://api.github.com/repos/o/r/releases/latest')
    expect(gh.calls[0].headers.Authorization).toBeUndefined()
    publish('1.3.0')
    expect((await updater.check({ manual: true })).available?.source).toBe('folder')
  })

  it('relit GitHub au plus toutes les 10 minutes, sauf « Vérifier maintenant », avec l’ETag de la dernière réponse', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    let first = true
    const gh = fakeGithub(() => {
      if (first) {
        first = false
        return Response.json(latest(), { headers: { etag: '"abc"' } })
      }
      return new Response(null, { status: 304 })
    })
    updater = new Updater(() => folder, () => undefined, { repo: 'o/r', token: () => 'jeton-123456', fetch: gh.fetch })
    await updater.check()
    await updater.check()
    expect(gh.calls).toHaveLength(1)
    expect(gh.calls[0].headers.Authorization).toBe('Bearer jeton-123456')
    const s = await updater.check({ manual: true })
    expect(gh.calls).toHaveLength(2)
    expect(gh.calls[1].headers['If-None-Match']).toBe('"abc"')
    expect(s.available?.version).toBe('1.3.0')
    expect(s.error).toBeUndefined()
  })

  it('dépôt sans release : rien d’annoncé, avec un message ; release plus ancienne ignorée', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    const gh = fakeGithub(() => new Response('{"message":"Not Found"}', { status: 404 }))
    updater = new Updater(() => folder, () => undefined, { repo: 'o/r', token: () => '', fetch: gh.fetch })
    const s = await updater.check()
    expect(s.available).toBeUndefined()
    expect(s.error).toMatch(/aucune release/i)
    const old = new Updater(() => folder, () => undefined, { repo: 'o/r', token: () => '', fetch: fakeGithub(() => Response.json(latest('0.9.0'))).fetch })
    expect((await old.check()).available).toBeUndefined()
    old.stop()
  })

  it('télécharge l’installateur sans envoyer le token au stockage de GitHub, et vérifie son empreinte', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    const gh = fakeGithub((url) => {
      if (url.endsWith('/releases/latest')) return Response.json(latest())
      if (url.includes('/releases/assets/')) return new Response(null, { status: 302, headers: { location: 'https://stockage.example/fichier?sig=1' } })
      return new Response(installer)
    })
    const changes: (number | undefined)[] = []
    updater = new Updater(() => folder, () => changes.push(updater!.status.downloading), { repo: 'o/r', token: () => 'jeton-123456', fetch: gh.fetch, downloadFolder: join(folder, 'dl') })
    await updater.check()
    const file = await updater.downloadInstaller()
    expect(readFileSync(file)).toEqual(installer)
    const asset = gh.calls.find((c) => c.url.includes('/releases/assets/'))!
    expect(asset).toMatchObject({ redirect: 'manual' })
    expect(asset.headers).toMatchObject({ Accept: 'application/octet-stream', Authorization: 'Bearer jeton-123456' })
    expect(gh.calls.at(-1)!.url).toBe('https://stockage.example/fichier?sig=1')
    expect(gh.calls.at(-1)!.headers.Authorization).toBeUndefined()
    expect(changes).toContain(0)
    expect(updater.status.downloading).toBeUndefined()
    // Déjà téléchargé et intact : rien n'est retéléchargé.
    const before = gh.calls.length
    await updater.downloadInstaller()
    expect(gh.calls.length).toBe(before)
  })

  it('refuse un installateur dont l’empreinte ne correspond pas, et n’en garde rien', async () => {
    folder = mkdtempSync(join(tmpdir(), 'appjeux-maj-'))
    const gh = fakeGithub((url) => (url.endsWith('/releases/latest') ? Response.json(latest('1.3.0', `sha256:${'0'.repeat(64)}`)) : new Response(installer)))
    updater = new Updater(() => folder, () => undefined, { repo: 'o/r', token: () => '', fetch: gh.fetch, downloadFolder: join(folder, 'dl') })
    await updater.check()
    await expect(updater.downloadInstaller()).rejects.toThrow(/empreinte/)
    expect(readdirSync(join(folder, 'dl'))).toEqual([])
    expect(updater.status.downloading).toBeUndefined()
  })
})
