import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const mocks = vi.hoisted(() => ({ getPath: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath: mocks.getPath } }))

import { pruneGameImages } from './images'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'appjeux-images-test-'))
  mocks.getPath.mockReturnValue(root)
})
afterEach(() => { if (root.startsWith(join(tmpdir(), 'appjeux-images-test-'))) rmSync(root, { recursive: true, force: true }) })

describe('pruneGameImages', () => {
  it('supprime les anciens visuels inutilisés et garde ceux de la Fiche et les fichiers récents', async () => {
    const dir = join(root, 'images', 'jeu')
    mkdirSync(dir, { recursive: true })
    const old = (name: string) => {
      writeFileSync(join(dir, name), 'image')
      const past = new Date(Date.now() - 10 * 60_000)
      utimesSync(join(dir, name), past, past)
    }
    old('jaquette-1.jpg'); old('jaquette-perso-2.png')
    writeFileSync(join(dir, 'apercu-recent.webp'), 'image')
    const used = new Set(['appjeux://img/jeu/jaquette-perso-2.png'])
    expect(await pruneGameImages('jeu', (url) => used.has(url))).toBe(1)
    expect(existsSync(join(dir, 'jaquette-1.jpg'))).toBe(false)
    expect(existsSync(join(dir, 'jaquette-perso-2.png'))).toBe(true)
    expect(existsSync(join(dir, 'apercu-recent.webp'))).toBe(true)
  })
})
