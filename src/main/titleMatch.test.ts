import { describe, expect, it } from 'vitest'
import { sameGame, titleVariants } from './naming'

const terms = (t: string) => titleVariants(t).map((v) => (v.strict ? `${v.term} (strict)` : v.term))

describe('titleVariants', () => {
  it('retire les mentions d’édition et de contenu', () => {
    expect(terms('Plague Inc Evolved ALL DLC')).toEqual(['Plague Inc Evolved ALL DLC', 'Plague Inc Evolved'])
    expect(terms('Resident Evil 2 Remake')).toEqual(['Resident Evil 2 Remake', 'Resident Evil 2'])
    expect(terms('Suicide Guy Deluxe Edition')).toEqual(['Suicide Guy Deluxe Edition', 'Suicide Guy', 'SuicideGuy (strict)'])
    expect(terms('Poppy Playtime (Chapter 1-5)')).toEqual(['Poppy Playtime (Chapter 1-5)', 'Poppy Playtime', 'PoppyPlaytime (strict)'])
  })
  it('n’accepte le titre sans sous-titre ou les mots collés que pour un nom identique', () => {
    expect(terms('Grand Theft Auto: The Trilogy – The Definitive Edition')).toEqual([
      'Grand Theft Auto: The Trilogy – The Definitive Edition',
      'Grand Theft Auto: The Trilogy',
      'Grand Theft Auto (strict)'
    ])
    expect(terms('Cluster Truck')).toEqual(['Cluster Truck', 'ClusterTruck (strict)'])
  })
})

describe('sameGame', () => {
  it('accepte un nom proche, ou le début du nom officiel en premier résultat', () => {
    expect(sameGame('Resident Evil 2', 'Resident Evil 2', false)).toBe(true)
    expect(sameGame('Sekiro', 'Sekiro™: Shadows Die Twice - GOTY Edition', true)).toBe(true)
    expect(sameGame('Sekiro', 'Sekiro™: Shadows Die Twice - GOTY Edition', false)).toBe(false)
  })
  it('en mode strict, exige le même nom', () => {
    expect(sameGame('Grand Theft Auto', 'Grand Theft Auto V', true, true)).toBe(false)
    expect(sameGame('ClusterTruck', 'Clustertruck', true, true)).toBe(true)
  })
})
