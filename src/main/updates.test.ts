import { describe, expect, it } from 'vitest'
import { compareVersions, parseGithubRelease, releaseNotes } from './updates'

describe('compareVersions', () => {
  it('compare chaque partie comme un nombre', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0)
    expect(compareVersions('0.2.0', '0.2.1')).toBeLessThan(0)
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0)
  })
})

describe('Releases GitHub', () => {
  const asset = { name: 'AppJeux-Setup-0.9.29.exe', url: 'https://api.github.com/repos/o/r/releases/assets/1', size: 10, state: 'uploaded' }

  it('garde le résumé de la version, sans les détails ni le pied « Installer : »', () => {
    expect(releaseNotes('Résumé.\r\n\r\n- Détail\n\n---\n\nInstaller : …')).toBe('Résumé.')
    expect(releaseNotes(null)).toBe('')
  })

  it('lit le tag et l’installateur Windows ; ignore brouillons, préversions et releases sans installateur', () => {
    expect(parseGithubRelease({ tag_name: 'v0.9.29', body: 'Notes', assets: [{ name: 'notes.md', url: 'x', size: 1 }, asset] })).toMatchObject({ version: '0.9.29', file: asset.name, size: 10, assetUrl: asset.url, notes: 'Notes' })
    expect(parseGithubRelease({ tag_name: 'v0.9.29', prerelease: true, assets: [asset] })).toBeNull()
    expect(parseGithubRelease({ tag_name: 'v0.9.29', draft: true, assets: [asset] })).toBeNull()
    expect(parseGithubRelease({ tag_name: 'v0.9.29', assets: [{ ...asset, state: 'starter' }] })).toBeNull()
    expect(parseGithubRelease({ tag_name: 'nightly', assets: [asset] })).toBeNull()
  })
})
