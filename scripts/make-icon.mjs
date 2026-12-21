// Génère les images de marque à partir de brand/logo.svg :
//   resources/icon.png (512 px) : fenêtre, barre des tâches, zone de notification, notifications
//   resources/icon.ico (16 à 256 px) : exécutable, raccourcis, installateur et désinstallateur
//   resources/installer/sidebar.bmp (164 × 314) : bandeau des pages d'accueil et de fin de l'installateur
//   src/renderer/src/assets/logo.svg : le logo de l'interface, sans ses métadonnées
//   docs/icon.png : le logo du README
// Usage : node scripts/make-icon.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const BG = [0x0b, 0x0d, 0x12] // --bg de l'interface
const GLOW = [0x6b, 0x4e, 0xff] // --accent de l’interface

// Les métadonnées C2PA font l'essentiel du poids du fichier et ne servent pas à l'affichage.
const svg = readFileSync('brand/logo.svg', 'utf8')
  .replace(/<metadata[\s\S]*?<\/metadata>/, '')
  .replace(/\s+xmlns:c2pa="[^"]*"/, '')

/** Pixels RGBA du logo, carré de `size` px. */
const render = (size) => {
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: size }, shapeRendering: 2 }).render()
  return { width: img.width, height: img.height, pixels: img.pixels, png: img.asPng() }
}

/** ICO dont chaque taille est une image PNG (accepté depuis Windows Vista). */
function ico(sizes) {
  const images = sizes.map((s) => render(s).png)
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach((png, i) => {
    const e = 6 + 16 * i, s = sizes[i]
    header[e] = s >= 256 ? 0 : s; header[e + 1] = s >= 256 ? 0 : s
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6)
    header.writeUInt32LE(png.length, e + 8); header.writeUInt32LE(offset, e + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...images])
}

/** BMP 24 bits (le seul format qu'accepte NSIS) : fond sombre, halo chaud, logo centré dans le tiers haut. */
function sidebar(width, height) {
  const logoSize = 124
  const logo = render(logoSize)
  const lx = Math.round((width - logoSize) / 2), ly = Math.round(height * 0.3 - logoSize / 2)
  const cx = width / 2, cy = ly + logoSize / 2
  const stride = Math.ceil((width * 3) / 4) * 4
  const data = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const glow = 0.22 * Math.max(0, 1 - Math.hypot(x - cx, (y - cy) * 0.8) / 150) ** 2
      let rgb = BG.map((c, i) => c + (GLOW[i] - c) * glow)
      const px = x - lx, py = y - ly
      if (px >= 0 && py >= 0 && px < logo.width && py < logo.height) {
        const o = (py * logo.width + px) * 4, a = logo.pixels[o + 3] / 255
        rgb = rgb.map((c, i) => c * (1 - a) + logo.pixels[o + i] * a)
      }
      const o = (height - 1 - y) * stride + x * 3 // BMP : lignes de bas en haut, ordre BGR
      data[o] = Math.round(rgb[2]); data[o + 1] = Math.round(rgb[1]); data[o + 2] = Math.round(rgb[0])
    }
  }
  const head = Buffer.alloc(54)
  head.write('BM', 0); head.writeUInt32LE(54 + data.length, 2); head.writeUInt32LE(54, 10)
  head.writeUInt32LE(40, 14); head.writeInt32LE(width, 18); head.writeInt32LE(height, 22)
  head.writeUInt16LE(1, 26); head.writeUInt16LE(24, 28); head.writeUInt32LE(data.length, 34)
  head.writeInt32LE(2835, 38); head.writeInt32LE(2835, 42)
  return Buffer.concat([head, data])
}

mkdirSync('resources/installer', { recursive: true })
mkdirSync('src/renderer/src/assets', { recursive: true })
writeFileSync('resources/icon.png', render(512).png)
writeFileSync('resources/icon.ico', ico([16, 20, 24, 32, 40, 48, 64, 128, 256]))
writeFileSync('resources/installer/sidebar.bmp', sidebar(164, 314))
writeFileSync('src/renderer/src/assets/logo.svg', svg.trim() + '\n')
writeFileSync('docs/icon.png', render(224).png)
console.log('Icônes, bandeau de l’installateur et logo de l’interface générés depuis brand/logo.svg')
