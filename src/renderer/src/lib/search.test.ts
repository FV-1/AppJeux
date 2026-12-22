import { describe, expect, it } from 'vitest'
import { smartFilter } from './search'

const names = [
  'Grand Theft Auto V Enhanced', 'Grand Theft Auto IV', 'Red Dead Redemption 2', 'Call of Duty®: Black Ops III', 'Call of Duty®: Black Ops II', 'The Legend of Zelda: Breath of the Wild',
  'Assassin’s Creed Valhalla', 'Assassin’s Creed 2', 'Baldur’s Gate 3', 'Hollow Knight', 'Cyberpunk 2077', 'VALORANT', 'DREDGE', 'Marvel’s Spider-Man', 'Pokémon Violet', 'Raft', 'Minecraft',
  'Battlefield 4', 'Battlefield 6', 'Tom Clancy’s Rainbow Six Siege', 'The Witcher 3: Wild Hunt', 'Counter-Strike 2', 'Clair Obscur: Expedition 33', 'Doom Eternal', 'Donut County'
]
const find = (q: string) => smartFilter(names, q, (n) => [n])

describe('Recherche tolérante', () => {
  it.each([
    ['gta', ['Grand Theft Auto V Enhanced', 'Grand Theft Auto IV']],
    ['gta5', ['Grand Theft Auto V Enhanced']],
    ['GTA V', ['Grand Theft Auto V Enhanced']],
    ['gta 4', ['Grand Theft Auto IV']],
    ['rdr2', ['Red Dead Redemption 2']],
    ['cod bo3', ['Call of Duty®: Black Ops III']],
    ['bo2', ['Call of Duty®: Black Ops II']],
    ['botw', ['The Legend of Zelda: Breath of the Wild']],
    ['ds', []],
    ['hk', ['Hollow Knight']],
    ['ac2', ['Assassin’s Creed 2']],
    ['bg3', ['Baldur’s Gate 3']],
    ['cs2', ['Counter-Strike 2']],
    ['e33', ['Clair Obscur: Expedition 33']],
    ['r6', ['Tom Clancy’s Rainbow Six Siege']]
  ])('sigle « %s »', (q, expected) => expect(find(q)).toEqual(expected))

  it.each([
    ['valornt', 'VALORANT'],
    ['valroant', 'VALORANT'],
    ['dregde', 'DREDGE'],
    ['cybrepunk', 'Cyberpunk 2077'],
    ['holow knigt', 'Hollow Knight'],
    ['holowknight', 'Hollow Knight'],
    ['the wicher 3', 'The Witcher 3: Wild Hunt'],
    ['pokemmon', 'Pokémon Violet'],
    ['doon', 'Doom Eternal'],
    ['asasins creed valhala', 'Assassin’s Creed Valhalla']
  ])('faute « %s »', (q, expected) => expect(find(q)).toEqual([expected]))

  it('mots collés, sans accents ni apostrophe', () => {
    expect(find('spiderman')).toEqual(['Marvel’s Spider-Man'])
    expect(find('assassins creed 2')).toEqual(['Assassin’s Creed 2'])
    expect(find('pokemon')).toEqual(['Pokémon Violet'])
  })
  it('un vrai résultat écarte les approximations, et un nombre faux ne trouve pas un autre épisode', () => {
    expect(find('raft')).toEqual(['Raft', 'Minecraft'])
    expect(find('battlefield 5')).toEqual([])
    expect(find('battlefield5')).toEqual([])
    expect(find('gta6')).toEqual([])
  })
  it('sans rapport : rien ; recherche vide : tout', () => {
    expect(find('zzzzqq')).toEqual([])
    expect(find('!!')).toEqual([])
    expect(find(' ')).toHaveLength(names.length)
  })
})
