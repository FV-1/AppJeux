import { describe, expect, it } from 'vitest'
import { padLegend, type LegendState } from './padLegend'

const base: LegendState = { keyboard: false, overlay: false, fiche: null, tab: 'home', adjustable: false, renamable: false, libBar: null, libBarSearch: false, query: '', sortLabel: 'Nom', running: false, favorite: false }
const labels = (l: Partial<LegendState>) => padLegend({ ...base, ...l }).map(([, , label]) => label)

describe('Légende du mode manette', () => {
  it('Statistiques : A ouvre les détails sans proposer Jouer ni Favori', () => {
    expect(labels({ tab: 'stats' })).toEqual(['Détails du jeu'])
    expect(padLegend({ ...base, tab: 'stats' })[0][1]).toBe('A')
    expect(labels({ tab: 'stats', statsDetail: true })).toEqual(['Retour'])
  })
  it('Téléchargements : les commandes suivent l’état de la sélection', () => {
    expect(labels({ tab: 'downloads', downloadPrimary: 'Relancer', downloadHistory: true })).toEqual(['Relancer', 'Effacer l’historique'])
    expect(labels({ tab: 'downloads', downloadPrimary: 'Pause', downloadStop: true })).toEqual(['Pause', 'Arrêter'])
    expect(labels({ tab: 'downloads' })).toEqual([])
    // Effacer l'historique se confirme d'un second appui.
    expect(labels({ tab: 'downloads', downloadHistory: true, downloadHistoryConfirm: true })).toEqual(['Confirmer l’effacement'])
  })
  it('Accueil : jouer, actions, favori et menu, rien de plus', () => {
    expect(labels({})).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Menu'])
    expect(labels({ running: true, favorite: true })).toEqual(['Reprendre', 'Actions', 'Retirer des favoris', 'Menu'])
  })

  it('comme sur PS5 et Xbox : ☰ pour les actions du jeu, le bouton PS / Xbox pour le menu', () => {
    const keys = padLegend(base).map(([, key, label]) => `${key} ${label}`)
    expect(keys).toEqual(['A Jouer', '☰ Actions', 'X Ajouter aux favoris', 'Guide Menu'])
  })

  it('rien pendant la saisie au clavier virtuel, le tirage en priorité', () => {
    expect(labels({ keyboard: true, cardScreen: [['a', 'A', 'Tirer au sort']] })).toEqual([])
    expect(labels({ cardScreen: [['a', 'A', 'Tirer au sort'], ['b', 'B', 'Fermer']] })).toEqual(['Tirer au sort', 'Fermer'])
  })

  it('menu ou panneau : Régler et Renommer seulement quand la ligne le permet', () => {
    expect(labels({ overlay: true })).toEqual(['Valider', 'Retour'])
    expect(labels({ overlay: true, adjustable: true, renamable: true })).toEqual(['Valider', 'Régler', 'Renommer', 'Retour'])
  })

  it('thème PS5 : Accueil selon la partie choisie, centre de contrôle réglé avec ↑ ↓', () => {
    expect(labels({ ps5Home: 'tiles' })).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Menu'])
    expect(labels({ ps5Home: 'library' })).toEqual(['Ouvrir la Bibliothèque', 'Menu'])
    expect(labels({ ps5Home: 'cards' })).toEqual(['Valider', 'Actions', 'Retour'])
    expect(labels({ overlay: true, controlCenter: true, adjustable: true })).toEqual(['Valider', 'Régler', 'Fermer'])
    expect(padLegend({ ...base, overlay: true, controlCenter: true, adjustable: true })[1][1]).toBe('↑ ↓')
  })

  it('Fiche : captures sur l’onglet Médias, défilement ailleurs', () => {
    expect(labels({ fiche: { tab: 1 } })).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Captures', 'Retour'])
    expect(labels({ fiche: { tab: 0 } })).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Retour'])
  })

  it('Bibliothèque : barre de filtres avec recherche à effacer, ou grille avec tri et lettres', () => {
    expect(labels({ tab: 'library', libBar: 0, libBarSearch: true, query: 'zel' })).toEqual(['Rechercher', 'Effacer la recherche', 'Tri : Nom', 'Retour'])
    expect(labels({ tab: 'library' })).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Tri : Nom', 'Lettre'])
  })

  it('jamais plus de cinq commandes sur un écran principal, « Retour » seulement par-dessus', () => {
    const screens: Partial<LegendState>[] = [{}, { tab: 'library' }, { tab: 'discover', discoverPrimary: 'Télécharger' }, { tab: 'stats' }, { tab: 'options' }, { ps5Home: 'tiles' }]
    for (const l of screens) {
      expect(labels(l).length).toBeLessThanOrEqual(5)
      expect(labels(l)).not.toContain('Retour')
      expect(labels(l)).not.toContain('Onglets')
    }
    expect(labels({ tab: 'options', settingsAction: 'Ouvrir' })).toEqual(['Ouvrir'])
    expect(labels({ tab: 'options', settingsAction: 'Changer', settingsInside: true })).toEqual(['Changer', 'Retour'])
  })

  it('Découvrir : A dit ce qu’il fera sur ce jeu, Y suit la liste de souhaits', () => {
    expect(labels({ tab: 'discover', discoverPrimary: 'Voir sur Steam', discoverWished: true })).toEqual(['Voir sur Steam', 'Retirer de ma liste', 'Genres'])
    expect(labels({ tab: 'discover', discoverPrimary: 'Voir la fiche' })).toEqual(['Voir la fiche', 'Ajouter à ma liste', 'Genres'])
    expect(labels({ tab: 'discover' })).toEqual(['Genres'])
    // Thème classique : un téléchargement se confirme d'un second appui sur A.
    expect(labels({ tab: 'discover', discoverPrimary: 'Télécharger', discoverConfirm: true })).toEqual(['Confirmer le téléchargement', 'Ajouter à ma liste', 'Genres'])
    // Dans la barre des filtres : A applique le genre, Retour.
    expect(labels({ tab: 'discover', discoverBar: true, discoverPrimary: 'Voir la fiche' })).toEqual(['Filtrer', 'Retour'])
  })

  it('Paramètres : un curseur (volume) se règle avec ← →', () => {
    expect(labels({ tab: 'options', settingsAction: 'Couper le son', settingsSlider: true, settingsInside: true })).toEqual(['Couper le son', 'Régler', 'Retour'])
  })
})
