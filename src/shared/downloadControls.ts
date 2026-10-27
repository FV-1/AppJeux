import type { DownloadTask } from './types'

/** Commande proposée sur un transfert : une relance recommence le fichier depuis le début. */
export function downloadPrimary(task: DownloadTask): { action: 'pause' | 'resume' | 'restart'; label: string } | null {
  if (task.status === 'downloading') return { action: 'pause', label: 'Pause' }
  if (task.status === 'paused' || (task.status === 'error' && task.resumable)) return { action: 'resume', label: 'Reprendre' }
  if (task.status === 'cancelled' || task.status === 'error') return { action: 'restart', label: 'Relancer' }
  return null
}

export const canStopDownload = (task: DownloadTask) => task.status === 'downloading' || task.status === 'paused' || (task.status === 'error' && !!task.resumable)
export const canClearDownloadHistory = (task: DownloadTask) => !canStopDownload(task) &&
  ['completed', 'cancelled', 'error'].includes(task.status) &&
  !['waiting', 'checking', 'extracting', 'scanning'].includes(task.importStatus ?? '') &&
  !['hashing', 'checking', 'uploading'].includes(task.virusTotal?.status ?? '')
