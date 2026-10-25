import { describe, expect, it } from 'vitest'
import { padLegend, type LegendState } from './padLegend'

const base: LegendState = { keyboard: false, lottery: false, overlay: false, fiche: null, tab: 'home', adjustable: false, renamable: false, libBar: null, libBarSearch: false, query: '', sortLabel: 'Nom', running: false, favorite: false }
const labels = (l: Partial<LegendState>) => padLegend({ ...base, ...l }).map(([, , label]) => label)

describe('Légende du mode manette', () => {
  it('Accueil : jouer, favori, actions, défilement et menu', () => {
    expect(labels({})).toEqual(['Jouer', 'Favori', 'Actions', 'Défiler', 'Onglets', 'Menu'])
    expect(labels({ running: true, favorite: true })[0]).toBe('Reprendre')
  })

  it('rien pendant la saisie au clavier virtuel, le tirage en priorité', () => {
    expect(labels({ keyboard: true, lottery: true })).toEqual([])
    expect(labels({ lottery: true, overlay: true })).toEqual(['Tirer / Jouer', 'Relancer', 'Tirage', 'Fermer'])
  })

  it('menu ou panneau : Régler et Renommer seulement quand la ligne le permet', () => {
    expect(labels({ overlay: true })).toEqual(['Valider', 'Retour'])
    expect(labels({ overlay: true, adjustable: true, renamable: true })).toEqual(['Valider', 'Régler', 'Renommer', 'Retour'])
  })

  it('Fiche : captures sur l’onglet Médias, défilement ailleurs', () => {
    expect(labels({ fiche: { tab: 1 } })).toContain('Captures')
    expect(labels({ fiche: { tab: 0 } })).toContain('Défiler')
  })

  it('Bibliothèque : barre de filtres avec recherche à effacer, ou grille avec tri et lettres', () => {
    expect(labels({ tab: 'library', libBar: 0, libBarSearch: true, query: 'zel' })).toEqual(['Rechercher', 'Effacer la recherche', 'Jeux', 'Tri : Nom', 'Retour'])
    expect(labels({ tab: 'library' })).toEqual(['Jouer', 'Favori', 'Actions', 'Rechercher / filtrer', 'Tri : Nom', 'Lettre', 'Onglets', 'Menu'])
  })
})
