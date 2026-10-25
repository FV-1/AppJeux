import type { Game } from '@shared/types'

type PlatformGame = Pick<Game, 'platform' | 'platformId'>

/** Lien qui confie la désinstallation à la Plateforme du jeu ; null pour un jeu hors plateforme. */
export function uninstallUri(g: PlatformGame): string | null {
  if (g.platform === 'steam' && g.platformId) return `steam://uninstall/${g.platformId}`
  if (g.platform === 'gog' && g.platformId) return `goggalaxy://openGameView/${g.platformId}`
  if (g.platform === 'epic') return 'com.epicgames.launcher://store/library'
  if (g.platform === 'ubisoft') return 'uplay://'
  if (g.platform === 'battlenet') return 'battlenet://'
  // EA app et Xbox : désinstallation depuis les applications installées de Windows.
  if (g.platform === 'ea' || g.platform === 'xbox') return 'ms-settings:appsfeatures'
  return null
}

/** Lien qui fait réinstaller le jeu par sa Plateforme ; null pour un jeu hors plateforme. */
export function reinstallUri(g: PlatformGame): string | null {
  if (g.platform === 'steam' && g.platformId) return `steam://install/${g.platformId}`
  if (g.platform === 'gog' && g.platformId) return `goggalaxy://openGameView/${g.platformId}`
  if (g.platform === 'epic') return 'com.epicgames.launcher://store/library'
  if (g.platform === 'ubisoft') return 'uplay://'
  if (g.platform === 'battlenet') return 'battlenet://'
  if (g.platform === 'riot') return 'riotclient://'
  if (g.platform === 'ea') return 'origin2://library/open'
  if (g.platform === 'xbox') return 'msxbox://'
  return null
}
