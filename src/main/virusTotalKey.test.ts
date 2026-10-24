import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const mocks = vi.hoisted(() => ({ getPath: vi.fn(), available: vi.fn(), encrypt: vi.fn(), decrypt: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath: mocks.getPath }, safeStorage: { isEncryptionAvailable: mocks.available, encryptString: mocks.encrypt, decryptString: mocks.decrypt } }))
import { setVirusTotalKey, virusTotalConfigured, virusTotalKey } from './virusTotalKey'
let root: string
beforeEach(() => {
  vi.clearAllMocks()
  root = mkdtempSync(join(tmpdir(), 'appjeux-vt-key-test-')); mocks.getPath.mockReturnValue(root)
  mocks.available.mockReturnValue(true); mocks.encrypt.mockReturnValue(Buffer.from('windows-encrypted-key')); mocks.decrypt.mockReturnValue('a'.repeat(64))
})
afterEach(() => { if (root.startsWith(join(tmpdir(), 'appjeux-vt-key-test-'))) rmSync(root, { recursive: true, force: true }) })
describe('Clé VirusTotal', () => {
  it('stocke seulement le contenu chiffré et permet sa suppression', () => {
    const key = 'a'.repeat(64)
    expect(virusTotalConfigured()).toBe(false); expect(virusTotalKey()).toBe('')
    setVirusTotalKey(key)
    expect(readFileSync(join(root, 'virustotal-key.bin'), 'utf8')).toBe('windows-encrypted-key')
    expect(mocks.encrypt).toHaveBeenCalledWith(key); expect(virusTotalKey()).toBe(key)
    setVirusTotalKey(''); expect(virusTotalConfigured()).toBe(false)
  })
  it('refuse le stockage en clair lorsque le chiffrement est indisponible', () => {
    mocks.available.mockReturnValue(false)
    expect(() => setVirusTotalKey('a'.repeat(64))).toThrow('stockage sécurisé')
    expect(virusTotalConfigured()).toBe(false)
    expect(() => setVirusTotalKey('invalid')).toThrow('64 caractères')
  })
})
