// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { DiscoverItem } from '@shared/types'
import { game } from '../test/render'
import { quickSearch } from './quickSearch'

const discover: DiscoverItem[] = [
  { title: 'Hades II', appId: 1145350 },
  { title: 'Hollow Knight', appId: 367520 },
  { title: 'Marvel’s Spider-Man', appId: 1817070 },
  { title: 'Pokémon Violet', system: 'switch', notFound: true },
  { title: 'Hadès inconnu' }
]
const src = {
  games: [game('hk', { fiche: { title: 'Hollow Knight', steamAppId: 367520 } }), game('autre', { fiche: { title: 'Dredge' }, notes: 'fini avant hades' })],
  collections: [],
  discover,
  steam: [{ appId: 620, name: 'Portal 2', playtimeMin: 0 }, { appId: 367520, name: 'Hollow Knight', playtimeMin: 0 }]
}
const titles = (q: string) => quickSearch(q, src).map((r) => r.title)

describe('Recherche rapide', () => {
  it('ouvre la fiche Découvrir d’un jeu absent de la Bibliothèque, avant un jeu trouvé par ses notes', () => {
    const r = quickSearch('hades', src)
    expect(r.map((x) => x.title)).toEqual(['Hades II', 'Dredge'])
    expect(r[0].route).toEqual({ page: 'discoverGame', appId: 1145350, title: 'Hades II' })
  })
  it('un jeu présent partout n’apparaît qu’une fois, par sa fiche de Bibliothèque', () => {
    expect(quickSearch('hollow', src).map((r) => r.route)).toEqual([{ page: 'game', id: 'hk' }])
  })
  it('ignore accents et ponctuation', () => {
    expect(titles('pokemon')).toEqual(['Pokémon Violet'])
    expect(titles('spider man')).toEqual(['Marvel’s Spider-Man'])
  })
  it('trouve aussi les jeux Steam non installés', () => {
    expect(quickSearch('portal', src)[0].route).toEqual({ page: 'steamGame', appId: 620, title: 'Portal 2' })
  })
  it('sigles et fautes de frappe, toutes sources confondues', () => {
    expect(titles('hk')).toEqual(['Hollow Knight'])
    expect(titles('protal')).toEqual(['Portal 2'])
    expect(titles('holow nkight')).toEqual(['Hollow Knight'])
    expect(titles('hadse')).toEqual(['Hades II'])
  })
  it('rien sans texte', () => expect(titles('  ')).toEqual([]))
})
