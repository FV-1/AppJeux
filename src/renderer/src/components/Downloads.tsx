import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { DownloadAction, DownloadTask } from '@shared/types'
import { canStopDownload, downloadPrimary } from '@shared/downloadControls'
import { canThumb, thumbUrl } from '@shared/thumbs'
import { useApp } from '../lib/app'
import { downloadBytes, downloadTitle, useDownloads } from '../lib/downloads'
import { downloadEta, downloadPercent, duration, isProcessing, sparkline, speedHistory } from '../lib/downloadView'
import { size } from '../lib/format'
import { ActionMenu, type MenuAction } from './ActionMenu'
import { Icon } from './Icon'
import { VirusTotalStatus } from './VirusTotal'

/** Lance une commande sur un transfert, puis relit la liste. */
function useDownloadAction(task: DownloadTask) {
  const { run } = useApp()
  const { refresh } = useDownloads()
  const [busy, setBusy] = useState(false)
  async function action(command: DownloadAction) {
    setBusy(true)
    try { await run(window.api.downloadAction(task.id, command)); await refresh() } finally { setBusy(false) }
  }
  return { busy, action }
}

/** Jaquette du jeu téléchargé (vignette réduite quand c'est possible), sinon un aplat avec une manette. */
function DownloadCover({ src, className }: { src?: string; className: string }) {
  const [failed, setFailed] = useState<string>()
  const shown = src && failed !== src ? src : undefined
  return <div className={className} aria-hidden="true">
    {shown ? <img src={canThumb(shown) ? thumbUrl(shown, 240) : shown} alt="" decoding="async" onError={() => setFailed(shown)} /> : <Icon name="gamepad" size={20} />}
  </div>
}

/** « 24,6 Mo/s » : le nombre en grand, l'unité plus petite ; un pourcentage reste entier. */
function Big({ value }: { value: string }) {
  const at = value.lastIndexOf(' ')
  if (at < 0 || value.endsWith('%') || /\d/.test(value.slice(at + 1))) return <b>{value}</b>
  return <b>{value.slice(0, at)} <small>{value.slice(at + 1)}</small></b>
}

const hour = (date: Date) => date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** Le transfert mis en avant en haut de la page : avancement, débit, temps restant et courbe du débit récent. */
export function DownloadFeatured({ task, cover }: { task: DownloadTask; cover?: string }) {
  const { go } = useApp()
  const { busy, action } = useDownloadAction(task)
  const percent = downloadPercent(task)
  const primary = downloadPrimary(task)
  const eta = downloadEta(task)
  const curve = sparkline(speedHistory(task.id))
  const paused = task.status === 'paused'
  return <section className="download-featured" aria-label="Transfert en cours">
    <DownloadCover src={cover} className="download-featured-cover" />
    <div className="download-featured-body">
      <div className="download-featured-head">
        <div className="download-filename">
          <span className="muted">{paused ? 'En pause' : task.notice ? 'Préparation du téléchargement' : 'Téléchargement en cours'}</span>
          <h2><button className="download-title" onClick={() => go({ page: 'discoverGame', title: task.title })}>{task.title}</button></h2>
          <span className="download-file selectable">{task.name}{task.gameFolder ? ` · ${task.gameFolder}` : ''}</span>
        </div>
        <div className="row">
          {primary && <button className="btn" disabled={busy} onClick={() => action(primary.action)}><Icon name={primary.action === 'pause' ? 'pause' : 'play'} size={16} />{primary.label}</button>}
          {canStopDownload(task) && <button className="btn" disabled={busy} onClick={() => action('cancel')}>Arrêter</button>}
          <button className="btn btn-icon download-delete" aria-label="Supprimer" title="Supprimer" disabled={busy} onClick={() => action('remove')}><Icon name="trash" size={16} /></button>
        </div>
      </div>
      <progress className={'download-bar' + (paused ? ' paused' : '')} aria-label={`Téléchargement de ${task.title}`} max={100} value={percent} />
      <div className="download-featured-stats">
        <div className="download-stat"><Big value={percent === undefined ? '—' : `${percent} %`} /><span>{downloadBytes(task.received)} / {task.total ? downloadBytes(task.total) : 'taille inconnue'}</span></div>
        <div className="download-stat"><Big value={task.status === 'downloading' ? `${downloadBytes(task.speed)}/s` : '—'} /><span>{paused ? 'En pause' : 'Débit actuel'}</span></div>
        <div className="download-stat"><Big value={eta ? duration(eta.seconds) : '—'} /><span>{eta ? `Fin vers ${hour(eta.end)}` : 'Temps restant'}</span></div>
        {curve && <figure className="download-spark">
          <svg viewBox="0 0 300 56" preserveAspectRatio="none" role="img" aria-label={`Débit entre ${downloadBytes(curve.min)}/s et ${downloadBytes(curve.max)}/s`}><path className="area" d={curve.area} /><path className="line" d={curve.line} /></svg>
          <figcaption>{curve.minutes >= 5 ? 'Débit, 5 dernières minutes' : curve.minutes === 1 ? 'Débit, dernière minute' : `Débit, ${curve.minutes} dernières minutes`}</figcaption>
        </figure>}
      </div>
      {task.notice && <p className="muted" role="status">{task.notice}</p>}
      {task.error && <p className="download-error" role="alert">{task.error}</p>}
    </div>
  </section>
}

const STEPS: Record<string, string> = { waiting: 'En attente des fichiers', checking: 'Vérification VirusTotal', extracting: 'Extraction', scanning: 'Ajout à la bibliothèque' }

/** Une carte de « À suivre » ou de « Terminés » : jaquette, état en une ligne, commande utile, le reste dans « … ». */
export function DownloadItem({ task, cover }: { task: DownloadTask; cover?: string }) {
  const { go } = useApp()
  const { busy, action } = useDownloadAction(task)
  const percent = downloadPercent(task)
  const primary = downloadPrimary(task)
  const processing = isProcessing(task)
  const completed = task.status === 'completed'
  const amount = `${downloadBytes(task.received)} / ${task.total ? downloadBytes(task.total) : '?'}`
  const weight = downloadBytes(task.total || task.received)
  const step = processing ? STEPS[task.importStatus ?? ''] ?? (task.archiveIntegrity === 'checking' ? 'Extraction' : 'Vérification VirusTotal') : undefined
  let status: ReactNode
  let tone = ''
  if (task.status === 'downloading') status = task.notice ?? <>Téléchargement{percent !== undefined && ` · ${percent} %`} · {amount}{task.speed > 0 && ` · ${downloadBytes(task.speed)}/s`}</>
  else if (task.status === 'paused') status = <><span>En pause</span>{percent !== undefined && ` · ${percent} %`} · {amount}</>
  else if (task.status === 'error') { tone = 'bad'; status = `Interrompu${percent ? ` à ${percent} %` : ''} : ${task.error ?? 'erreur inconnue'}` }
  else if (task.status === 'cancelled') status = `Arrêté${percent ? ` à ${percent} %` : ''}`
  else if (step) status = task.importMessage || `${step} en cours…`
  else if (task.gameId) { tone = 'ok'; status = <><Icon name="check" size={14} />Ajouté à ta bibliothèque · {weight}</> }
  else if (task.importStatus === 'blocked') { tone = 'warn'; status = 'Vérification nécessaire avant l’extraction' }
  else if (task.importStatus === 'error') { tone = 'bad'; status = 'Importation interrompue' }
  else status = `Téléchargé · ${weight}`
  const note = !processing && task.importMessage && ['blocked', 'error', 'manual'].includes(task.importStatus ?? '') ? task.importMessage : undefined
  const bar = percent !== undefined && ['downloading', 'paused', 'error', 'cancelled'].includes(task.status)
  const stoppable = canStopDownload(task)
  const menu: MenuAction[] = [
    ...(completed ? [{ label: task.archiveDeleted ? 'Ouvrir le dossier du jeu' : 'Afficher le fichier', icon: 'folder' as const, action: () => action('show') }] : []),
    ...(completed && !task.gameId && task.importStatus === 'blocked' ? [{ label: 'Extraire malgré l’avertissement…', icon: 'warn' as const, disabled: busy, action: () => action('import-unverified') }] : []),
    ...(stoppable ? [{ label: 'Arrêter', icon: 'stop' as const, disabled: busy, action: () => action('cancel') }] : []),
    { label: 'Supprimer', icon: 'trash', danger: true, separator: completed || stoppable, disabled: busy || processing, action: () => action('remove') }
  ]
  return <article className="download-item">
    <DownloadCover src={cover} className="download-item-cover" />
    <div className="download-item-main">
      <button className="download-title" onClick={() => go({ page: 'discoverGame', title: task.title })}>{task.title}</button>
      {bar && <progress className={'download-bar' + (task.status === 'error' ? ' bad' : task.status === 'downloading' ? '' : ' paused')} aria-label={`Téléchargement de ${task.title}`} max={100} value={percent} />}
      <span className={'download-item-status' + (tone ? ' ' + tone : '')} role={tone === 'bad' ? 'alert' : undefined}>{status}</span>
      {note && <span className={'download-item-status' + (task.importStatus === 'error' ? ' bad' : '')}>{note}</span>}
    </div>
    <div className="download-item-actions">
      {primary && (task.status === 'downloading' || task.status === 'paused'
        ? <button className="btn btn-sm btn-icon" aria-label={primary.action === 'pause' ? 'Mettre en pause' : 'Reprendre'} title={primary.label} disabled={busy} onClick={() => action(primary.action)}><Icon name={primary.action === 'pause' ? 'pause' : 'play'} size={15} /></button>
        : <button className="btn btn-sm" disabled={busy} onClick={() => action(primary.action)}>{primary.label}</button>)}
      {task.gameId && <button className="btn btn-sm btn-primary" onClick={() => go({ page: 'game', id: task.gameId! })}>Voir le jeu</button>}
      {completed && !task.gameId && !processing && <button className="btn btn-sm" disabled={busy} onClick={() => action('import')}>Extraire et scanner</button>}
      {task.status === 'error' && <button className="btn btn-sm btn-icon" aria-label="Ouvrir l’hébergeur" title="Ouvrir l’hébergeur" disabled={busy} onClick={() => action('host')}><Icon name="external" size={15} /></button>}
      <ActionMenu small label={<Icon name="more" size={16} />} ariaLabel={`Autres actions : ${task.title}`} items={menu} />
    </div>
    {task.archiveIntegrity === 'error' && <p className="download-error download-item-wide">Intégrité de décompression : extraction échouée, contenu non ajouté.</p>}
    {task.archiveCleanupError && <p className="download-error download-item-wide">{task.archiveCleanupError}</p>}
    {completed && <details className="download-details download-item-wide" open={task.virusTotal?.status === 'flagged' || task.importStatus === 'blocked' || undefined}>
      <summary>Vérification et fichier</summary>
      <VirusTotalStatus task={task} busy={busy} action={action} />
      {task.archiveIntegrity && task.archiveIntegrity !== 'error' && <small className="muted">Intégrité de décompression : {task.archiveIntegrity === 'passed' ? 'extraction terminée sans erreur signalée' : 'contrôle en cours pendant l’extraction'}</small>}
      {task.archiveDeleted && <small className="muted">Archive supprimée après extraction réussie.</small>}
      <small className="dim selectable download-path">{task.archiveDeleted ? `Dossier du jeu : ${task.gameFolder}` : `Fichier : ${task.path}`}</small>
    </details>}
  </article>
}

const FOLDER_HELP = 'Pour les jeux PC, un sous-dossier est créé par jeu. Après extraction et scan réussis, les archives sont supprimées. Le jeu est ajouté automatiquement si un exécutable jouable est trouvé ; un installateur doit d’abord être installé. Les jeux Switch utilisent leur dossier configuré dans Paramètres › Émulation.'

/** Dossier des téléchargements. `compact` : un dossier de la bande « Emplacements » (page Téléchargements), l'explication en infobulle. */
export function DownloadFolder({ compact = false }: { compact?: boolean }) {
  const { state, run } = useApp()
  const [busy, setBusy] = useState(false)
  const folder = state.settings.downloadFolder
  const choose = async () => { setBusy(true); try { await run(window.api.chooseDownloadFolder()) } finally { setBusy(false) } }
  if (compact) return <span className="download-place" title={FOLDER_HELP}>
    <span className="download-place-label">Jeux PC</span>
    <span className="selectable download-path">{folder || 'Aucun dossier choisi'}</span>
    <button className="link" disabled={busy} onClick={choose}>{folder ? 'Changer' : 'Choisir un dossier'}</button>
    {folder && <button className="link" onClick={() => run(window.api.openFolder(folder))}>Ouvrir</button>}
  </span>
  return <section className="download-card" aria-label="Dossier de téléchargement">
    <div className="row between wrap"><div className="download-filename"><strong>Dossier de téléchargement</strong><span className="mono selectable download-path">{folder || 'Choisis un dossier pour tes jeux'}</span></div>
      <div className="row wrap"><button className="btn" disabled={busy} onClick={choose}><Icon name="folder" size={16} />{folder ? 'Changer de dossier' : 'Choisir un dossier'}</button>{folder && <button className="btn" onClick={() => run(window.api.openFolder(folder))}>Ouvrir</button>}</div>
    </div>
    <p className="muted" style={{ margin: 0, fontSize: 13 }}>Un sous-dossier par jeu PC. Les archives sont supprimées après l’extraction.</p>
  </section>
}

export function DownloadSize({ title, fallbackBytes }: { title: string; fallbackBytes?: number }) {
  const { sourcesByTitle, tasks } = useDownloads()
  const matches = sourcesByTitle.get(downloadTitle(title)) ?? []
  const bytes = matches.map(source => tasks.find(t => t.sourceId === source.id && t.total > 0)?.total || source.bytes).filter(n => n > 0)
  const allKnown = bytes.length === matches.length
  const multipart = matches.length > 1 && matches.every(s => s.name.match(/^(.*)\.part\d+\.rar$/i)?.[1]?.toLowerCase() === matches[0].name.match(/^(.*)\.part\d+\.rar$/i)?.[1]?.toLowerCase()) && /\.part\d+\.rar$/i.test(matches[0].name)
  let label = fallbackBytes ? size(fallbackBytes) : 'Non renseigné'
  if (allKnown && bytes.length) label = multipart ? size(bytes.reduce((sum, n) => sum + n, 0)) : Math.min(...bytes) === Math.max(...bytes) ? size(bytes[0]) : `${size(Math.min(...bytes))} – ${size(Math.max(...bytes))}`
  if (!matches.length && !fallbackBytes) return null
  return <div className="stat"><dt className="label-up">Poids</dt><dd style={{ margin: 0 }}><b>{label}</b></dd></div>
}

/**
 * Action unique de la fiche : démarre le fichier ou ouvre le choix des sources.
 * Le suivi des transferts reste dans la page Téléchargements.
 */
export function DownloadHeroButton({ title }: { title: string }) {
  const { sourcesByTitle, tasks, refresh } = useDownloads()
  const { run, toast, go } = useApp()
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const matches = sourcesByTitle.get(downloadTitle(title)) ?? []
  const current = tasks.find(t => matches.some(s => s.id === t.sourceId) && (t.status === 'downloading' || t.status === 'paused' || t.resumable))
  const reveal = () => {
    const progress = document.querySelector<HTMLElement>('[data-game-download]')
    if (progress) { progress.scrollIntoView({ behavior: 'smooth', block: 'center' }); progress.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }) }
    else go({ page: 'downloads' })
  }
  const start = async (source: (typeof matches)[number]) => {
    setChoosing(false); setBusy(true)
    try { await run(window.api.downloadStart(source.id)); await refresh(); if (!source.direct) toast('Lien ouvert chez l’hébergeur.') } finally { setBusy(false) }
  }
  return <><button className="btn btn-play" disabled={!matches.length || busy} onClick={() => {
    if (matches.length > 1) setChoosing(true)
    else if (current) reveal()
    else void start(matches[0])
  }}><Icon name="inbox" size={16} />{current ? 'Voir le téléchargement' : !matches.length ? 'Aucun lien' : 'Télécharger'}</button>
    {choosing && createPortal(<div className="overlay" onMouseDown={e => e.target === e.currentTarget && setChoosing(false)} onKeyDown={e => e.key === 'Escape' && setChoosing(false)}><div className="modal fade-in" role="dialog" aria-modal="true" aria-label="Choisir le téléchargement"><div className="row between"><h2>Choisir le téléchargement</h2><button className="btn btn-sm" autoFocus onClick={() => setChoosing(false)}>Fermer</button></div>{matches.map(source => <button className="btn" key={source.id} onClick={() => void start(source)}>{source.name} · {source.bytes ? size(source.bytes) : 'Taille inconnue'}</button>)}</div></div>, document.body)}
  </>
}
