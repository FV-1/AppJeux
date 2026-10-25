import { describe, expect, it } from 'vitest'
import { catalogue, isCatalogue } from './catalogue'

describe('Catalogue des liens', () => {
  it('reconnaît un catalogue et refuse un autre JSON', () => {
    expect(isCatalogue([{ id: '1', titre: 'Abzu', fichiers: [] }])).toBe(true)
    expect(isCatalogue({ games: [] })).toBe(false)
    expect(isCatalogue([{ id: 1, titre: 'Abzu', fichiers: [] }])).toBe(false)
  })

  it('prend la copie intégrée hors d’Electron', () => {
    const c = catalogue()
    expect(c.source).toBe('copie intégrée')
    expect(isCatalogue(c.entries)).toBe(true)
    expect(c.entries.length).toBeGreaterThan(0)
  })
})
