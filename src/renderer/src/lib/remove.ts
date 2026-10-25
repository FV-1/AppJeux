// Retrait de jeux de la Bibliothèque avec un message « Annuler » (les jeux restent récupérables quelques secondes).
import type { Actions } from './app'

export async function removeWithUndo(ids: string[], run: Actions['run'], toast: (text: string, error?: boolean, action?: { label: string; onClick: () => void }) => void): Promise<boolean> {
  const done = await run(window.api.removeGames(ids).then(() => true))
  if (!done) return false
  const n = ids.length
  toast(n > 1 ? `${n} jeux retirés de la bibliothèque` : 'Jeu retiré de la bibliothèque', false, {
    label: 'Annuler',
    onClick: () => void run(window.api.restoreRemoved()).then((count) => count === 0 && toast('Trop tard : le délai d’annulation est passé', true))
  })
  return true
}
