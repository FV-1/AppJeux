// Mode manette, thème PS5 : contenu et navigation de l'Accueil (rangée de tuiles, boutons du jeu, cartes d'activité).
import type { Game, PadTheme, Settings } from '@shared/types'
import type { PadAction } from './gamepad'

/** Thèmes proposés dans les réglages, dans l'ordre d'affichage. */
export const PAD_THEMES: [PadTheme, string][] = [
  ['classique', 'AppJeux'],
  ['ps5', 'PS5']
]

/**
 * Réglages à changer avec le thème : le thème PS5 prend aussi ses sons de console et la taille d'interface
 * automatique (l'écran ramené à 1080 de haut, comme la console : ses proportions ne tiennent qu'à cette taille ;
 * elle reste réglable ensuite). En revenant au thème AppJeux, les sons de console redeviennent les sons doux
 * (un autre son choisi à la main est gardé).
 */
export function themePatch(next: PadTheme, s: Pick<Settings, 'padSoundTheme'>): Partial<Settings> {
  if (next === 'ps5') return { padTheme: next, padSoundTheme: 'ps5', padUiScale: 0 }
  return s.padSoundTheme === 'ps5' ? { padTheme: next, padSoundTheme: 'doux' } : { padTheme: next }
}

/** Nombre de jeux dans la rangée de l'Accueil, avant la tuile Bibliothèque. */
export const PS5_ROW_MAX = 14

/** Jeux de la rangée : les derniers joués d'abord, puis les derniers ajoutés. */
export function ps5RowGames(games: Game[]): Game[] {
  const played = games.filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
  const others = games.filter((g) => !g.lastPlayedAt).sort((a, b) => b.addedAt - a.addedAt)
  return [...played, ...others].slice(0, PS5_ROW_MAX)
}

/** Où se trouve la sélection : la rangée de tuiles, les boutons Jouer et « … », ou les cartes d'activité. */
export type Ps5Zone = 'tiles' | 'buttons' | 'cards'
export interface Ps5Focus {
  zone: Ps5Zone
  /** Tuile choisie ; la dernière est la tuile Bibliothèque. */
  tile: number
  /** 0 = Jouer, 1 = « … ». */
  button: number
  card: number
}
export const PS5_HOME: Ps5Focus = { zone: 'tiles', tile: 0, button: 0, card: 0 }

/** Ce que demande la touche : jouer, ouvrir le menu « … », la Bibliothèque ou la carte choisie. */
export type Ps5Command = 'launch' | 'more' | 'library' | 'card'

export interface Ps5Step {
  focus: Ps5Focus
  command?: Ps5Command
  /** La sélection a changé (son de navigation). */
  moved?: boolean
}

const TILE_STEPS: Partial<Record<PadAction, number>> = { left: -1, right: 1, lt: -6, rt: 6 }

/**
 * Une touche dans l'Accueil PS5. `tiles` compte les jeux de la rangée plus la tuile Bibliothèque (la dernière),
 * `cards` les cartes d'activité du jeu choisi. Renvoie null pour une touche qui n'est pas prise ici
 * (X, Y, et B sur la rangée) : le mode manette la traite comme ailleurs.
 */
export function ps5Step(f: Ps5Focus, a: PadAction, tiles: number, cards: number): Ps5Step | null {
  const onLibrary = f.tile >= tiles - 1
  if (f.zone === 'tiles') {
    const step = TILE_STEPS[a]
    if (step != null) {
      const tile = Math.max(0, Math.min(tiles - 1, f.tile + step))
      return { focus: { ...f, tile }, moved: tile !== f.tile }
    }
    if (a === 'a') return { focus: f, command: onLibrary ? 'library' : 'launch' }
    if (a === 'down' && !onLibrary) return { focus: { ...f, zone: 'buttons', button: 0 }, moved: true }
    if (a === 'up' || a === 'down') return { focus: f }
    return null
  }
  if (a === 'b') return { focus: { ...f, zone: 'tiles' }, moved: true }
  if (f.zone === 'buttons') {
    if (a === 'up') return { focus: { ...f, zone: 'tiles' }, moved: true }
    if (a === 'left' || a === 'right') {
      const button = a === 'right' ? 1 : 0
      return { focus: { ...f, button }, moved: button !== f.button }
    }
    if (a === 'down') return cards ? { focus: { ...f, zone: 'cards', card: Math.min(f.card, cards - 1) }, moved: true } : { focus: f }
    if (a === 'a') return { focus: f, command: f.button === 0 ? 'launch' : 'more' }
    return null
  }
  if (a === 'up') return { focus: { ...f, zone: 'buttons' }, moved: true }
  if (a === 'down') return { focus: f }
  if (a === 'left' || a === 'right') {
    const card = Math.max(0, Math.min(cards - 1, f.card + (a === 'right' ? 1 : -1)))
    return { focus: { ...f, card }, moved: card !== f.card }
  }
  if (a === 'a' && cards) return { focus: f, command: 'card' }
  return null
}
