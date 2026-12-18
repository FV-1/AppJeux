import { describe, expect, it } from 'vitest'
import { bannerLine } from './description'

describe('Phrase de la bannière', () => {
  it('garde la première phrase, sans parenthèses ni « stylisé »', () => {
    expect(
      bannerLine(
        'Valorant (« Vaillant »), stylisé VALORANT, est un jeu vidéo de tir à la première personne (FPS) développé par Riot Games. Il est sorti le 2 juin 2020.'
      )
    ).toBe('Valorant est un jeu vidéo de tir à la première personne développé par Riot Games.')
  })

  it('laisse une accroche courte telle quelle et coupe une phrase trop longue à un mot', () => {
    expect(bannerLine('Un jeu de tir tactique gratuit de Riot Games : deux équipes de cinq s\'affrontent.')).toBe(
      'Un jeu de tir tactique gratuit de Riot Games : deux équipes de cinq s\'affrontent.'
    )
    expect(bannerLine('Court. Puis une deuxième phrase.')).toBe('Court. Puis une deuxième phrase.')
    const long = bannerLine('Mot '.repeat(80).trim() + '.')
    expect(long.length).toBeLessThanOrEqual(221)
    expect(long.endsWith('Mot…')).toBe(true)
    expect(bannerLine(undefined)).toBe('')
  })
})
