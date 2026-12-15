import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { SERIES_VERSION, type CardSeries } from '@shared/cards'
import { assembleSeries, mergeSeries, rankByImportance, SERIES_MAX } from './cardSeries'
import { normalizeWiki, wikiSlugs } from './fandom'
import { claimDaily, craftCard, gameKey, newCardsData, openPack, pauseCards, playedSince, progressSec, reconcileCards, recycleDuplicates, resumeCards, takePack } from './cards'

const H = 3_600_000
const game = (id: string, patch: Partial<Game> = {}): Game =>
  ({ id, folder: `C:\\Jeux\\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [], ...patch }) as Game

const series = (gameId: string, kinds: CardSeries['cards'][number]['kind'][]): CardSeries => ({
  gameId,
  title: gameId,
  createdAt: 0,
  cards: kinds.map((kind, i) => ({ id: `${gameId}:${kind}:${i}`, kind, name: kind, n: i + 1 }))
})

/** Hasard rejoué depuis une liste (puis 0.5). */
const seq = (...values: number[]) => () => values.shift() ?? 0.5

describe('Boosters gagnés', () => {
  it('un Booster du jeu par heure jouée depuis l’activation, minutes cumulées sur plusieurs Sessions', () => {
    const c = newCardsData(10 * H)
    const g = game('a', { sessions: [{ start: 0, end: 11 * H }, { start: 12 * H, end: 12 * H + 40 * 60_000 }, { start: 13 * H, end: 13 * H + 30 * 60_000 }] })
    // 1 h avant l'activation ne compte pas : 1 h + 40 min + 30 min = 2 h 10.
    expect(playedSince(g, c.enabledAt)).toBe(2 * 3600 + 10 * 60)
    reconcileCards(c, [g], 0)
    expect(c.packs.map((p) => p.gameId)).toEqual(['a', 'a'])
    expect(progressSec(c, g)).toBe(600)
  })

  it('les parties lancées hors d’AppJeux (journaux Riot) ne rapportent pas de Booster', () => {
    const c = newCardsData(0)
    const g = game('a', { sessions: [{ start: 0, end: H }, { start: 2 * H, end: 30 * H, source: 'riot' }] })
    expect(playedSince(g, c.enabledAt)).toBe(3600)
    reconcileCards(c, [g], 0)
    expect(c.packs.filter((p) => p.reason === 'playtime')).toHaveLength(1)
  })

  it('ne redonne rien quand le calcul est refait', () => {
    const c = newCardsData(0)
    const g = game('a', { sessions: [{ start: 0, end: 3 * H }], addedAt: 5, finished: true, finishedAt: 5 })
    expect(reconcileCards(c, [g], 0)).toBe(true)
    const n = c.packs.length
    expect(reconcileCards(c, [g], 0)).toBe(false)
    expect(c.packs.length).toBe(n)
  })

  it('jalons : nouveau jeu, jeu terminé, 10 h puis 50 h, une seule fois même après retrait et réajout', () => {
    const c = newCardsData(100)
    const g = game('a', { addedAt: 200, finished: true, finishedAt: 300, sessions: [{ start: 1000, end: 1000 + 50 * H }] })
    reconcileCards(c, [g], 0)
    const general = c.packs.filter((p) => !p.gameId).map((p) => p.reason)
    expect(general.sort()).toEqual(['added', 'finished', 'hours', 'hours'])
    // Retiré puis rajouté : nouvel identifiant, même dossier.
    const again = { ...g, id: 'b', sessions: [] }
    c.packs = []
    reconcileCards(c, [again], 0)
    expect(c.packs).toEqual([])
  })

  it('jeux déjà là avant l’activation : ni ajout ni fin récompensés', () => {
    const c = newCardsData(1000)
    reconcileCards(c, [game('a', { addedAt: 10, finished: true, finishedAt: 20 })], 0)
    expect(c.packs).toEqual([])
  })

  it('Série complète : deux Boosters généraux, et les heures suivantes donnent des Boosters généraux', () => {
    const c = newCardsData(1)
    c.series.a = series('a', ['scene'])
    c.owned['a:scene:0'] = { n: 1, h: 0, firstAt: 0 }
    reconcileCards(c, [game('a', { sessions: [{ start: 1, end: H + 1 }] })], 0)
    expect(c.packs.map((p) => [p.reason, p.gameId])).toEqual([
      ['playtime', undefined],
      ['complete', undefined],
      ['complete', undefined]
    ])
  })

  it('Booster du jour : un par jour, sans cumul des jours manqués', () => {
    const c = newCardsData(0)
    const day = new Date(2026, 10, 1, 9).getTime()
    expect(claimDaily(c, day)).toBe(true)
    expect(claimDaily(c, day + H)).toBe(false)
    expect(claimDaily(c, day + 5 * 24 * H)).toBe(true)
    expect(c.packs.length).toBe(2)
  })

  it('identité d’un jeu : Plateforme, jeu émulé ou dossier', () => {
    expect(gameKey(game('a', { platform: 'steam', platformId: '42' }))).toBe('steam:42')
    expect(gameKey(game('a', { emulation: { system: 'switch', emulatorId: 'eden', file: 'C:\\x.nsp', format: 'nsp', titleId: '0100ABC' } }))).toBe('emu:switch:0100abc')
    expect(gameKey(game('a', { folder: 'C:\\Jeux\\Hades\\' }))).toBe('pc:c:\\jeux\\hades')
  })
})

describe('Ouverture d’un Booster', () => {
  it('5 cartes, au moins une Rare ou mieux, ajoutées à la collection', () => {
    const c = newCardsData(0)
    const s = series('a', ['scene', 'scene', 'scene', 'artwork', 'character', 'cover'])
    // Cinq tirages de rareté « Commune » : la dernière carte est retirée parmi les raretés supérieures.
    const drawn = openPack(c, [s], () => 0.1, 0)
    expect(drawn).toHaveLength(5)
    expect(drawn.some((d) => d.card.kind !== 'scene')).toBe(true)
    expect(Object.values(c.owned).reduce((t, o) => t + o.n + o.h, 0)).toBe(5)
    expect(c.opened).toBe(1)
  })

  it('rareté absente de la Série : la plus proche disponible', () => {
    const c = newCardsData(0)
    // Série réduite sans personnage : un tirage « Épique » (0.9) tombe sur la jaquette ou l'artwork le plus proche.
    const drawn = openPack(c, [series('a', ['scene', 'cover'])], seq(0.9, 0.9, 0.9, 0.9, 0.9), 0)
    expect(drawn.every((d) => d.card.kind === 'cover' || d.card.kind === 'scene')).toBe(true)
  })

  it('carte holographique : comptée à part, marquée nouvelle la première fois', () => {
    const c = newCardsData(0)
    c.owned['a:scene:0'] = { n: 1, h: 0, firstAt: 0 }
    // Rareté puis carte puis holo, pour chaque emplacement : la première carte sort holo.
    const drawn = openPack(c, [series('a', ['scene'])], seq(0.1, 0.1, 0.1, 0.1, 0.1, 0, 0.01), 0)
    expect(drawn[0]).toMatchObject({ holo: true, isNew: true })
    expect(drawn[1]).toMatchObject({ holo: false, isNew: false })
    expect(c.owned['a:scene:0'].h).toBe(1)
  })

  it('Booster de test : dernière carte forcée (rareté la plus proche, holo)', () => {
    const c = newCardsData(0)
    const s = series('a', ['scene', 'scene', 'artwork', 'character', 'cover'])
    const drawn = openPack(c, [s], () => 0.1, 0, { rarity: 'legendary', holo: true })
    expect(drawn[4]).toMatchObject({ holo: true, card: { kind: 'cover' } })
    // Pas de Légendaire dans une Série réduite : la plus proche.
    expect(openPack(c, [series('b', ['scene', 'character'])], () => 0.1, 0, { rarity: 'legendary' })[4].card.kind).toBe('character')
  })

  it('réserve vide : erreur, aucun Booster consommé', () => {
    const c = newCardsData(0)
    c.packs.push({ id: 'p', reason: 'daily', at: 0 })
    expect(() => openPack(c, [], Math.random, 0)).toThrow()
    expect(c.packs).toHaveLength(1)
    expect(takePack(c, 'p').id).toBe('p')
    expect(() => takePack(c, 'p')).toThrow()
  })
})

describe('Poussière', () => {
  it('recycle les doublons en gardant un exemplaire de chaque version', () => {
    const c = newCardsData(0)
    const s = series('a', ['scene', 'cover'])
    c.owned['a:scene:0'] = { n: 3, h: 2, firstAt: 0 }
    c.owned['a:cover:1'] = { n: 1, h: 0, firstAt: 0 }
    // 2 × 5 + 1 × 5 × 4
    expect(recycleDuplicates(c, [s])).toBe(30)
    expect(c.owned['a:scene:0']).toMatchObject({ n: 1, h: 1 })
    expect(c.dust).toBe(30)
  })

  it('fabrique une carte manquante contre 8 fois sa valeur', () => {
    const c = newCardsData(0)
    const [scene, cover] = series('a', ['scene', 'cover']).cards
    c.dust = 50
    craftCard(c, scene, 0)
    expect(c.dust).toBe(10)
    expect(c.owned[scene.id]).toMatchObject({ n: 1, h: 0 })
    expect(() => craftCard(c, scene, 0)).toThrow('déjà')
    expect(() => craftCard(c, cover, 0)).toThrow('1600')
  })
})

describe('Création d’une Série', () => {
  const fiche = { source: 'igdb' as const, title: 'Hades', summary: 'Rogue-like', genres: [], developers: [], publishers: [], cover: 'appjeux://img/a/jaquette.jpg', hero: 'appjeux://img/a/banniere.jpg', screenshots: ['s1', 's2', 's3', 's4', 's5'] }

  it('IGDB : tous les personnages, scènes, artworks et jaquette', () => {
    const art = {
      characters: Array.from({ length: 9 }, (_, i) => ({ name: `Perso ${i}`, image: `c${i}` })).concat([{ name: 'perso 0', image: 'dup' }]),
      artworks: ['a1', 'a2', 'a3', 'a4', 'a5'],
      screenshots: ['s1', 'i1']
    }
    const s = assembleSeries(game('a', { fiche }), art, null, 7)!
    expect(s.cards.map((c) => c.kind)).toEqual([...Array(4).fill('scene'), ...Array(5).fill('artwork'), ...Array(9).fill('character'), 'cover'])
    expect(s.cards[0]).toMatchObject({ id: 'a:scene:1', n: 1, remote: 's1' })
    expect(s.cards.at(-1)).toMatchObject({ id: 'a:cover:1', n: 19, name: 'Hades', description: 'Rogue-like' })
    expect(s).toMatchObject({ v: SERIES_VERSION })
    expect(s.reduced).toBeUndefined()
  })

  it('wiki : boss, armes, objets…, un boss n’est pas compté aussi comme personnage', () => {
    const e = (name: string) => ({ name, image: `img-${name}` })
    const wiki = { wiki: 'hades', families: { boss: [e('Hades'), e('Theseus')], character: [e('Zagreus'), e('Theseus')], weapon: [e('Stygius')], item: [e('Nectar')], card: [] } }
    const s = assembleSeries(game('a', { fiche: { ...fiche, screenshots: [] } }), undefined, wiki, 0)!
    expect(s.cards.map((c) => `${c.kind}:${c.name}`)).toEqual(['item:Nectar', 'artwork:Artwork n°1', 'weapon:Stygius', 'character:Zagreus', 'boss:Hades', 'boss:Theseus', 'cover:Hades'])
    expect(s).toMatchObject({ wiki: 'hades' })
    expect(s.reduced).toBeUndefined()
  })

  it('au plus SERIES_MAX cartes : les familles les plus nombreuses sont réduites', () => {
    const many = (k: string, n: number) => Array.from({ length: n }, (_, i) => ({ name: `${k} ${i}`, image: `${k}${i}` }))
    const wiki = { wiki: 'w', families: { item: many('item', 60), enemy: many('enemy', 60), weapon: many('weapon', 60), character: many('perso', 80), card: many('carte', 100) } }
    const s = assembleSeries(game('a', { fiche }), undefined, wiki, 0)!
    expect(s.cards).toHaveLength(SERIES_MAX)
    expect(s.cards.some((c) => c.kind === 'cover')).toBe(true)
  })

  it('jeu inconnu d’IGDB et sans wiki : Série réduite (captures, bannière, jaquette)', () => {
    const s = assembleSeries(game('a', { fiche }), undefined, null, 7)!
    expect(s.reduced).toBe(true)
    expect(s.cards.map((c) => c.kind)).toEqual(['scene', 'scene', 'scene', 'artwork', 'cover'])
  })

  it('aucune image : pas de Série', () => {
    expect(assembleSeries(game('a', { fiche: { ...fiche, cover: undefined, hero: undefined, screenshots: [] } }), undefined, null, 0)).toBeNull()
  })

  it('complète une ancienne Série sans changer les cartes déjà là', () => {
    const old: CardSeries = {
      gameId: 'a',
      title: 'Hades',
      createdAt: 0,
      cards: [
        { id: 'a:scene:1', kind: 'scene', name: 'Scène n°1', n: 1, remote: 's1', image: 'local-s1' },
        { id: 'a:character:1', kind: 'character', name: 'Zagreus', n: 2, remote: 'old-z' },
        { id: 'a:cover:1', kind: 'cover', name: 'Hades', n: 3, remote: 'cover' }
      ]
    }
    const fresh = assembleSeries(game('a', { fiche: { ...fiche, screenshots: ['s1', 's9'] } }), { characters: [{ name: 'Zagreus', image: 'z' }, { name: 'Nyx', image: 'n' }], artworks: [], screenshots: [] }, { wiki: 'hades', families: { weapon: [{ name: 'Stygius', image: 'st' }] } }, 5)!
    const merged = mergeSeries(old, fresh)
    expect(merged.cards.map((c) => c.id)).toEqual(['a:scene:1', 'a:scene:2', 'a:artwork:1', 'a:weapon:1', 'a:character:1', 'a:character:2', 'a:cover:1'])
    expect(merged.cards[0]).toMatchObject({ image: 'local-s1', n: 1 })
    expect(merged.cards.find((c) => c.name === 'Nyx')).toMatchObject({ id: 'a:character:2', n: 6 })
    expect(merged).toMatchObject({ v: SERIES_VERSION, wiki: 'hades', createdAt: 0 })
  })
})

describe('Wiki d’un jeu', () => {
  it('sous-domaines essayés d’après le titre', () => {
    expect(wikiSlugs('ELDEN RING')).toEqual(expect.arrayContaining(['eldenring', 'elden-ring']))
    expect(wikiSlugs('The Witcher 3: Wild Hunt')).toEqual(expect.arrayContaining(['witcher3wildhunt', 'witcher']))
    expect(wikiSlugs('Hades')[0]).toBe('hades')
  })

  it('adresse tapée à la main : sous-domaine, langue, adresse complète', () => {
    expect(normalizeWiki('hades')).toBe('hades')
    expect(normalizeWiki('Hades.fandom.com')).toBe('hades')
    expect(normalizeWiki('https://zelda.fandom.com/fr/wiki/Link')).toBe('zelda/fr')
    expect(normalizeWiki('https://hades.fandom.com/wiki/Zagreus')).toBe('hades')
    expect(normalizeWiki('zelda/fr')).toBe('zelda/fr')
    expect(normalizeWiki('pas une adresse !')).toBeNull()
  })
})

describe('Progression', () => {
  it('cartes désactivées : le temps joué pendant la pause ne compte pas', () => {
    const c = newCardsData(0)
    const g = game('a', { sessions: [{ start: 0, end: 3 * H }] })
    // Désactivées de 1 h à 2 h30.
    pauseCards(c, H)
    resumeCards(c, 2.5 * H)
    expect(c.pauses).toEqual([{ from: H, to: 2.5 * H }])
    reconcileCards(c, [g], 3 * H)
    expect(c.packs.filter((p) => p.reason === 'playtime')).toHaveLength(1)
    expect(progressSec(c, g, 3 * H)).toBe(30 * 60)
  })

  it('pause en cours : rien n’est compté, ni jeu ajouté pendant la pause', () => {
    const c = newCardsData(0)
    pauseCards(c, 10)
    reconcileCards(c, [game('a', { addedAt: 20, sessions: [{ start: 20, end: 20 + 2 * H }] })], 3 * H)
    expect(c.packs).toEqual([])
  })

  it('paliers de 25, 50 et 75 % d’une Série, une fois chacun ; pas pour une petite Série', () => {
    const c = newCardsData(0)
    c.series.a = series('a', Array(12).fill('scene'))
    c.series.b = series('b', ['scene', 'scene', 'scene', 'scene'])
    for (const card of c.series.a.cards.slice(0, 6)) c.owned[card.id] = { n: 1, h: 0, firstAt: 0 }
    for (const card of c.series.b.cards.slice(0, 3)) c.owned[card.id] = { n: 1, h: 0, firstAt: 0 }
    reconcileCards(c, [], 0)
    expect(c.packs.map((p) => p.reason)).toEqual(['progress', 'progress'])
    reconcileCards(c, [], 0)
    expect(c.packs).toHaveLength(2)
  })

  it('pitié : une carte jamais obtenue garantie', () => {
    const c = newCardsData(0)
    const s = series('a', ['scene', 'scene', 'scene', 'artwork'])
    for (const card of s.cards.slice(0, 3)) c.owned[card.id] = { n: 1, h: 0, firstAt: 0 }
    // Hasard qui tirerait toujours la première carte commune (déjà possédée).
    const drawn = openPack(c, [s], () => 0.01, 0, { guaranteeNew: true })
    expect(drawn.map((d) => d.card.id)).toContain('a:artwork:3')
  })

  it('Booster d’un jeu : les cartes manquantes sortent plus souvent', () => {
    // 20 cartes, les 10 premières possédées.
    const s = series('a', Array(20).fill('scene'))
    let x = 0
    const rand = () => (x = (x * 9301 + 49297) % 233280) / 233280
    const share = (favorMissing: boolean) => {
      let missing = 0
      for (let i = 0; i < 300; i++) {
        const c = newCardsData(0)
        for (const card of s.cards.slice(0, 10)) c.owned[card.id] = { n: 1, h: 0, firstAt: 0 }
        missing += openPack(c, [s], rand, 0, { favorMissing }).filter((d) => Number(d.card.id.split(':').pop()) >= 10).length
      }
      return missing / 1500
    }
    // Sans préférence : environ la moitié ; avec : nettement plus.
    expect(share(false)).toBeLessThan(0.6)
    expect(share(true)).toBeGreaterThan(0.65)
  })
})

describe('Rareté selon l’importance', () => {
  it('pages les plus longues plus rares, figurants moins rares, scènes inchangées', () => {
    const cards = Array.from({ length: 10 }, (_, i) => ({ kind: 'character' as const, name: `p${i}`, weight: 1000 - i * 100 }))
    rankByImportance(cards)
    expect(cards.map((c) => (c as { rarity?: string }).rarity ?? 'epic')).toEqual(['legendary', 'epic', 'epic', 'epic', 'epic', 'epic', 'rare', 'rare', 'rare', 'rare'])
    const few = [{ kind: 'boss' as const, name: 'x', weight: 5 }]
    rankByImportance(few)
    expect((few[0] as { rarity?: string }).rarity).toBeUndefined()
  })

  it('Série : un personnage IGDB prend l’importance de sa page de wiki', () => {
    const fiche = { source: 'igdb' as const, title: 'Hades', summary: '', genres: [], developers: [], publishers: [], screenshots: [] }
    const wikiChars = ['Zagreus', 'Nyx', 'Hypnos', 'Dusa', 'Skelly'].map((name, i) => ({ name, image: name, weight: 5000 - i * 1000 }))
    const s = assembleSeries(game('a', { fiche }), { characters: [{ name: 'Zagreus', image: 'igdb-z' }], artworks: [], screenshots: [] }, { wiki: 'hades', families: { character: wikiChars } }, 0)!
    expect(s.cards.find((c) => c.name === 'Zagreus')).toMatchObject({ remote: 'igdb-z', rarity: 'legendary' })
    expect(s.cards.find((c) => c.name === 'Skelly')).toMatchObject({ rarity: 'rare' })
    expect(s.cards.some((c) => 'weight' in c)).toBe(false)
  })

  it('changement de wiki : seules les cartes possédées de l’ancienne Série restent', () => {
    const old = series('a', ['character', 'character'])
    const fresh = { ...series('a', ['weapon']), v: SERIES_VERSION, wiki: 'autre' }
    fresh.cards[0] = { ...fresh.cards[0], name: 'Épée', id: 'a:weapon:1' }
    const merged = mergeSeries(old, fresh, (c) => c.id === 'a:character:0')
    expect(merged.cards.map((c) => c.id)).toEqual(['a:weapon:1', 'a:character:0'])
    expect(merged.wiki).toBe('autre')
  })
})
