// Fichiers de jeu factices pour les tests : conteneurs NSP (PFS0) et XCI minimaux, sans aucun contenu de jeu.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Conteneur PFS0 contenant ces fichiers (noms et contenus). */
export function pfs0(files: { name: string; data: Buffer | string }[]): Buffer {
  const datas = files.map((f) => (typeof f.data === 'string' ? Buffer.from(f.data, 'utf8') : f.data))
  const names = Buffer.concat(files.map((f) => Buffer.from(f.name + '\0', 'utf8')))
  const head = Buffer.alloc(16)
  head.write('PFS0', 0, 'latin1')
  head.writeUInt32LE(files.length, 4)
  head.writeUInt32LE(names.length, 8)
  const table = Buffer.alloc(files.length * 24)
  let offset = 0
  let nameAt = 0
  files.forEach((f, i) => {
    table.writeBigUInt64LE(BigInt(offset), i * 24)
    table.writeBigUInt64LE(BigInt(datas[i].length), i * 24 + 8)
    table.writeUInt32LE(nameAt, i * 24 + 16)
    offset += datas[i].length
    nameAt += Buffer.byteLength(f.name, 'utf8') + 1
  })
  // Remplissage : un vrai NSP fait bien plus que l'en-tête.
  return Buffer.concat([head, table, names, ...datas, Buffer.alloc(0x200)])
}

export const cnmt = (type: 'Application' | 'Patch' | 'AddOnContent', id: string, version = 0) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<ContentMeta>\n  <Type>${type}</Type>\n  <Id>0x${id.toLowerCase()}</Id>\n  <Version>${version}</Version>\n</ContentMeta>`

export const nacp = (names: Record<string, string>, display?: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<Application>\n${Object.entries(names)
    .map(([lang, name]) => `  <Title>\n    <Language>${lang}</Language>\n    <Name>${name}</Name>\n    <Publisher>Test</Publisher>\n  </Title>`)
    .join('\n')}\n${display ? `  <DisplayVersion>${display}</DisplayVersion>\n` : ''}</Application>`

/** XCI minimal : « HEAD » à 0x100. */
export function xci(): Buffer {
  const b = Buffer.alloc(0x400)
  b.write('HEAD', 0x100, 'latin1')
  return b
}

export async function put(path: string, data: Buffer | string): Promise<string> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, data)
  return path
}
