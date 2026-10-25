import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const mocks = vi.hoisted(() => ({ getPath: vi.fn(), createFromBuffer: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath: mocks.getPath }, nativeImage: { createFromBuffer: mocks.createFromBuffer } }))

import { pruneGameImages, shrinkImage } from './images'

/** Fausse image Electron : largeur donnée, opaque ou non ; les encodages renvoient des tampons reconnaissables. */
function fakeImage(width: number, opaque = true) {
  const img = {
    isEmpty: () => false,
    getSize: () => ({ width, height: width }),
    resize: vi.fn(({ width: w }: { width: number }) => fakeImage(w, opaque)),
    toBitmap: () => Buffer.from(opaque ? [0, 0, 0, 255] : [0, 0, 0, 0]),
    toJPEG: () => Buffer.from('jpeg'),
    toPNG: () => Buffer.from('png')
  }
  return img
}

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

describe('shrinkImage', () => {
  const big = Buffer.alloc(5000)

  it('réduit une grande bannière PNG opaque et la passe en JPEG', () => {
    const img = fakeImage(3840)
    mocks.createFromBuffer.mockReturnValue(img)
    expect(shrinkImage(big, 'banniere-1', '.png')).toEqual({ buf: Buffer.from('jpeg'), ext: '.jpg' })
    expect(img.resize).toHaveBeenCalledWith({ width: 1920, quality: 'best' })
  })

  it('garde le PNG pour un logo et pour une jaquette transparente', () => {
    mocks.createFromBuffer.mockReturnValue(fakeImage(2000))
    expect(shrinkImage(big, 'logo-1', '.png').ext).toBe('.png')
    mocks.createFromBuffer.mockReturnValue(fakeImage(600, false))
    expect(shrinkImage(big, 'jaquette-1', '.png').ext).toBe('.png')
  })

  it('laisse tels quels un JPEG déjà à la bonne taille, les GIF et WebP et les noms inconnus', () => {
    mocks.createFromBuffer.mockReturnValue(fakeImage(600))
    expect(shrinkImage(big, 'jaquette-1', '.jpg').buf).toBe(big)
    expect(shrinkImage(big, 'banniere-1', '.gif').buf).toBe(big)
    expect(shrinkImage(big, 'jaquette-1', '.webp').buf).toBe(big)
    expect(shrinkImage(big, 'autre-1', '.png').buf).toBe(big)
  })

  it("garde l'original si le réencodage n'est pas plus léger", () => {
    mocks.createFromBuffer.mockReturnValue(fakeImage(3000))
    const tiny = Buffer.from('ab')
    expect(shrinkImage(tiny, 'banniere-1', '.png').buf).toBe(tiny)
  })
})
