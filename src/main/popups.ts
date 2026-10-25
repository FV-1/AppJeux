import type { DownloadTask, PopupEvent } from '@shared/types'

/** Texte de la notification Windows d'un popup (seulement ceux qui valent d'interrompre l'utilisateur). */
export function systemNotice(e: PopupEvent): { title: string; body: string } | null {
  if (e.kind === 'download-ready') return { title: 'Prêt à jouer', body: `${e.title} est téléchargé et ajouté à ta bibliothèque.` }
  if (e.kind === 'download-done') return { title: 'Téléchargement terminé', body: e.title }
  if (e.kind === 'download-failed') return { title: 'Téléchargement interrompu', body: `${e.title}${e.text ? ` : ${e.text}` : ''}` }
  if (e.kind === 'import-failed') return { title: 'Extraction impossible', body: e.title }
  if (e.kind === 'update') return { title: 'Mise à jour disponible', body: `AppJeux ${e.version} est prêt à être installé.` }
  if (e.kind === 'wishlist-sale') return { title: `${e.title} : -${e.discount} %`, body: e.price != null ? `En promo sur Steam à ${(e.price / 100).toFixed(2).replace('.', ',')} €` : 'En promo sur Steam' }
  return null
}

/** Popup d'un téléchargement fini, selon son issue ; null s'il n'y a rien à annoncer. */
export function downloadPopupEvent(task: DownloadTask): PopupEvent | null {
  if (task.status === 'error') return { kind: 'download-failed', title: task.title, text: task.error }
  if (task.importStatus === 'added' && task.gameId) return { kind: 'download-ready', gameId: task.gameId, title: task.title }
  if (task.importStatus === 'manual') return { kind: 'download-done', title: task.title, text: task.importMessage }
  if (task.importStatus === 'error') return { kind: 'import-failed', title: task.title, text: task.importMessage }
  return null
}
