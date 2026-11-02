import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
