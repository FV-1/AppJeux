// Mode manette : Paramètres façon PS5. Une liste de catégories, puis deux colonnes (rubriques à gauche, réglages à
// droite), et pour un réglage à plusieurs valeurs une petite liste de choix qui s'ouvre par-dessus.
import type { IconName } from '../components/Icon'
import type { PadAction } from './gamepad'

/** Réglage à plusieurs valeurs : la liste s'ouvre avec A. */
export interface SettingChoices {
  labels: string[]
  /** Valeur actuelle (-1 si aucune ne correspond). */
  index: number
  choose: (i: number) => void
  /** Aperçu en passant sur une valeur (son, vibration), sans l'enregistrer. */
  preview?: (i: number) => void
}

export interface PadSetting {
  key: string
  label: string
  /** Explication sous le nom, en petit. */
  hint?: string
  /** Interrupteur : A l'active ou le désactive. */
  checked?: boolean
  choices?: SettingChoices
  /** Valeur affichée à droite d'une ligne d'information (sans choix). */
  value?: string
  /** Action lancée par A (test, recherche de mise à jour…). Sans action ni choix ni interrupteur, la ligne informe. */
  run?: () => void
  /** Nom de l'action de A dans la légende, quand « Valider » ne dit pas ce qu'elle fait. */
  action?: string
  /** Curseur réglé avec ← → (volume) : niveau de 0 à 100 et texte affiché à droite. */
  slider?: { value: number; text: string; adjust: (step: number) => void }
}

export interface SettingSection {
  id: string
  label: string
  rows: PadSetting[]
}

export interface SettingCategory {
  id: string
  label: string
  icon: IconName
  sections: SettingSection[]
  /** Ligne seule de la liste des catégories (Quitter) : A la lance sans rien ouvrir. */
  run?: () => void
}

export interface SettingsPos {
  /** Catégorie choisie dans la liste. */
  cat: number
  /** La catégorie est ouverte (deux colonnes). */
  open: boolean
  /** Rubrique choisie dans la colonne de gauche. */
  section: number
  /** Colonne où se trouve la sélection. */
  pane: 'left' | 'right'
  /** Réglage choisi dans la colonne de droite. */
  row: number
  /** Liste de choix ouverte : valeur sélectionnée. */
  choice: number | null
  /** Dernière place dans chaque catégorie déjà ouverte : B puis A y ramène. */
  last: Record<string, [section: number, row: number]>
}

export const SETTINGS_START: SettingsPos = { cat: 0, open: false, section: 0, pane: 'left', row: 0, choice: null, last: {} }

export type SettingsSound = 'move' | 'select' | 'back'

export interface SettingsStep {
  pos: SettingsPos
  sound?: SettingsSound
  /** B sur la liste des catégories : quitter les Paramètres. */
  leave?: boolean
  /** Ce que A déclenche (interrupteur, action, valeur choisie), à lancer une fois la position appliquée. */
  act?: () => void
}

const wrap = (i: number, n: number) => (n ? (i + n) % n : 0)
const clamp = (i: number, n: number) => Math.max(0, Math.min(Math.max(0, n - 1), i))

/** La ligne choisie, si la sélection est dans la colonne de droite. */
export function settingRow(cats: SettingCategory[], pos: SettingsPos): PadSetting | undefined {
  if (!pos.open || pos.pane !== 'right') return undefined
  return cats[pos.cat]?.sections[pos.section]?.rows[pos.row]
}

/** Ce que fait A sur la sélection, pour la légende. */
export function settingsAction(cats: SettingCategory[], pos: SettingsPos): string | undefined {
  if (pos.choice != null) return 'Valider'
  if (!pos.open) return cats[pos.cat]?.run ? 'Valider' : 'Ouvrir'
  if (pos.pane === 'left') return 'Choisir'
  const row = settingRow(cats, pos)
  if (!row) return undefined
  if (row.checked != null) return row.checked ? 'Désactiver' : 'Activer'
  if (row.choices) return 'Changer'
  return row.run ? (row.action ?? 'Valider') : undefined
}

/** Une commande de la manette dans les Paramètres : nouvelle position, son à jouer et action à lancer. */
export function settingsInput(cats: SettingCategory[], pos: SettingsPos, a: PadAction): SettingsStep {
  const cat = cats[pos.cat]
  const section = cat?.sections[pos.section]
  const rows = section?.rows ?? []

  // Liste de choix ouverte par-dessus.
  if (pos.choice != null) {
    const row = settingRow(cats, pos)
    const n = row?.choices?.labels.length ?? 0
    if (a === 'up' || a === 'down') {
      const choice = wrap(pos.choice + (a === 'down' ? 1 : -1), n)
      // L'aperçu (son, vibration) remplace le son de déplacement.
      const preview = row?.choices?.preview
      return preview ? { pos: { ...pos, choice }, act: () => preview(choice) } : { pos: { ...pos, choice }, sound: 'move' }
    }
    if (a === 'a' && row?.choices) {
      const i = pos.choice
      return { pos: { ...pos, choice: null }, sound: 'select', act: () => row.choices!.choose(i) }
    }
    if (a === 'b') return { pos: { ...pos, choice: null }, sound: 'back' }
    return { pos }
  }

  // Liste des catégories.
  if (!pos.open) {
    if (a === 'up' || a === 'down') return { pos: { ...pos, cat: wrap(pos.cat + (a === 'down' ? 1 : -1), cats.length) }, sound: 'move' }
    if ((a === 'a' || a === 'right') && cat) {
      if (cat.run) return a === 'a' ? { pos, sound: 'select', act: cat.run } : { pos }
      const [s, r] = pos.last[cat.id] ?? [0, 0]
      return { pos: { ...pos, open: true, section: clamp(s, cat.sections.length), row: r, pane: 'left' }, sound: 'select' }
    }
    if (a === 'b') return { pos, sound: 'back', leave: true }
    return { pos }
  }

  // Colonne de gauche : les rubriques ; leurs réglages s'affichent à droite.
  if (pos.pane === 'left') {
    const n = cat?.sections.length ?? 0
    if (a === 'up' || a === 'down') return { pos: { ...pos, section: wrap(pos.section + (a === 'down' ? 1 : -1), n), row: 0 }, sound: 'move' }
    if ((a === 'a' || a === 'right') && rows.length) return { pos: { ...pos, pane: 'right', row: clamp(pos.row, rows.length) }, sound: a === 'a' ? 'select' : 'move' }
    if (a === 'b') return { pos: { ...pos, open: false, pane: 'left', last: { ...pos.last, [cat!.id]: [pos.section, pos.row] } }, sound: 'back' }
    return { pos }
  }

  // Colonne de droite : les réglages. Sur un curseur, ← → règlent la valeur (B revient aux rubriques).
  if (a === 'up' || a === 'down') return { pos: { ...pos, row: wrap(pos.row + (a === 'down' ? 1 : -1), rows.length) }, sound: 'move' }
  const slider = rows[pos.row]?.slider
  if (slider && (a === 'left' || a === 'right')) return { pos, sound: 'move', act: () => slider.adjust(a === 'right' ? 1 : -1) }
  if (a === 'left' || a === 'b') return { pos: { ...pos, pane: 'left' }, sound: a === 'b' ? 'back' : 'move' }
  if (a === 'a') {
    const row = rows[pos.row]
    if (!row) return { pos }
    if (row.choices) return { pos: { ...pos, choice: Math.max(0, row.choices.index) }, sound: 'select' }
    if (row.run) return { pos, sound: 'select', act: row.run }
  }
  return { pos }
}
