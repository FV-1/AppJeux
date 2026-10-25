import { describe, expect, it } from 'vitest'
import { reinstallUri, uninstallUri } from './platformUris'

describe('Liens des Plateformes', () => {
  it('désinstalle et réinstalle un jeu Steam par son numéro', () => {
    expect(uninstallUri({ platform: 'steam', platformId: '620' })).toBe('steam://uninstall/620')
    expect(reinstallUri({ platform: 'steam', platformId: '620' })).toBe('steam://install/620')
  })

  it('renvoie aux applications de Windows pour EA et Xbox, à leur lanceur pour réinstaller', () => {
    expect(uninstallUri({ platform: 'ea' })).toBe('ms-settings:appsfeatures')
    expect(reinstallUri({ platform: 'ea' })).toBe('origin2://library/open')
    expect(reinstallUri({ platform: 'xbox' })).toBe('msxbox://')
  })

  it('ne propose rien pour un jeu hors plateforme ou un Steam sans numéro', () => {
    expect(uninstallUri({})).toBeNull()
    expect(reinstallUri({ platform: 'steam' })).toBeNull()
    expect(uninstallUri({ platform: 'riot' })).toBeNull()
  })
})
