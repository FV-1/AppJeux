// Mode manette : légende des boutons en bas de l'écran, selon ce qui est ouvert.

/** [classe du bouton, touche affichée, action]. */
export type LegendItem = [string, string, string]

export interface LegendState {
  keyboard: boolean
  /** Menu rapide ou panneau d'actions ouvert. */
  overlay: boolean
  fiche: { tab: number } | null
  /** Écran plein qui annonce sa légende (Retour compris) : carte du thème PS5, fiche de Découvrir, loterie. */
  cardScreen?: LegendItem[]
  tab: 'home' | 'library' | 'discover' | 'cards' | 'downloads' | 'stats' | 'options'
  /** Onglet Cartes : légende fournie par PadCards selon ce qui est ouvert. */
  cards?: LegendItem[]
  /** La ligne choisie du menu ou du panneau se règle avec ← →. */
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
  /** Paramètres : ce que fait A sur la sélection, et si l'on est dans une catégorie ou une liste de choix (B revient). */
  settingsAction?: string
  settingsInside?: boolean
  /** Paramètres : la ligne choisie est un curseur (volume), réglé avec ← →. */
  settingsSlider?: boolean
  downloadPrimary?: string
  downloadStop?: boolean
  downloadHistory?: boolean
  /** Premier appui sur Y fait : le suivant efface l'historique. */
  downloadHistoryConfirm?: boolean
  /** Thème PS5 : partie de l'Accueil choisie (la tuile Bibliothèque à part). */
  ps5Home?: 'tiles' | 'library' | 'buttons' | 'cards'
  /** Thème PS5 : centre de contrôle (icônes choisies avec ← →, valeur réglée avec ↑ ↓). */
  controlCenter?: boolean
  /** Découvrir : ce que fait A sur le jeu choisi (Télécharger, Installer avec Steam…), et s'il est dans la liste de souhaits. */
  discoverPrimary?: string
  discoverWished?: boolean
  /** Thème classique : premier appui sur A fait, le suivant lance le téléchargement. */
  discoverConfirm?: boolean
  /** Découvrir : dans la barre des filtres (genres, façons de jouer). */
  discoverBar?: boolean
}

/**
 * Légende courte : sur un écran principal, seulement ce que fait A et les commandes utiles (les onglets se
 * changent avec les touches affichées autour d'eux, le reste se découvre dans le menu d'actions). « Retour » n'apparaît
 * que dans ce qui s'ouvre par-dessus (Fiche, détail, catégorie des Paramètres, menus).
 * Comme sur PS5 et Xbox : ☰ (Options) ouvre les actions du jeu choisi, le bouton PS / Xbox le menu rapide.
 */
export function padLegend(l: LegendState): LegendItem[] {
  const adjust: LegendItem[] = l.adjustable ? [['lr', '← →', 'Régler']] : []
  const back: LegendItem = ['b', 'B', 'Retour']
  const play: LegendItem = ['a', 'A', l.running ? 'Reprendre' : 'Jouer']
  const actions: LegendItem = ['start', '☰', 'Actions']
  const fav: LegendItem = ['x', 'X', l.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris']
  const menu: LegendItem = ['lr', 'Guide', 'Menu']
  if (l.keyboard) return []
  if (l.cardScreen && !l.overlay) return l.cardScreen
  if (l.cards && !l.overlay) return l.cards
  if (l.overlay && l.controlCenter) return [['a', 'A', 'Valider'], ...(l.adjustable ? ([['lr', '↑ ↓', 'Régler']] as LegendItem[]) : []), ['b', 'B', 'Fermer']]
  if (l.overlay) return [['a', 'A', 'Valider'], ...adjust, ...(l.renamable ? ([['x', 'X', 'Renommer']] as LegendItem[]) : []), back]
  if (l.fiche) return [play, actions, fav, ...(l.fiche.tab === 1 ? ([['lr', '← →', 'Captures']] as LegendItem[]) : []), back]
  if (l.statsDetail) return [back]
  if (l.tab === 'discover' && l.discoverBar) return [['a', 'A', 'Filtrer'], back]
  if (l.tab === 'discover')
    return [
      ...(l.discoverPrimary
        ? ([['a', 'A', l.discoverConfirm ? 'Confirmer le téléchargement' : l.discoverPrimary], ['y', 'Y', l.discoverWished ? 'Retirer de ma liste' : 'Ajouter à ma liste']] as LegendItem[])
        : []),
      ['lr', '↑', 'Genres']
    ]
  if (l.tab === 'downloads')
    return [
      ...(l.downloadPrimary ? [['a', 'A', l.downloadPrimary] as LegendItem] : []),
      ...(l.downloadStop ? [['x', 'X', 'Arrêter'] as LegendItem] : []),
      ...(l.downloadHistory ? [['y', 'Y', l.downloadHistoryConfirm ? 'Confirmer l’effacement' : 'Effacer l’historique'] as LegendItem] : [])
    ]
  if (l.tab === 'stats') return [['a', 'A', 'Détails du jeu']]
  if (l.tab === 'options')
    return [
      ...(l.settingsAction ? [['a', 'A', l.settingsAction] as LegendItem] : []),
      ...(l.settingsSlider ? [['lr', '← →', 'Régler'] as LegendItem] : []),
      ...(l.settingsInside ? [back] : [])
    ]
  if (l.tab === 'home' && l.ps5Home === 'library') return [['a', 'A', 'Ouvrir la Bibliothèque'], menu]
  if (l.tab === 'home' && (l.ps5Home === 'buttons' || l.ps5Home === 'cards')) return [['a', 'A', 'Valider'], actions, back]
  if (l.tab === 'library' && l.libBar != null)
    return [
      ['a', 'A', l.libBarSearch ? 'Rechercher' : 'Filtrer'],
      ...(l.query ? ([['x', 'X', 'Effacer la recherche']] as LegendItem[]) : []),
      ['lr', 'View', `Tri : ${l.sortLabel}`],
      back
    ]
  if (l.tab === 'library') return [play, actions, fav, ['lr', 'View', `Tri : ${l.sortLabel}`], ['lr', 'LT RT', 'Lettre']]
  return [play, actions, fav, menu]
}
