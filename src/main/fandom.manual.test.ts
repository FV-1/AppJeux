// Tests sur les vrais wikis Fandom, désactivés par défaut (réseau) :
//   $env:APPJEUX_TEST_FANDOM = '1'; npx vitest run src/main/fandom.manual.test.ts
import { describe, expect, it, vi } from 'vitest'
vi.mock('./debugLog', () => ({ debugFetch: (url: string, init?: RequestInit) => fetch(url, init) }))
import { findWiki, previewWiki, wikiFamilies } from './fandom'

describe.runIf(process.env['APPJEUX_TEST_FANDOM'] === '1')('Wikis Fandom réels', () => {
  it('retrouve le wiki d’après le titre, et aucun pour un titre inventé', async () => {
    expect(await findWiki('ELDEN RING')).toBe('eldenring')
    expect(await findWiki('Hades')).toBe('hades')
    expect(await findWiki('Zzqx Inexistant Jeu')).toBeNull()
  }, 60_000)

  it('Hades : personnages, boss, objets avec image', async () => {
    const r = (await wikiFamilies('Hades'))!
    const count = Object.fromEntries(Object.entries(r.families).map(([k, v]) => [k, v!.length]))
    console.log(count, r.families.boss?.slice(0, 3))
    expect(r.families.character?.length).toBeGreaterThan(20)
    expect(r.families.boss?.length).toBeGreaterThan(3)
    expect(r.families.character!.every((c) => c.image.startsWith('https://'))).toBe(true)
  }, 180_000)

  it('wiki français pauvre (Elden Ring) : le wiki anglais est gardé ; importance des pages lue', async () => {
    const r = (await wikiFamilies('ELDEN RING'))!
    expect(r.wiki).toBe('eldenring')
    expect(r.families.character?.some((c) => (c.weight ?? 0) > 1000)).toBe(true)
  }, 300_000)

  it('aperçu du wiki français de Zelda, choisi à la main', async () => {
    const p = await previewWiki('https://zelda.fandom.com/fr/wiki/Link')
    console.log(p)
    expect(p.wiki).toBe('zelda/fr')
    expect(p.families.character).toBeGreaterThan(20)
    await expect(previewWiki('zzqx-inexistant')).rejects.toThrow('Aucun wiki')
  }, 300_000)
})
