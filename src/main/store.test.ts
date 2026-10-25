import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ app: { getPath: () => '' } }))
vi.mock('./apiKeys', () => ({ readApiKeys: () => null, storeApiKeys: () => true }))
import { DEFAULT_SETTINGS, serialize, type PersistedData } from './store'

const data: PersistedData = {
  version: 1,
  collections: [],
  games: [],
  candidates: [],
  settings: { ...DEFAULT_SETTINGS, igdbClientId: 'id', igdbClientSecret: 'secret', steamApiKey: 'steam' }
}

describe('Enregistrement de la bibliothèque', () => {
  it('ne met pas les clés API dans le fichier ni dans un export', () => {
    const saved = JSON.parse(serialize(data)) as PersistedData
    expect(saved.settings).toMatchObject({ igdbClientId: '', igdbClientSecret: '', steamApiKey: '', accent: DEFAULT_SETTINGS.accent })
    expect(data.settings.igdbClientSecret).toBe('secret')
  })

  it('garde les clés si le stockage sécurisé est indisponible', () => {
    expect((JSON.parse(serialize(data, true)) as PersistedData).settings.steamApiKey).toBe('steam')
  })
})
