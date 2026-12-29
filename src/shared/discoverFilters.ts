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
  ['EA Sports', /\bea sports\b|\bfifa\b|\bnba 2k\d*\b/]
]
const NINTENDO = new Set(['Mario', 'Zelda', 'Pokémon', 'Donkey Kong', 'Kirby', 'Metroid', 'Animal Crossing', 'Splatoon', 'Smash Bros.', 'Fire Emblem', 'Xenoblade', 'Pikmin'])
/**
 * Résultat mémorisé par titre : les licences d'un jeu ne dépendent que de ses noms, et Découvrir les redemande
 * pour chaque compteur de filtre et à chaque tri (des centaines d'expressions régulières × ~850 jeux par affichage).
 */
function cached<T>(fn: (item: DiscoverItem) => T): (item: DiscoverItem) => T {
  const memo = new Map<string, T>()
  return (item) => {
    const key = `${item.system ?? ''}\u0000${item.title}\u0000${item.name ?? ''}`
    if (memo.has(key)) return memo.get(key)!
    const value = fn(item)
    memo.set(key, value)
    return value
  }
}

export const switchSeries = cached((item: DiscoverItem): string[] => {
  const text = `${item.title} ${item.name ?? ''}`.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return SERIES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
})
export const isMajorSwitch = (item: DiscoverItem) => switchSeries(item).length > 0
export const isNintendoSeries = (item: DiscoverItem) => switchSeries(item).some(name => NINTENDO.has(name))

/** Sélection de licences PC, indépendante des licences propres à Nintendo. */
const PC_SERIES: [string, RegExp][] = [
  ...SERIES.filter(([name]) => !NINTENDO.has(name)),
  ['Grand Theft Auto', /\bgrand theft auto\b|\bgta\b/], ['Red Dead', /\bred dead\b/],
  ['Call of Duty', /\bcall of duty\b/], ['Battlefield', /\bbattlefield\b/],
  ['Cyberpunk', /\bcyberpunk\b/], ['Elden Ring', /\belden ring\b/], ['Sekiro', /\bsekiro\b/],
  ['God of War', /\bgod of war\b/], ['The Last of Us', /\bthe last of us\b/],
  ['Uncharted', /\buncharted\b/], ['Horizon', /\bhorizon (?:zero dawn|forbidden west)\b/],
  ['Ghost of Tsushima', /\bghost of tsushima\b/], ['Death Stranding', /\bdeath stranding\b/],
  ['Spider-Man', /\bspider ?man\b/], ['Halo', /\bhalo\b/], ['Forza', /\bforza\b/],
  ['Fallout', /\bfallout\b/], ['Starfield', /\bstarfield\b/], ['Far Cry', /\bfar cry\b/],
  ['Watch Dogs', /\bwatch dogs\b/], ['Splinter Cell', /\bsplinter cell\b/],
  ['Ghost Recon', /\bghost recon\b/], ['Rainbow Six', /\brainbow six\b/],
  ['Mass Effect', /\bmass effect\b/], ['Dragon Age', /\bdragon age\b/],
  ['Baldur’s Gate', /\bbaldurs gate\b/], ['Kingdom Come', /\bkingdom come\b/],
  ['Diablo', /\bdiablo\b/], ['Warcraft', /\bwarcraft\b/], ['StarCraft', /\bstarcraft\b/],
  ['Mafia', /\bmafia\b/], ['Hitman', /\bhitman\b/], ['Metal Gear', /\bmetal gear\b/],
  ['Silent Hill', /\bsilent hill\b/], ['Dead Space', /\bdead space\b/],
  ['Dying Light', /\bdying light\b/], ['Dead Island', /\bdead island\b/],
  ['Dead Rising', /\bdead rising\b/], ['Metro', /\bmetro (?:2033|last light|exodus|awakening)\b/],
  ['Alan Wake', /\balan wakes?\b/], ['Control', /^control(?: resonant)?\b/],
  ['Days Gone', /\bdays gone\b/],
  ['Indiana Jones', /\bindiana jones\b/], ['Black Myth', /\bblack myth\b/],
  ['Nioh', /\bnioh\b/], ['Tekken', /\btekken\b/], ['Kingdom Hearts', /\bkingdom hearts\b/],
  ['Need for Speed', /\bneed for speed\b/], ['F1', /\bf1 \d{2}\b/], ['WWE 2K', /\bwwe 2k\d+\b/],
  ['The Sims', /\b(?:the|les) sims\b/], ['Microsoft Flight Simulator', /\bmicrosoft flight simulator\b/],
  ['Half-Life', /\bhalf life\b/], ['Portal', /^portal(?: 2)?$/], ['Left 4 Dead', /\bleft 4 dead\b/],
  ['Payday', /\bpayday\b/], ['Saints Row', /\bsaints row\b/], ['Just Cause', /\bjust cause\b/],
  ['Minecraft', /\bminecraft\b/], ['Hollow Knight', /\bhollow knight\b/], ['Hades', /\bhades\b/],
  ['Stardew Valley', /\bstardew valley\b/], ['Terraria', /\bterraria\b/], ['Cuphead', /\bcuphead\b/],
  ['Undertale / Deltarune', /\bundertale\b|\bdeltarune\b/], ['Five Nights at Freddy’s', /\bfive nights at freddys\b/],
  ['The Forest', /\b(?:the forest|sons of the forest)\b/], ['Subnautica', /\bsubnautica\b/]
]

const pcTitles = cached((item: DiscoverItem) => [item.name, item.title].filter((title): title is string => !!title).map(title => title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()))
export const pcSeries = cached((item: DiscoverItem): string[] => {
  if (item.system) return []
  const titles = pcTitles(item)
  return PC_SERIES.filter(([, pattern]) => titles.some(title => pattern.test(title))).map(([name]) => name)
})
export const isMajorPc = (item: DiscoverItem) => pcSeries(item).length > 0

/** Sélection éditoriale : ni la popularité, ni l'éditeur, ni le poids ne suffisent à classer un jeu AAA. */
const PC_AAA = [
  /^(?:grand theft auto|gta|red dead redemption|call of duty|battlefield)\b/,
  /^(?:cyberpunk 2077|elden ring|sekiro|dark souls)\b/,
  /^(?:god of war|the last of us|uncharted|horizon (?:zero dawn|forbidden west)|ghost of tsushima|death stranding|days gone)\b/,
  /^(?:marvels )?spider ?man\b/, /^(?:halo|forza (?:horizon|motorsport))\b/,
  /^(?:fallout|(?:the )?elder scrolls|skyrim|starfield|(?:the )?witcher)\b/,
  /^(?:assassins creed|far cry|watch dogs|(?:tom clancys )?(?:splinter cell|ghost recon|rainbow six))\b/,
  /^(?:mass effect|dragon age|baldurs gate (?:3|iii)|kingdom come deliverance)\b/,
  /^(?:diablo|(?:world of )?warcraft|starcraft)\b/,
  /^(?:batman arkham|gotham knights|hogwarts legacy|mad max|mafia|hitman|metal gear solid)\b/,
  /^(?:resident evil|silent hill (?:2|f)|dead space|dying light|dead island|dead rising)\b/,
  /^(?:metro (?:2033|last light|exodus)|alan wakes?|control|quantum break)\b/,
  /^(?:final fantasy (?:vii|7|xv|15|xvi|16)|monster hunter (?:world|wilds)|kingdom hearts|nier|nioh)\b/,
  /^(?:doom|wolfenstein|bioshock|borderlands|tomb raider|rise of the tomb raider|shadow of the tomb raider)\b/,
  /^(?:star wars (?:jedi|battlefront|outlaws|squadrons)|indiana jones|avatar frontiers of pandora|black myth wukong)\b/,
  /^(?:mortal kombat|street fighter|tekken|dragon ball (?:sparking zero|z kakarot|fighterz))\b/,
  /^(?:need for speed|f1 \d{2}|(?:ea sports )?(?:fc|fifa) \d{2}|nba 2k\d+|wwe 2k\d+|microsoft flight simulator)\b/,
  /^(?:saints row|just cause|the evil within|sleeping dogs|detroit become human|beyond two souls|until dawn)\b/,
  /^(?:s t a l k e r 2|stalker 2|warhammer 40 ?000 space marine 2|stellar blade|pragmata|crimson desert)\b/
]
const PC_AAA_SPINOFFS = /\b(?:chronicles|go|retro revenge|umbrella corps|resistance|re verse|fallout shelter|elder scrolls legends|witcher (?:adventure|monster slayer)|halo spartan|call of duty mobile)\b/
export const isAaaPc = cached((item: DiscoverItem): boolean => {
  if (item.system) return false
  const titles = pcTitles(item)
  return !titles.some(title => PC_AAA_SPINOFFS.test(title)) && titles.some(title => PC_AAA.some(pattern => pattern.test(title)))
})
export const isMajorDiscover = (item: DiscoverItem) => item.system === 'switch' ? isMajorSwitch(item) : isMajorPc(item)
export const SWITCH_FILTERS = ['Tous', 'Grandes licences', 'Exclusivités Switch', 'Nintendo', 'LEGO', 'Mario', 'Zelda', 'Pokémon'] as const
export const PC_FILTERS = ['Tous', 'Grandes licences', 'AAA', 'VR', 'Liste de souhaits', 'À venir', 'Pas sur Steam'] as const
export function matchesDiscoverFilter(item: DiscoverItem, filter: string, wishlist: Set<number>): boolean {
  switch (filter) {
    case 'Tous': return true
    case 'Grandes licences': return isMajorDiscover(item)
    case 'AAA': return isAaaPc(item)
    case 'Exclusivités Switch': return item.switchExclusive === true
    case 'Nintendo': return isNintendoSeries(item)
    case 'Liste de souhaits': return !!item.appId && wishlist.has(item.appId)
    case 'VR': return !!item.vr
    case 'À venir': return !!item.comingSoon
    case 'Pas sur Steam': return !!(item.notFound || item.delisted)
    default: return (item.system === 'switch' ? switchSeries(item) : pcSeries(item)).includes(filter)
  }
}
