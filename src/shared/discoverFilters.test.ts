import { describe, expect, it } from 'vitest'
import { isMajorSwitch, matchesDiscoverFilter, switchSeries } from './discoverFilters'

describe('Switch franchises', () => {
  it('finds requested franchises, normalizes accents and does not treat every game as a major licence', () => {
    expect(switchSeries({ title: 'Pokémon Legends: Arceus' })).toEqual(['Pokémon'])
    expect(switchSeries({ title: 'LEGO Star Wars: The Skywalker Saga' })).toEqual(['LEGO', 'Star Wars'])
    expect(isMajorSwitch({ title: 'Super Mario Odyssey' })).toBe(true)
    expect(isMajorSwitch({ title: 'Tiny Puzzle' })).toBe(false)
    expect(matchesDiscoverFilter({ title: 'Mario', switchExclusive: false }, 'Exclusivités Switch', new Set())).toBe(false)
  })
})
