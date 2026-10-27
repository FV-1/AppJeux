import { describe, expect, it } from 'vitest'
import { isAaaPc, isMajorPc, isMajorSwitch, matchesDiscoverFilter, pcSeries, switchSeries } from './discoverFilters'

describe('Switch franchises', () => {
  it('finds requested franchises, normalizes accents and does not treat every game as a major licence', () => {
    expect(switchSeries({ title: 'Pokémon Legends: Arceus' })).toEqual(['Pokémon'])
    expect(switchSeries({ title: 'LEGO Star Wars: The Skywalker Saga' })).toEqual(['LEGO', 'Star Wars'])
    expect(isMajorSwitch({ title: 'Super Mario Odyssey' })).toBe(true)
    expect(isMajorSwitch({ title: 'Tiny Puzzle' })).toBe(false)
    expect(matchesDiscoverFilter({ title: 'Mario', switchExclusive: false }, 'Exclusivités Switch', new Set())).toBe(false)
  })
})

describe('PC major licences and AAA selection', () => {
  it.each([
    'Grand Theft Auto V', 'Assassin’s Creed Shadows', 'Call of Duty: Black Ops Cold War',
    'Cyberpunk 2077', 'ELDEN RING', 'Baldur’s Gate III', 'Forza Horizon 5',
    'FINAL FANTASY VII REBIRTH', 'Marvel’s Spider-Man Remastered', 'Control Ultimate Edition',
    'Resident Evil 4 Remake', 'The Last of Us Part I', 'S.T.A.L.K.E.R. 2 Heart of Chornobyl'
  ])('recognizes the PC production %s without waiting for metadata', title => {
    expect(matchesDiscoverFilter({ title }, 'AAA', new Set())).toBe(true)
  })

  it('keeps popular independent series and LEGO in major licences without treating them as AAA', () => {
    for (const title of ['LEGO Star Wars The Skywalker Saga', 'Hollow Knight Silksong', 'Minecraft', 'Stardew Valley', 'Hades II']) {
      expect(isMajorPc({ title })).toBe(true)
      expect(isAaaPc({ title })).toBe(false)
    }
    expect(isMajorPc({ title: 'Tiny Puzzle' })).toBe(false)
    expect(isAaaPc({ title: 'Tiny Puzzle', genres: ['Action'] })).toBe(false)
  })

  it('uses both the catalogue and resolved names, keeps platforms separate and avoids misleading title fragments', () => {
    expect(pcSeries({ title: 'Unknown download', name: 'Assassin’s Creed® Valhalla' })).toEqual(['Assassin’s Creed'])
    expect(pcSeries({ title: 'Forza Horizon 5' })).toEqual(['Forza'])
    expect(pcSeries({ title: 'Mini Metro' })).toEqual([])
    expect(pcSeries({ title: 'Portal Knights' })).toEqual([])
    expect(pcSeries({ title: 'Border Control Simulator' })).toEqual([])
    expect(matchesDiscoverFilter({ title: 'Grand Theft Auto V' }, 'Grandes licences', new Set())).toBe(true)
    expect(matchesDiscoverFilter({ title: 'Super Mario Odyssey', system: 'switch' }, 'Grandes licences', new Set())).toBe(true)
    expect(matchesDiscoverFilter({ title: 'The Elder Scrolls V Skyrim', system: 'switch' }, 'AAA', new Set())).toBe(false)
    expect(pcSeries({ title: 'Super Mario Odyssey', system: 'switch' })).toEqual([])
  })

  it.each(['Hitman GO: Definitive Edition', 'Assassin’s Creed Chronicles: China', 'Dead Island Retro Revenge', 'Fallout Shelter'])('does not label a smaller spin-off AAA just because of its franchise: %s', title => {
    expect(isMajorPc({ title })).toBe(true)
    expect(isAaaPc({ title })).toBe(false)
  })
})
