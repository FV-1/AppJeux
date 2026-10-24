// Zoom de l'interface selon la taille de l'écran (taille « CSS » à 100 %, mise à l'échelle Windows comprise).

/** Mode manette : l'écran est ramené à 1080 de haut, comme une console sur une TV, quelle que soit sa définition. */
export const TV_HEIGHT = 1080
/** Mode bureau : l'interface est dessinée pour tenir jusqu'à 2560 × 1440 ; au-delà, elle grossit au lieu de rapetisser. */
export const DESKTOP_MAX = { width: 2560, height: 1440 }

/**
 * Facteur de zoom à appliquer. `uiScale` : réglage du mode affiché (bureau ou manette), 0 = automatique,
 * sinon le facteur choisi (1 = résolution réelle de l'écran).
 */
export function uiZoom(screen: { width: number; height: number }, padMode: boolean, uiScale = 0): number {
  const round = (z: number) => Math.round(z * 100) / 100
  if (padMode) return round(uiScale > 0 ? Math.min(3, Math.max(0.5, uiScale)) : Math.min(4, Math.max(0.5, screen.height / TV_HEIGHT)))
  if (uiScale > 0) return round(Math.min(2, Math.max(0.75, uiScale)))
  return round(Math.max(1, Math.min(screen.width / DESKTOP_MAX.width, screen.height / DESKTOP_MAX.height)))
}

/** Choix proposés pour la taille de l'interface du mode manette (0 = automatique). */
export const PAD_SCALES: [number, string][] = [
  [0, 'Automatique (TV)'],
  [0.8, '80 %'],
  [0.9, '90 %'],
  [1, '100 % (résolution réelle)'],
  [1.1, '110 %'],
  [1.25, '125 %'],
  [1.5, '150 %']
]
