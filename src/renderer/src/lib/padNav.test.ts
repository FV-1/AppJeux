import { describe, expect, it } from 'vitest'
import { cycle, hexRgb, nudge } from './padNav'

describe('Navigation du mode manette', () => {
  it('fait tourner une liste dans les deux sens, depuis le début si la valeur est inconnue', () => {
    expect(cycle(['a', 'b', 'c'], 'c', 1)).toBe('a')
    expect(cycle(['a', 'b', 'c'], 'a', -1)).toBe('c')
    expect(cycle(['a', 'b', 'c'], 'z', 1)).toBe('b')
  })

  it('cale une valeur sur le cran le plus proche, sans dépasser les bornes', () => {
    expect(nudge([0.15, 0.25, 0.5], 0.3, 0)).toBe(0.25)
    expect(nudge([0.15, 0.25, 0.5], 0.3, 1)).toBe(0.5)
    expect(nudge([0.15, 0.25, 0.5], 0.5, 1)).toBe(0.5)
  })

  it('lit une couleur hexadécimale, avec l’accent par défaut si elle est illisible', () => {
    expect(hexRgb('#FF8000')).toEqual([255, 128, 0])
    expect(hexRgb('n/a')).toEqual([0x6b, 0x4e, 0xff])
  })
})
