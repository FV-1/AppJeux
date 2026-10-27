import { describe, expect, it } from 'vitest'
import { nxDetails, nxEntries, nxItems, nxTitle } from './nxCatalogue'

describe('NX Archive', () => {
  it('keeps Switch identity separate from PC and never resolves a PC title', () => {
    expect(nxEntries.length).toBeGreaterThan(0)
    expect(new Set(nxItems.map(i => i.title)).size).toBe(nxItems.length)
    for (const entry of nxEntries) {
      expect(nxDetails(entry.title)).toBeUndefined()
      const details = nxDetails(nxTitle(entry.title))!
      expect(details.name).toBe(entry.title)
      expect(details.system).toBe('switch')
      expect(details.appId).toBeUndefined()
      expect(details.requirements).toBeUndefined()
      expect(details.cover).toBe(entry.imageUrl)
    }
  })
})
