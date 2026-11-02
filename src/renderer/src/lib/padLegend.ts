// Mode manette : légende des boutons en bas de l'écran, selon ce qui est ouvert.

/** [classe du bouton, touche affichée, action]. */
export type LegendItem = [string, string, string]

export interface LegendState {
  keyboard: boolean
  lottery: boolean
  /** Menu rapide ou panneau d'actions ouvert. */
  overlay: boolean
  fiche: { tab: number } | null
  tab: 'home' | 'library' | 'discover' | 'cards' | 'downloads' | 'stats' | 'options'
  /** Onglet Cartes : légende fournie par PadCards selon ce qui est ouvert. */
  cards?: LegendItem[]
  /** La ligne choisie du menu, du panneau ou des Options se règle avec ← →. */
  adjustable: boolean
  /** La ligne choisie du panneau d'actions se renomme avec X. */
  renamable: boolean
  /** Bibliothèque : position dans la barre de filtres (null = dans la grille) et sa puce choisie. */
  libBar: number | null
  libBarSearch: boolean
  query: string
  sortLabel: string
  /** Le jeu sélectionné est en cours / en favori. */
  running: boolean
  favorite: boolean
  statsDetail?: boolean
  optionSection?: boolean
  downloadPrimary?: string
  downloadStop?: boolean
  downloadHistory?: boolean
}

export function padLegend(l: LegendState): LegendItem[] {
  const adjust: LegendItem[] = l.adjustable ? [['lr', '← →', 'Régler']] : []
  const play: LegendItem[] = [
    ['a', 'A', l.running ? 'Reprendre' : 'Jouer'],
    ['x', 'X', l.favorite ? 'Retirer des favoris' : 'Favori'],
    ['y', 'Y', 'Actions']
  ]
  if (l.keyboard) return []
  if (l.cards && !l.overlay) return l.cards
  if (l.lottery)
    return [
      ['a', 'A', 'Tirer / Jouer'],
      ['x', 'X', 'Relancer'],
      ['lr', 'LB RB', 'Tirage'],
      ['b', 'B', 'Fermer']
    ]
  if (!l.overlay && !l.fiche && l.tab === 'discover')
    return [
      ['a', 'A', 'Télécharger / Steam'],
      ['y', 'Y', 'Liste de souhaits'],
      ['x', 'X', 'Filtre'],
      ['lr', 'LB RB', 'Onglets'],
      ['b', 'B', 'Retour']
    ]
  if (!l.overlay && !l.fiche && l.tab === 'downloads')
    return [
      ...(l.downloadPrimary ? [['a', 'A', l.downloadPrimary] as LegendItem] : []),
      ...(l.downloadStop ? [['x', 'X', 'Arrêter'] as LegendItem] : []),
      ...(l.downloadHistory ? [['y', 'Y', 'Effacer l’historique'] as LegendItem] : []),
      ['lr', 'LB RB', 'Onglets'],
      ['b', 'B', 'Retour']
    ]
  if (l.overlay) return [['a', 'A', 'Valider'], ...adjust, ...(l.renamable ? ([['x', 'X', 'Renommer']] as LegendItem[]) : []), ['b', 'B', 'Retour']]
  if (l.fiche)
    return [...play, ['lr', 'LB RB', 'Sections'], l.fiche.tab === 1 ? ['lr', '← →', 'Captures'] : ['lr', '↑ ↓', 'Défiler'], ['b', 'B', 'Retour']]
  if (l.statsDetail) return [['lr', '↑ ↓', 'Défiler'], ['b', 'B', 'Retour']]
  if (l.tab === 'stats') return [['x', 'X', 'Détails du jeu'], ['lr', '← →', 'Jeux'], ['lr', 'LB RB', 'Onglets'], ['b', 'B', 'Retour']]
  if (l.tab === 'options') return [['a', 'A', l.optionSection ? 'Changer' : 'Ouvrir'], ...adjust, ['lr', 'LB RB', 'Onglets'], ['b', 'B', 'Retour']]
  if (l.tab === 'library' && l.libBar != null)
    return [
      ['a', 'A', l.libBarSearch ? 'Rechercher' : 'Filtrer'],
      ...(l.query ? ([['x', 'X', 'Effacer la recherche']] as LegendItem[]) : []),
      ['lr', '↓', 'Jeux'],
      ['lr', 'View', `Tri : ${l.sortLabel}`],
      ['b', 'B', 'Retour']
    ]
  return [
    ...play,
    ...(l.tab === 'library'
      ? ([
          ['lr', '↑', 'Rechercher / filtrer'],
          ['lr', 'View', `Tri : ${l.sortLabel}`],
          ['lr', 'LT RT', 'Lettre']
        ] as LegendItem[])
      : l.tab === 'home'
        ? ([['lr', 'LT RT', 'Défiler']] as LegendItem[])
        : []),
    ['lr', 'LB RB', 'Onglets'],
    ['start', '☰', 'Menu']
  ]
}
