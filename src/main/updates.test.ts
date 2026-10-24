import { describe, expect, it } from 'vitest'
import { compareVersions } from './updates'

describe('compareVersions', () => {
  it('compare chaque partie comme un nombre', () => {
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0)
    expect(compareVersions('0.2.0', '0.2.1')).toBeLessThan(0)
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0)
  })
})
