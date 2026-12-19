import { useState } from 'react'
import type { DownloadAction, DownloadTask } from '@shared/types'
import { useApp } from '../lib/app'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { duration } from '../lib/downloadView'
import { Icon } from './Icon'

const IMPORT_LABELS = { waiting: 'En attente des fichiers', checking: 'Vérification', blocked: 'Vérification nécessaire', extracting: 'Extraction', scanning: 'Ajout à la bibliothèque', error: 'Importation interrompue' }
const isProcessing = (task: DownloadTask) => !!task.importStatus && task.importStatus in IMPORT_LABELS

/** Le transfert sur la fiche : le pourcentage en grand, la barre, puis débit et temps restant sur une ligne (proposition B), et les commandes utiles à son état. */
export function GameDownloadProgress({ title, aliases = [], gameId }: { title: string; aliases?: string[]; gameId?: string }) {
  const { tasks, sourcesByTitle, refresh } = useDownloads()
  const { run, go } = useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const titles = new Set([title, ...aliases].map(downloadTitle))
  const sources = new Set([...titles].flatMap(key => sourcesByTitle.get(key) ?? []).map(source => source.id))
  const latest = tasks.filter((task, index) => tasks.findIndex(other => other.sourceId === task.sourceId) === index)
  const shown = latest.filter(task => (sources.has(task.sourceId) || titles.has(downloadTitle(task.title)) || (!!gameId && task.gameId === gameId)) && (task.status === 'downloading' || task.status === 'paused' || task.status === 'error' || (task.status === 'completed' && isProcessing(task))))
  const action = async (task: DownloadTask, command: DownloadAction) => {
    setBusy(task.id)
    try { await run(window.api.downloadAction(task.id, command)); await refresh() } finally { setBusy(null) }
  }
  if (!shown.length) return null
  return <section className="fiche-download" data-game-download aria-label="Suivi du téléchargement">
    {shown.map((task, index) => {
      const processing = task.status === 'completed' && isProcessing(task)
      const active = task.status === 'downloading' || task.status === 'paused' || !!task.resumable
      const percent = !processing && task.total > 0 ? Math.min(100, Math.floor(task.received / task.total * 100)) : undefined
      const label = processing ? IMPORT_LABELS[task.importStatus as keyof typeof IMPORT_LABELS] : task.status === 'paused' ? 'En pause' : task.status === 'error' ? 'Téléchargement interrompu' : task.notice ? 'Préparation' : 'Téléchargement'
      const seconds = task.speed > 0 && task.total > task.received ? Math.ceil((task.total - task.received) / task.speed) : 0
      const remaining = seconds > 0 ? `${duration(seconds)} restantes` : ''
      const stats = processing ? [] : [`${downloadBytes(task.received)}${task.total > 0 ? ` / ${downloadBytes(task.total)}` : ''}`, ...(task.status === 'downloading' && task.speed > 0 ? [`${downloadBytes(task.speed)}/s`, remaining].filter(Boolean) : [])]
      const detail = task.error || task.notice || (task.importStatus === 'blocked' || task.importStatus === 'error' ? task.importMessage : undefined)
      return <div key={task.id} className={'fiche-download-item' + (task.status === 'paused' ? ' paused' : '')}>
        <span className="fiche-download-pct" aria-hidden="true">{percent !== undefined ? `${percent} %` : <Icon name={processing ? 'clock' : 'download'} size={22} />}</span>
        <div className="fiche-download-main">
          <progress aria-label={`Téléchargement de ${task.title}`} value={percent} max={100} />
          <span className="fiche-download-stats"><strong>{label}{shown.length > 1 ? ` · Fichier ${index + 1}` : ''}</strong>{stats.map(text => <span key={text}>{text}</span>)}</span>
        </div>
        <div className="fiche-download-actions">
          {active && <><button className="btn btn-sm" disabled={busy === task.id} aria-label={task.status === 'downloading' ? 'Mettre en pause' : 'Reprendre le téléchargement'} title={task.status === 'downloading' ? 'Pause' : 'Reprendre'} onClick={() => void action(task, task.status === 'downloading' ? 'pause' : 'resume')}><Icon name={task.status === 'downloading' ? 'pause' : 'play'} size={15} /></button><button className="btn btn-sm" disabled={busy === task.id} aria-label="Arrêter le téléchargement" title="Arrêter" onClick={() => void action(task, 'cancel')}><Icon name="x" size={15} /></button></>}
          <button className="btn btn-sm" aria-label="Détails du téléchargement" title="Détails" onClick={() => go({ page: 'downloads' })}><Icon name="forward" size={15} /></button>
        </div>
        {detail && <p className={'fiche-download-message' + (task.error || task.importStatus === 'error' || task.importStatus === 'blocked' ? ' download-error' : '')} role={task.error || task.importStatus === 'error' ? 'alert' : 'status'}>{detail}</p>}
      </div>
    })}
  </section>
}
