import { describe, expect, it } from 'vitest'
import { metacriticSlug, parseMetascore } from './metacritic'

describe('Metacritic', () => {
  it('builds the page address from the game name', () => {
    expect(metacriticSlug('1666: Amsterdam')).toBe('1666-amsterdam')
    expect(metacriticSlug("Baldur's Gate 3")).toBe('baldurs-gate-3')
    expect(metacriticSlug('Ori and the Will of the Wisps')).toBe('ori-and-the-will-of-the-wisps')
    expect(metacriticSlug('Pokémon Légendes : Z-A')).toBe('pokemon-legendes-z-a')
    expect(metacriticSlug('Ratchet & Clank')).toBe('ratchet-and-clank')
  })

  it('reads the Metascore from the structured data, and nothing on a page without a score', () => {
    const page = '<script type="application/ld+json">{"name":"Hollow Knight","aggregateRating":{"@type":"AggregateRating","name":"Metascore","bestRating":100,"worstRating":0,"ratingValue":90,"reviewCount":30}}</script>'
    expect(parseMetascore(page)).toBe(90)
    expect(parseMetascore('<script type="application/ld+json">{"name":"1666: Amsterdam"}</script>')).toBeNull()
  })
})
