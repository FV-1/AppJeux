import { describe, expect, it } from 'vitest'
import { modesFromIgdb, modesFromSteam, themesFromIgdb } from './sources'

describe('modes de jeu et thèmes', () => {
  it('regroupe les catégories Steam en modes lisibles', () => {
    // Solo, Multijoueur, Coop en ligne, Coop écran partagé, manette complète.
    expect(modesFromSteam([{ id: 2 }, { id: 1 }, { id: 38 }, { id: 39 }, { id: 28 }, { id: 22 }])).toEqual([
      'Solo',
      'Multijoueur',
      'Coopération',
      'En ligne',
      'Écran partagé',
      'Jouable à la manette'
    ])
    expect(modesFromSteam(undefined)).toEqual([])
  })
  it('traduit les modes et thèmes IGDB, sans doublon ni thème écarté', () => {
    expect(modesFromIgdb([{ name: 'Single player' }, { name: 'Battle Royale' }, { name: 'Massively Multiplayer Online (MMO)' }])).toEqual(['Solo', 'Multijoueur', 'En ligne'])
    expect(themesFromIgdb([{ name: 'Horror' }, { name: 'Action' }, { name: 'Open world' }, { name: 'Erotic' }])).toEqual(['Horreur', 'Monde ouvert'])
  })
})
