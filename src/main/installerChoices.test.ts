import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { takeInstallerChoices } from './installerChoices'

const dir = mkdtempSync(join(tmpdir(), 'appjeux-installation-'))
const file = join(dir, 'installation.json')
afterEach(() => rmSync(file, { force: true }))

describe('Choix de l’installateur', () => {
  it('lit le démarrage en mode manette puis efface le fichier', () => {
    writeFileSync(file, '{"padStartup":true}')
    expect(takeInstallerChoices(file)).toEqual({ padStartup: true })
    expect(existsSync(file)).toBe(false)
    expect(takeInstallerChoices(file)).toBeNull()
  })
  it('ignore un fichier illisible et l’efface quand même', () => {
    writeFileSync(file, 'pas du json')
    expect(takeInstallerChoices(file)).toBeNull()
    expect(existsSync(file)).toBe(false)
  })
})
