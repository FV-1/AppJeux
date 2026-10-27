import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Settings } from '@shared/types'
vi.mock('electron', () => ({ app: { getPath: () => folder } }))
import { Discover } from './discover'

let folder: string
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'appjeux-discover-test-')) })
afterEach(() => { if (folder.startsWith(join(tmpdir(), 'appjeux-discover-test-'))) rmSync(folder, { recursive: true, force: true }) })
describe('Price-free discovery', () => {
  it('removes legacy price information from the cache on load', () => {
    const file = join(folder, 'decouvrir.json')
    writeFileSync(file, JSON.stringify({ matching: 2, pricesAt: 123, items: [{ title: 'Hades', appId: 1145360, price: { final: 1000, initial: 2000, discount: 50 } }] }))
    const discover = new Discover(() => ({} as Settings))
    expect(JSON.stringify(discover.state())).not.toMatch(/"price"|"pricesAt"/)
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved).toEqual({ matching: 2, items: [{ title: 'Hades', appId: 1145360 }] })
  })
})
