// Calculs de couleur purs (sans Electron), partagés et testables.

// OKLab : distances proches de la perception humaine.

const lin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

export function oklab(r: number, g: number, b: number): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b)
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}

export function hexToOklab(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return oklab((n >> 16) & 255, (n >> 8) & 255, n & 255)
}

/**
 * Part de l'image proche de la couleur visée (0 à 1). Chaque pixel compte selon sa distance à la
 * couleur ; la teinte et la saturation pèsent plus que la luminosité, pour qu'un rouge sombre
 * reste « rouge ».
 */
export function colorScore(samples: number[], target: [number, number, number]): number {
  const [tL, tA, tB] = target
  const neutralTarget = Math.hypot(tA, tB) < 0.04 // noir, blanc, gris : la luminosité compte alors pleinement
  const wL = neutralTarget ? 1 : 0.45
  let sum = 0
  const n = samples.length / 3
  for (let i = 0; i < samples.length; i += 3) {
    const dL = (samples[i] / 1000 - tL) * wL
    const dA = samples[i + 1] / 1000 - tA
    const dB = samples[i + 2] / 1000 - tB
    const d = Math.sqrt(dL * dL + dA * dA + dB * dB)
    sum += Math.exp(-((d / 0.11) ** 2))
  }
  return sum / n
}


/* ---------- Contraste WCAG ---------- */

/** Luminance relative d'une couleur hexadécimale (#rrggbb), selon les WCAG. */
export function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/** Rapport de contraste WCAG entre deux couleurs (1 à 21). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** Couleur de texte la plus lisible sur un fond : blanc, ou le noir de l'interface. */
export function readableOn(background: string, light = '#ffffff', dark = '#0b0d12'): string {
  return contrast(light, background) >= contrast(dark, background) ? light : dark
}

/** Anciennes couleurs d'accent trop peu contrastées avec du texte blanc (WCAG 1.4.3), et leur remplaçante. */
export const ACCENT_MIGRATIONS: Record<string, string> = { '#2f6bff': '#2563EB', '#0891b2': '#0E7490' }
