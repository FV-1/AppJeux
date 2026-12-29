// Polices de l'installateur (installer/fonts) : Sora et Manrope de @fontsource, converties de WOFF en TTF pour WPF.
// Usage : node scripts/installation-fonts.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

const FONTS = [
  ['sora', 600, 'Sora-SemiBold'], ['sora', 700, 'Sora-Bold'],
  ['manrope', 400, 'Manrope-Regular'], ['manrope', 500, 'Manrope-Medium'], ['manrope', 600, 'Manrope-SemiBold']
]

function woffToTtf(woff) {
  if (woff.toString('latin1', 0, 4) !== 'wOFF') throw new Error('Pas un fichier WOFF')
  const flavor = woff.readUInt32BE(4), count = woff.readUInt16BE(12)
  const tables = []
  for (let i = 0; i < count; i++) {
    const e = 44 + i * 20
    const offset = woff.readUInt32BE(e + 4), compLength = woff.readUInt32BE(e + 8), origLength = woff.readUInt32BE(e + 12)
    const raw = woff.subarray(offset, offset + compLength)
    tables.push({ tag: woff.subarray(e, e + 4), checksum: woff.readUInt32BE(e + 16), data: compLength < origLength ? inflateSync(raw) : raw })
  }
  const pow = 2 ** Math.floor(Math.log2(count))
  const header = Buffer.alloc(12 + 16 * count)
  header.writeUInt32BE(flavor, 0); header.writeUInt16BE(count, 4)
  header.writeUInt16BE(pow * 16, 6); header.writeUInt16BE(Math.log2(pow), 8); header.writeUInt16BE(count * 16 - pow * 16, 10)
  const parts = [header]
  let offset = header.length
  tables.forEach((t, i) => {
    const e = 12 + i * 16
    t.tag.copy(header, e); header.writeUInt32BE(t.checksum, e + 4); header.writeUInt32BE(offset, e + 8); header.writeUInt32BE(t.data.length, e + 12)
    const padded = Buffer.alloc((t.data.length + 3) & ~3)
    t.data.copy(padded)
    parts.push(padded)
    offset += padded.length
  })
  return Buffer.concat(parts)
}

mkdirSync('installer/fonts', { recursive: true })
for (const [family, weight, name] of FONTS) {
  const woff = readFileSync(`node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`)
  writeFileSync(`installer/fonts/${name}.ttf`, woffToTtf(woff))
  console.log(`installer/fonts/${name}.ttf`)
}
