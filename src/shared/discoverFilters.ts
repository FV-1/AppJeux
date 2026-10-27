import type { DiscoverItem } from './types'

const SERIES: [string, RegExp][] = [
  ['Mario', /\bmario\b|\bluigi\b|\byoshi\b|\btoad\b|\bpeach\b/],
  ['Zelda', /\bzelda\b|\bhyrule\b/], ['Pokémon', /\bpokemon\b/], ['LEGO', /\blego\b/],
  ['Donkey Kong', /\bdonkey kong\b/], ['Kirby', /\bkirby\b/], ['Metroid', /\bmetroid\b/],
  ['Animal Crossing', /\banimal crossing\b/], ['Splatoon', /\bsplatoon\b/], ['Smash Bros.', /\bsmash bros\b/],
  ['Fire Emblem', /\bfire emblem\b/], ['Xenoblade', /\bxenoblade\b/], ['Pikmin', /\bpikmin\b/],
  ['Bayonetta', /\bbayonetta\b/], ['Sonic', /\bsonic\b/], ['Monster Hunter', /\bmonster hunter\b/],
  ['Dragon Quest', /\bdragon quest\b/], ['Final Fantasy', /\bfinal fantasy\b/], ['Persona', /\bpersona\b/],
  ['Shin Megami Tensei', /\bshin megami tensei\b/], ['Resident Evil', /\bresident evil\b/],
  ['Assassin’s Creed', /\bassassin.?s creed\b/], ['The Witcher', /\bwitcher\b/], ['The Elder Scrolls', /\bskyrim\b|\belder scrolls\b/],
  ['Dragon Ball', /\bdragon ball\b/], ['Naruto', /\bnaruto\b/], ['One Piece', /\bone piece\b/],
  ['Star Wars', /\bstar wars\b/], ['Harry Potter', /\bharry potter\b|\bhogwarts\b/],
  ['Disney', /\bdisney\b/], ['Marvel', /\bmarvel\b/], ['Batman', /\bbatman\b/],
  ['Crash Bandicoot', /\bcrash bandicoot\b|\bcrash team racing\b/], ['Spyro', /\bspyro\b/],
  ['Mortal Kombat', /\bmortal kombat\b/], ['Street Fighter', /\bstreet fighter\b/], ['Tomb Raider', /\btomb raider\b/],
  ['DOOM', /\bdoom\b/], ['Borderlands', /\bborderlands\b/], ['BioShock', /\bbioshock\b/],
  ['NieR', /\bnier\b/], ['Dark Souls', /\bdark souls\b/], ['Civilization', /\bcivilization\b/],
  ['EA Sports', /\bea sports\b|\bfifa\b|\bnba 2k\b/]
]
const NINTENDO = new Set(['Mario', 'Zelda', 'Pokémon', 'Donkey Kong', 'Kirby', 'Metroid', 'Animal Crossing', 'Splatoon', 'Smash Bros.', 'Fire Emblem', 'Xenoblade', 'Pikmin'])
export function switchSeries(item: DiscoverItem): string[] {
  const text = `${item.title} ${item.name ?? ''}`.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return SERIES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
}
export const isMajorSwitch = (item: DiscoverItem) => switchSeries(item).length > 0
export const isNintendoSeries = (item: DiscoverItem) => switchSeries(item).some(name => NINTENDO.has(name))
export const SWITCH_FILTERS = ['Tous', 'Grandes licences', 'Exclusivités Switch', 'Nintendo', 'LEGO', 'Mario', 'Zelda', 'Pokémon'] as const
export const PC_FILTERS = ['Tous', 'Liste de souhaits', 'À venir', 'Pas sur Steam'] as const
export function matchesDiscoverFilter(item: DiscoverItem, filter: string, wishlist: Set<number>): boolean {
  switch (filter) {
    case 'Tous': return true
    case 'Grandes licences': return isMajorSwitch(item)
    case 'Exclusivités Switch': return item.switchExclusive === true
    case 'Nintendo': return isNintendoSeries(item)
    case 'Liste de souhaits': return !!item.appId && wishlist.has(item.appId)
    case 'À venir': return !!item.comingSoon
    case 'Pas sur Steam': return !!(item.notFound || item.delisted)
    default: return switchSeries(item).includes(filter)
  }
}
