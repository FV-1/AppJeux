import { describe, expect, it } from 'vitest'
import type { Settings } from './types'
import { SECRET_MASK, apiKeysOf, hasApiKeys, maskSecrets, unmaskPatch, withoutApiKeys } from './secrets'

const settings = { accent: '#000', igdbClientId: 'id', igdbClientSecret: 'secret', steamGridDbKey: '', steamApiKey: 'steam' } as Settings

describe('Clés API', () => {
  it("masque les clés enregistrées pour l'interface, garde le Client ID et les vides", () => {
    const masked = maskSecrets(settings)
    expect(masked).toMatchObject({ igdbClientId: 'id', igdbClientSecret: SECRET_MASK, steamGridDbKey: '', steamApiKey: SECRET_MASK, accent: '#000' })
    expect(settings.igdbClientSecret).toBe('secret')
  })

  it('ignore un masque renvoyé tel quel, accepte une nouvelle clé ou un effacement', () => {
    expect(unmaskPatch({ igdbClientSecret: SECRET_MASK, steamApiKey: 'nouvelle', steamGridDbKey: '', accent: '#fff' })).toEqual({ steamApiKey: 'nouvelle', steamGridDbKey: '', accent: '#fff' })
  })

  it('retire toutes les clés des réglages enregistrés', () => {
    const stripped = withoutApiKeys(settings)
    expect(hasApiKeys(stripped)).toBe(false)
    expect(stripped.accent).toBe('#000')
    expect(apiKeysOf(settings)).toEqual({ igdbClientId: 'id', igdbClientSecret: 'secret', steamGridDbKey: '', steamApiKey: 'steam' })
  })
})
