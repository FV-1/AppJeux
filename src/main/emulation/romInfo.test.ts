import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { baseTitleId, contentOfTitleId } from '@shared/emulation'
import { inspectRom, parseFileName } from './romInfo'
import { cnmt, nacp, pfs0, put, xci } from './testFiles'

let dir = ''
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'appjeux-rom-'))))
afterAll(() => rm(dir, { recursive: true, force: true }))

describe('inspectRom', () => {
  it('lit l’identifiant, le type, le nom et la version d’un NSP (cnmt.xml et nacp.xml)', async () => {
    const file = await put(
      join(dir, 'Mon jeu é [v0].nsp'),
      pfs0([
        { name: 'abc.cnmt.xml', data: cnmt('Application', '0100A3D008C5C000') },
        { name: 'def.nacp.xml', data: nacp({ AmericanEnglish: 'Super Mario Bros. Wonder', French: 'Super Mario Bros. Wonder' }, '1.0.0') },
        { name: '1234.nca', data: Buffer.alloc(64) }
      ])
    )
    expect(await inspectRom(file)).toMatchObject({ format: 'nsp', content: 'base', titleId: '0100A3D008C5C000', name: 'Super Mario Bros. Wonder', version: '1.0.0' })
  })

  it('reconnaît une mise à jour et un contenu additionnel', async () => {
    const upd = await put(join(dir, 'upd.nsp'), pfs0([{ name: 'a.cnmt.xml', data: cnmt('Patch', '0100A3D008C5C800', 65536) }]))
    const dlc = await put(join(dir, 'dlc.nsp'), pfs0([{ name: 'a.cnmt.xml', data: cnmt('AddOnContent', '0100A3D008C5D001') }]))
    expect(await inspectRom(upd)).toMatchObject({ content: 'update', version: 'v65536' })
    expect((await inspectRom(dlc)).content).toBe('dlc')
  })

  it('prend l’identifiant dans le nom du ticket quand il n’y a pas de cnmt.xml', async () => {
    const file = await put(join(dir, 'Mario Kart 8 Deluxe V0 Switch-xci.com.nsp'), pfs0([{ name: '01001520000220000000000000000000.tik', data: Buffer.alloc(32) }, { name: 'x.nca', data: Buffer.alloc(8) }]))
    expect(await inspectRom(file)).toMatchObject({ titleId: '0100152000022000', content: 'base', name: 'Mario Kart 8 Deluxe' })
  })

  it('accepte un XCI valide et tire le reste du nom de fichier', async () => {
    const file = await put(join(dir, 'Super Mario Odyssey[0100000000010000][v0].xci'), xci())
    expect(await inspectRom(file)).toMatchObject({ format: 'xci', titleId: '0100000000010000', content: 'base', name: 'Super Mario Odyssey' })
  })

  it('refuse les fichiers corrompus, tronqués, trop petits ou d’un autre format', async () => {
    await expect(inspectRom(await put(join(dir, 'faux.nsp'), Buffer.alloc(0x400, 1)))).rejects.toThrow('pas un NSP valide')
    await expect(inspectRom(await put(join(dir, 'faux.xci'), Buffer.alloc(0x400)))).rejects.toThrow('pas un XCI valide')
    await expect(inspectRom(await put(join(dir, 'petit.nsp'), Buffer.from('PFS0')))).rejects.toThrow('trop petit')
    await expect(inspectRom(await put(join(dir, 'jeu.zip'), Buffer.alloc(0x400)))).rejects.toThrow('non pris en charge')
    await expect(inspectRom(join(dir, 'absent.nsp'))).rejects.toThrow('introuvable')
    // Table annonçant un contenu au-delà de la fin du fichier.
    const big = pfs0([{ name: 'a.nca', data: Buffer.alloc(8) }])
    big.writeBigUInt64LE(10n ** 12n, 16 + 8)
    await expect(inspectRom(await put(join(dir, 'tronque.nsp'), big))).rejects.toThrow('incomplet')
    // Nombre d'entrées absurde.
    const many = pfs0([{ name: 'a.nca', data: Buffer.alloc(8) }])
    many.writeUInt32LE(4_000_000, 4)
    await expect(inspectRom(await put(join(dir, 'table.nsp'), many))).rejects.toThrow('corrompu')
  })
})

describe('parseFileName', () => {
  it('nettoie les étiquettes de site et garde l’identifiant et la version', () => {
    expect(parseFileName('C:\\Jeux\\Mario Party Superstars [01006FE013472000][v0](nsw2u.xyz).nsp')).toMatchObject({ name: 'Mario Party Superstars', titleId: '01006FE013472000', content: 'base' })
    expect(parseFileName('New Super Mario Bros. U Deluxe [v0][0100EA80032EA000].nsp').name).toBe('New Super Mario Bros. U Deluxe')
    expect(parseFileName('Zelda [0100F2C0115B6800][v196608].nsp')).toMatchObject({ content: 'update', version: 'v196608' })
    expect(parseFileName('Jeu sans indice UPDATE.nsp').content).toBe('update')
  })
})

describe('identifiants de titre', () => {
  it('retrouve le jeu de base d’une mise à jour ou d’un contenu additionnel', () => {
    expect(contentOfTitleId('0100EA80032EA000')).toBe('base')
    expect(contentOfTitleId('0100EA80032EA800')).toBe('update')
    expect(contentOfTitleId('0100EA80032EB001')).toBe('dlc')
    expect(baseTitleId('0100EA80032EA800')).toBe('0100EA80032EA000')
    expect(baseTitleId('0100EA80032EB001')).toBe('0100EA80032EA000')
  })
})
