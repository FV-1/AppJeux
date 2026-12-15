/**
 * Vignettes des jaquettes. Une jaquette est stockée en 600 px de large (900 de haut) mais s'affiche
 * souvent sur 150 à 250 px : Chromium décode alors 3 à 6 fois trop de pixels, ce qui fait saccader le
 * défilement des grilles. Le processus principal sert donc des copies réduites (appjeux://vignette, voir
 * main/thumbs.ts) et l'image choisit elle-même la plus petite qui reste nette (srcset + sizes).
 *
 * `sizes` est une largeur fixe et non « auto » : React construit l'image hors de la page avant de l'insérer,
 * Chromium ne peut alors pas la mesurer et charge la plus grande des images proposées.
 */

/** Largeurs servies, en pixels physiques. */
export const THUMB_WIDTHS = [240, 320, 480] as const

/** Largeur d'affichage par défaut d'une jaquette (grilles et rangées du mode bureau), pour l'attribut `sizes`. */
export const COVER_SIZES = '240px'
/** Jaquettes plus grandes : mode manette, grandes vignettes de la bibliothèque. */
export const LARGE_COVER_SIZES = '320px'

/** Largeur déclarée pour l'original dans le srcset (largeur maximale d'une jaquette en cache). */
export const ORIGINAL_WIDTH = 600

export const thumbUrl = (src: string, width: number) => `appjeux://vignette/${width}?src=${encodeURIComponent(src)}`

/** Image fixe que l'on peut réduire : JPEG ou PNG, en cache local ou en https. Les GIF et WebP, souvent animés, restent tels quels. */
export const canThumb = (src: string) => /^(appjeux:\/\/img\/|https:\/\/)/.test(src) && /\.(jpe?g|png)(?:[?#]|$)/i.test(src)

/** srcset d'une jaquette : les vignettes, puis l'original. Undefined si l'image ne se réduit pas. */
export function coverSrcSet(src: string | undefined): string | undefined {
  if (!src || !canThumb(src)) return undefined
  // Une virgule ou une espace couperait la liste : l'adresse d'origine est échappée.
  const original = src.replace(/,/g, '%2C').replace(/ /g, '%20')
  return [...THUMB_WIDTHS.map((w) => `${thumbUrl(src, w)} ${w}w`), `${original} ${ORIGINAL_WIDTH}w`].join(', ')
}

/** Adresse d'origine et largeur demandées par une adresse appjeux://vignette, ou null si elle est invalide. */
export function parseThumbUrl(url: string): { src: string; width: number } | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  const width = Number(u.pathname.replace(/^\//, ''))
  const src = u.searchParams.get('src')
  if (u.host !== 'vignette' || !src || !(THUMB_WIDTHS as readonly number[]).includes(width) || !canThumb(src)) return null
  return { src, width }
}
