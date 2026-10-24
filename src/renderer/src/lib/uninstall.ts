// Désinstallation d'un jeu, partagée par l'Espace disque, la page du jeu, le clic droit et le mode manette.
import { PLATFORM_NAMES, type Game } from '@shared/types'
import { displayName, size } from './format'

/** Plateformes qui désinstallent elles-mêmes leurs jeux (voir uninstallGame dans le processus principal). */
const BY_PLATFORM = new Set(['steam', 'gog', 'epic', 'ubisoft', 'battlenet'])
const BY_WINDOWS = new Set(['ea', 'xbox'])

/** Ce qui va se passer, pour la demande de confirmation. */
export function uninstallHow(g: Game): string {
  if (g.platform && BY_PLATFORM.has(g.platform)) return `${PLATFORM_NAMES[g.platform]} va s'ouvrir pour le désinstaller.`
  if (g.platform && BY_WINDOWS.has(g.platform)) return 'Les applications installées de Windows vont s’ouvrir pour le désinstaller.'
  return 'Son désinstalleur va se lancer (ou son dossier s’ouvrir).'
}

/** Demande de confirmation, pour la fenêtre de question de l'appli. */
export const uninstallPrompt = (g: Game) => ({
  title: 'Désinstaller',
  message: `Désinstaller « ${displayName(g)} » ?`,
  detail: `${size(g.sizeBytes)} libérés. ${uninstallHow(g)}`
})

/** Lance la désinstallation ; renvoie le message à afficher. */
export async function uninstallGame(g: Game): Promise<{ text: string; error?: boolean }> {
  const r = await window.api.uninstallGame(g.id)
  if (r === 'platform')
    return g.platform && BY_WINDOWS.has(g.platform)
      ? { text: `Choisis « ${displayName(g)} » dans les applications installées de Windows` }
      : { text: `${PLATFORM_NAMES[g.platform!]} s'ouvre : confirme la désinstallation là-bas` }
  if (r === 'uninstaller') return { text: 'Désinstalleur du jeu lancé' }
  return { text: 'Aucun désinstalleur trouvé : le dossier est ouvert, supprime-le puis retire le jeu de la bibliothèque', error: true }
}
