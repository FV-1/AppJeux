import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Settings } from '@shared/types'
vi.mock('electron', () => ({ app: { getPath: () => folder } }))
import { Discover } from './discover'
import { isGeneratedSteamCover } from './sources'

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

describe('Jaquettes fabriquées par Steam', () => {
  it('reconnaît « portrait.png », l’image horizontale que Steam colle sur un fond étiré', () => {
    expect(isGeneratedSteamCover('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/393080/portrait.png?t=1780963789')).toBe(true)
    expect(isGeneratedSteamCover('https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10180/library_600x900_2x.jpg?t=1')).toBe(false)
    expect(isGeneratedSteamCover('https://cdn2.steamgriddb.com/grid/abc.png')).toBe(false)
    expect(isGeneratedSteamCover(undefined)).toBe(false)
  })

  it('oublie ces jaquettes au chargement : les visuels du jeu sont cherchés à nouveau', () => {
    writeFileSync(join(folder, 'decouvrir.json'), JSON.stringify({ matching: 2, items: [{ title: 'Hades', appId: 1145360, cover: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1145360/portrait.png?t=1', header: 'h.jpg', artChecked: true }] }))
    const hades = new Discover(() => ({} as Settings)).state().items.find((i) => i.title === 'Hades')
    expect(hades).toMatchObject({ appId: 1145360, header: 'h.jpg' })
    expect(hades?.cover).toBeUndefined()
    expect(hades?.artChecked).toBeUndefined()
  })
})
