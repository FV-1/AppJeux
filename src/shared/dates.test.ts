import { describe, expect, it } from 'vitest'
import { formatReleaseDate, parseReleaseDate, releaseKey } from './dates'

describe('dates de sortie', () => {
  it('reconnaît les formats de Steam, d’IGDB et l’année seule', () => {
    expect(parseReleaseDate('3 aout 2020')).toBe('2020-08-03')
    expect(parseReleaseDate('6 oct. 2014')).toBe('2014-10-06')
    expect(parseReleaseDate('25 janv. 2018')).toBe('2018-01-25')
    expect(parseReleaseDate('20 févr. 2023')).toBe('2023-02-20')
    expect(parseReleaseDate('1er mai 2026')).toBe('2026-05-01')
    expect(parseReleaseDate('Aug 3, 2020')).toBe('2020-08-03')
    expect(parseReleaseDate('2019')).toBe('2019')
    expect(parseReleaseDate('2021-09-15')).toBe('2021-09-15')
    expect(parseReleaseDate('Bientôt')).toBeUndefined()
  })

  it('affiche toutes les dates de la même façon', () => {
    expect(formatReleaseDate('3 aout 2020')).toBe('3 août 2020')
    expect(formatReleaseDate('sept. 2021')).toBe('septembre 2021')
    expect(formatReleaseDate('2019')).toBe('2019')
    expect(formatReleaseDate('T3 2026')).toBe('T3 2026')
  })

  it('trie du plus ancien au plus récent', () => {
    expect(releaseKey('6 oct. 2014')).toBeLessThan(releaseKey('3 aout 2020'))
    expect(releaseKey('2020')).toBeLessThan(releaseKey('3 aout 2020'))
    expect(releaseKey(undefined)).toBe(0)
  })
})
