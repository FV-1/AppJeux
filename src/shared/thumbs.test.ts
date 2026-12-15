import { describe, expect, it } from 'vitest'
import { canThumb, coverSrcSet, parseThumbUrl, thumbUrl } from './thumbs'

describe('vignettes des jaquettes', () => {
  it('ne réduit que les images fixes, locales ou en https', () => {
    expect(canThumb('appjeux://img/abc/jaquette-1-o.jpg')).toBe(true)
    expect(canThumb('https://cdn.akamai.steamstatic.com/steam/apps/1/library_600x900.jpg?t=12')).toBe(true)
    expect(canThumb('https://cdn2.steamgriddb.com/grid/anim.webp')).toBe(false)
    expect(canThumb('appjeux://img/abc/jaquette-anim.gif')).toBe(false)
    expect(canThumb('http://exemple.fr/a.jpg')).toBe(false)
    expect(canThumb('file:///C:/a.jpg')).toBe(false)
  })

  it('propose les vignettes puis l’original dans le srcset', () => {
    const set = coverSrcSet('appjeux://img/abc/jaquette 1.jpg')!
    expect(set.split(', ')).toHaveLength(4)
    expect(set).toContain('appjeux://vignette/240?src=appjeux%3A%2F%2Fimg%2Fabc%2Fjaquette%201.jpg 240w')
    expect(set.endsWith('appjeux://img/abc/jaquette%201.jpg 600w')).toBe(true)
    expect(coverSrcSet('https://exemple.fr/a.webp')).toBeUndefined()
    expect(coverSrcSet(undefined)).toBeUndefined()
  })

  it('relit une adresse de vignette et refuse les autres', () => {
    const src = 'https://exemple.fr/a.png'
    expect(parseThumbUrl(thumbUrl(src, 320))).toEqual({ src, width: 320 })
    expect(parseThumbUrl(thumbUrl(src, 999))).toBeNull()
    expect(parseThumbUrl(thumbUrl('file:///C:/Windows/a.png', 240))).toBeNull()
    expect(parseThumbUrl('appjeux://img/240?src=' + encodeURIComponent(src))).toBeNull()
  })
})
