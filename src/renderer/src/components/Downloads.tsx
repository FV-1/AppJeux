import { useState } from 'react'
import type { DownloadAction, DownloadTask } from '@shared/types'
import { useApp } from '../lib/app'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { size } from '../lib/format'
import { Icon } from './Icon'
import { VirusTotalStatus } from './VirusTotal'

const labels = { downloading: 'Téléchargement en cours', paused: 'En pause', completed: 'Terminé', cancelled: 'Arrêté', error: 'Interrompu' }
// Arrondi une seule fois, puis découpage : jamais « 60 s » ni « 1 h 60 min ».
const duration = (seconds: number) => {
  const s = Math.ceil(seconds), m = Math.ceil(s / 60)
  return s < 60 ? `${s} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}

export function DownloadProgress({ task }: { task: DownloadTask }) {
  const { run, go } = useApp()
  const { refresh } = useDownloads()
  const [busy, setBusy] = useState(false)
  const percent = task.total > 0 ? Math.min(100, task.received / task.total * 100) : undefined
  const active = task.status === 'downloading' || task.status === 'paused'
  const importing = task.importStatus === 'waiting' || task.importStatus === 'checking' || task.importStatus === 'extracting' || task.importStatus === 'scanning'
  async function action(action: DownloadAction) {
    setBusy(true)
    try { await run(window.api.downloadAction(task.id, action)); await refresh() } finally { setBusy(false) }
  }
  return <div className="download-progress">
    <div className="row between wrap"><strong>{task.notice && task.status === 'downloading' ? 'Préparation du téléchargement' : labels[task.status]}</strong><span className="mono">{percent === undefined ? 'Taille inconnue' : `${percent.toFixed(1)} %`}</span></div>
    <progress aria-label={`Téléchargement de ${task.title}`} max={100} value={percent} />
    <div className="row wrap muted download-stats">
      <span>{downloadBytes(task.received)} / {task.total ? downloadBytes(task.total) : 'Taille inconnue'}</span>
      <span>{task.status === 'downloading' ? `${downloadBytes(task.speed)}/s` : '—'}</span>
      <span>{task.status === 'completed' ? 'Téléchargement terminé' : task.status === 'downloading' && task.speed > 0 && task.total > task.received ? `${duration((task.total - task.received) / task.speed)} restantes` : task.status === 'downloading' ? 'Calcul du temps restant…' : labels[task.status]}</span>
    </div>
    {task.error && <p className="download-error" role="alert">{task.error}</p>}
    {task.notice && <p className="muted" role="status" style={{ margin: 0 }}>{task.notice}</p>}
    {task.importMessage && <p role="status" className={task.importStatus === 'error' ? 'download-error' : task.importStatus === 'added' ? 'download-added' : 'muted'} style={{ margin: 0 }}>{task.importMessage}</p>}
    {task.status === 'completed' && <VirusTotalStatus task={task} busy={busy} action={action} />}
    {task.archiveIntegrity && <small className={task.archiveIntegrity === 'error' ? 'download-error' : 'muted'}>Intégrité de décompression : {task.archiveIntegrity === 'passed' ? 'extraction terminée sans erreur signalée' : task.archiveIntegrity === 'checking' ? 'contrôle en cours pendant l’extraction' : 'extraction échouée, contenu non ajouté'}</small>}
    {task.archiveDeleted && <small className="muted">Archive supprimée après extraction réussie.</small>}
    {task.archiveCleanupError && <p className="download-error">{task.archiveCleanupError}</p>}
    <div className="row wrap">
      {active && <><button className="btn btn-sm" disabled={busy} onClick={() => action(task.status === 'paused' ? 'resume' : 'pause')}>{task.status === 'paused' ? 'Reprendre' : 'Pause'}</button><button className="btn btn-sm" disabled={busy} onClick={() => action('cancel')}>Arrêter</button></>}
      {task.status === 'error' && task.resumable && <><button className="btn btn-sm" disabled={busy} onClick={() => action('resume')}>Reprendre</button><button className="btn btn-sm" disabled={busy} onClick={() => action('cancel')}>Arrêter</button></>}
      {task.status === 'completed' && <button className="btn btn-sm" disabled={busy} onClick={() => action('show')}><Icon name="folder" size={15} /> {task.archiveDeleted ? 'Ouvrir le dossier du jeu' : 'Afficher le fichier'}</button>}
      {task.status === 'completed' && !task.gameId && <button className="btn btn-sm" disabled={busy || importing} onClick={() => action('import')}>{importing ? 'Traitement en cours…' : 'Extraire et scanner'}</button>}
      {task.status === 'completed' && !task.gameId && task.importStatus === 'blocked' && <button className="btn btn-sm" disabled={busy || importing} onClick={() => action('import-unverified')}>Extraire malgré l’avertissement…</button>}
      {task.gameId && <button className="btn btn-sm btn-primary" onClick={() => go({ page: 'game', id: task.gameId! })}>Voir dans ma bibliothèque</button>}
      {task.status === 'error' && <button className="btn btn-sm" disabled={busy} onClick={() => action('host')}><Icon name="external" size={15} /> Ouvrir l’hébergeur</button>}
      <button className="btn btn-sm download-remove" disabled={busy || importing} title={importing ? 'Attends la fin du traitement' : undefined} onClick={() => action('remove')}><Icon name="trash" size={15} /> Supprimer</button>
    </div>
    <small className="dim selectable download-path">{task.archiveDeleted ? `Dossier du jeu : ${task.gameFolder}` : `Fichier : ${task.path}`}</small>
  </div>
}

const FOLDER_HELP = 'Un sous-dossier est créé par jeu. Les fichiers sont placés directement dans ce dossier, sans dossiers intermédiaires. Après extraction et scan réussis, les archives sont supprimées. Le jeu est ajouté automatiquement si un exécutable jouable est trouvé ; un installateur doit d’abord être installé.'

/** Dossier des téléchargements. `compact` : une seule ligne (page Téléchargements), l'explication en infobulle. */
export function DownloadFolder({ compact = false }: { compact?: boolean }) {
  const { state, run } = useApp()
  const [busy, setBusy] = useState(false)
  const folder = state.settings.downloadFolder
  const choose = async () => { setBusy(true); try { await run(window.api.chooseDownloadFolder()) } finally { setBusy(false) } }
  if (compact) return <div className="row wrap download-folder-line" title={FOLDER_HELP}>
    <Icon name="folder" size={16} />
    <span className="mono selectable download-path">{folder || 'Aucun dossier choisi'}</span>
    <button className="link" disabled={busy} onClick={choose}>{folder ? 'Changer' : 'Choisir un dossier'}</button>
    {folder && <button className="link" onClick={() => run(window.api.openFolder(folder))}>Ouvrir</button>}
  </div>
  return <section className="download-card" aria-label="Dossier de téléchargement">
    <div className="row between wrap"><div className="download-filename"><strong>Dossier de téléchargement</strong><span className="mono selectable download-path">{folder || 'Choisis un dossier pour tes jeux'}</span></div>
      <div className="row wrap"><button className="btn" disabled={busy} onClick={choose}><Icon name="folder" size={16} />{folder ? 'Changer de dossier' : 'Choisir un dossier'}</button>{folder && <button className="btn" onClick={() => run(window.api.openFolder(folder))}>Ouvrir</button>}</div>
    </div>
    <details className="settings-more"><summary>Comment les jeux sont rangés</summary><p>{FOLDER_HELP}</p></details>
  </section>
}

export function DownloadButton({ title }: { title: string }) {
  const { sourcesByTitle, tasks, refresh } = useDownloads()
  const { run, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const matches = sourcesByTitle.get(downloadTitle(title)) ?? []
  const current = tasks.find(t => matches.some(s => s.id === t.sourceId) && (t.status === 'downloading' || t.status === 'paused'))
  if (!matches.length) return <p className="muted">Aucun lien de téléchargement disponible pour ce jeu.</p>
  return <div className="download-sources">
    {matches.map(source => {
      const task = tasks.find(t => t.sourceId === source.id)
      const active = task && (task.status === 'downloading' || task.status === 'paused' || task.resumable || task.importStatus === 'waiting' || task.importStatus === 'checking' || task.importStatus === 'extracting' || task.importStatus === 'scanning')
      return <div key={source.id} className="download-source">
        <div className="row between wrap"><div className="download-filename"><strong>{source.name}</strong><span className="muted">{source.bytes ? size(source.bytes) : 'Taille inconnue'}</span></div>
          {!active && <button className="btn btn-primary" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await run(window.api.downloadStart(source.id)); await refresh(); if (!source.direct) toast('Lien ouvert chez l’hébergeur : le suivi reste dans son navigateur.') } finally { setBusy(false) }
          }}><Icon name="inbox" size={16} />{source.direct ? task?.status === 'error' || task?.status === 'cancelled' ? 'Relancer' : 'Télécharger' : 'Ouvrir chez l’hébergeur'}</button>}
        </div>
        {task && <DownloadProgress task={task} />}
        {!source.direct && <small className="muted">Ce lien nécessite le site de l’hébergeur. Sa progression ne peut pas être suivie ici.</small>}
      </div>
    })}
  </div>
}

/**
 * Bouton principal de la page d'un jeu de Découvrir. Un seul fichier direct : le téléchargement démarre ;
 * sinon (plusieurs fichiers, lien chez l'hébergeur, transfert en cours) : la section Téléchargement est affichée.
 */
export function DownloadHeroButton({ title }: { title: string }) {
  const { sourcesByTitle, tasks, refresh } = useDownloads()
  const { run } = useApp()
  const [busy, setBusy] = useState(false)
  const matches = sourcesByTitle.get(downloadTitle(title)) ?? []
  const current = tasks.find(t => matches.some(s => s.id === t.sourceId) && (t.status === 'downloading' || t.status === 'paused'))
  const showCard = () => document.querySelector('.download-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const single = !current && matches.length === 1 && matches[0].direct ? matches[0] : undefined
  return <button className="btn btn-play" disabled={!matches.length || busy} onClick={async () => {
    if (single) {
      setBusy(true)
      try { await run(window.api.downloadStart(single.id)); await refresh() } finally { setBusy(false) }
    }
    showCard()
  }}><Icon name="inbox" size={16} />{current ? 'Voir le téléchargement' : !matches.length ? 'Aucun lien' : 'Télécharger'}</button>
}
