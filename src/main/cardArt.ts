// Images des cartes au même format : calculs sur les pixels (BGRA prémultiplié, comme nativeImage.toBitmap),
// sans Electron, pour être testés à part. Le découpage et la mise à l'échelle sont faits dans images.ts.

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Côté de l'image d'une carte (carré). */
export const CARD_ART_SIZE = 640
/** Une icône occupe au plus cette part du carré (marge identique pour toutes). */
export const ICON_FILL = 0.8
/** Personnage ou boss détouré : il remplit davantage le carré. */
export const FIGURE_FILL = 0.92
/** Au-dessous de cette taille, une image est du pixel art : agrandie sans lissage. */
export const PIXEL_ART_MAX = 128
/** Photo de personnage, de boss ou jaquette : recadrage décalé vers le haut (visages, titres). */
export const TOP_BIAS = 0.18

const ALPHA_MIN = 24
const COLOR_TOLERANCE = 26

const px = (bmp: Uint8Array, w: number, x: number, y: number) => (y * w + x) * 4

/** Couleur d'un pixel (b, g, r, a). */
function at(bmp: Uint8Array, w: number, x: number, y: number): [number, number, number, number] {
  const i = px(bmp, w, x, y)
  return [bmp[i], bmp[i + 1], bmp[i + 2], bmp[i + 3]]
}

const close = (a: number[], b: number[], tol = COLOR_TOLERANCE) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol

/** Fond uni et opaque, commun aux quatre coins (fond blanc d'une icône de wiki) ; null sinon. */
export function solidBackground(bmp: Uint8Array, w: number, h: number): [number, number, number] | null {
  const corners = [at(bmp, w, 0, 0), at(bmp, w, w - 1, 0), at(bmp, w, 0, h - 1), at(bmp, w, w - 1, h - 1)]
  if (corners.some((c) => c[3] < 250) || !corners.every((c) => close(c, corners[0], 10))) return null
  return [corners[0][0], corners[0][1], corners[0][2]]
}

export function hasTransparency(bmp: Uint8Array): boolean {
  for (let i = 3; i < bmp.length; i += 4) if (bmp[i] < 250) return true
  return false
}

/**
 * Rend transparent le fond clair uni d'une icône (blanc ou presque) : l'icône se pose alors sur le fond de la
 * carte au lieu d'y faire un rectangle blanc. Seuls les fonds très clairs sont retirés (un fond sombre peut
 * faire partie du dessin). Renvoie vrai si le fond a été retiré.
 */
export function keyLightBackground(bmp: Uint8Array, w: number, h: number): boolean {
  const bg = solidBackground(bmp, w, h)
  if (!bg || Math.min(...bg) < 232) return false
  for (let i = 0; i < bmp.length; i += 4) {
    if (close([bmp[i], bmp[i + 1], bmp[i + 2]], bg, 18)) bmp[i] = bmp[i + 1] = bmp[i + 2] = bmp[i + 3] = 0
  }
  return true
}

/** Rectangle du contenu : sans les bords transparents ni le fond uni des quatre coins. */
export function contentBox(bmp: Uint8Array, w: number, h: number): Box {
  const bg = solidBackground(bmp, w, h)
  const isContent = (x: number, y: number) => {
    const c = at(bmp, w, x, y)
    if (c[3] < ALPHA_MIN) return false
    return !bg || !close(c, bg)
  }
  let top = 0
  let bottom = h - 1
  let left = 0
  let right = w - 1
  const rowEmpty = (y: number) => {
    for (let x = 0; x < w; x++) if (isContent(x, y)) return false
    return true
  }
  const colEmpty = (x: number) => {
    for (let y = top; y <= bottom; y++) if (isContent(x, y)) return false
    return true
  }
  while (top < bottom && rowEmpty(top)) top++
  while (bottom > top && rowEmpty(bottom)) bottom--
  while (left < right && colEmpty(left)) left++
  while (right > left && colEmpty(right)) right--
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

/** Couleur moyenne des pixels visibles (r, g, b), pour le fond des icônes. */
export function averageColor(bmp: Uint8Array): [number, number, number] {
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  for (let i = 0; i < bmp.length; i += 16) {
    const a = bmp[i + 3]
    if (a < ALPHA_MIN) continue
    // Prémultiplié : la couleur réelle est la valeur divisée par l'opacité.
    b += (bmp[i] * 255) / a
    g += (bmp[i + 1] * 255) / a
    r += (bmp[i + 2] * 255) / a
    n++
  }
  return n ? [r / n, g / n, b / n] : [90, 90, 110]
}

/** Recadrage d'une photo au carré : centré, ou décalé vers le haut. */
export function squareCrop(width: number, height: number, topBias = 0.5): Box {
  const side = Math.min(width, height)
  return { x: Math.round((width - side) / 2), y: Math.round((height - side) * (height > width ? topBias : 0.5)), width: side, height: side }
}

/** Taille d'une icône posée dans le carré, proportions gardées. */
export function iconSize(width: number, height: number, size = CARD_ART_SIZE, fill = ICON_FILL): { width: number; height: number } {
  const scale = (size * fill) / Math.max(width, height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Agrandissement sans lissage (pixel art) d'un facteur entier : chaque pixel devient un carré net. */
export function nearestScale(bmp: Uint8Array, w: number, h: number, factor: number): Uint8Array {
  const f = Math.max(1, Math.floor(factor))
  const out = new Uint8Array(w * f * h * f * 4)
  for (let y = 0; y < h * f; y++)
    for (let x = 0; x < w * f; x++) out.set(bmp.subarray(px(bmp, w, Math.floor(x / f), Math.floor(y / f)), px(bmp, w, Math.floor(x / f), Math.floor(y / f)) + 4), (y * w * f + x) * 4)
  return out
}

/**
 * Pose une icône (BGRA prémultiplié, `fw` × `fh`) au centre d'un carré opaque : dégradé radial de sa couleur
 * moyenne, assombrie, plus clair derrière l'icône. Renvoie le carré (BGRA).
 */
export function composeIcon(fg: Uint8Array, fw: number, fh: number, size = CARD_ART_SIZE): Uint8Array {
  const [r, g, b] = averageColor(fg)
  // Teinte de l'icône, assez sombre pour qu'elle ressorte, jamais grise.
  const tone = (v: number, k: number) => Math.round(Math.min(255, v * k + 14))
  const inner = [tone(b, 0.45), tone(g, 0.45), tone(r, 0.45)]
  const outer = [tone(b, 0.14), tone(g, 0.14), tone(r, 0.14)]
  const out = new Uint8Array(size * size * 4)
  const c = size / 2
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = Math.min(1, Math.hypot(x - c, y - c) / (size * 0.62))
      const i = (y * size + x) * 4
      out[i] = inner[0] + (outer[0] - inner[0]) * t
      out[i + 1] = inner[1] + (outer[1] - inner[1]) * t
      out[i + 2] = inner[2] + (outer[2] - inner[2]) * t
      out[i + 3] = 255
    }
  const ox = Math.floor((size - fw) / 2)
  const oy = Math.floor((size - fh) / 2)
  for (let y = 0; y < fh; y++)
    for (let x = 0; x < fw; x++) {
      const s = (y * fw + x) * 4
      const a = fg[s + 3] / 255
      if (!a) continue
      const d = ((oy + y) * size + ox + x) * 4
      // Prémultiplié : source + fond × (1 − opacité).
      for (let k = 0; k < 3; k++) out[d + k] = Math.min(255, fg[s + k] + out[d + k] * (1 - a))
    }
  return out
}
