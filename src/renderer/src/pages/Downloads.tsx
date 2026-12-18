import { useState } from 'react'
import { downloadBytes, useDownloads } from '../lib/downloads'
import { useApp } from '../lib/app'
import { DownloadFolder, DownloadProgress } from '../components/Downloads'
import { canClearDownloadHistory } from '@shared/downloadControls'
import { Icon } from '../components/Icon'

export function DownloadsPage() {
  const { tasks, error, refresh } = useDownloads()
  const { go, run, state } = useApp()
  const [filter, setFilter] = useState('all')
  const [clearing, setClearing] = useState(false)
  const clearHistory = async () => {
    setClearing(true)
    try { await run(window.api.downloadClearHistory()); await refresh() } finally { setClearing(false) }
  }
  const active = tasks.filter(t => t.status === 'downloading' || t.status === 'paused' || t.resumable || t.importStatus === 'waiting' || t.importStatus === 'checking' || t.importStatus === 'extracting' || t.importStatus === 'scanning')
  const shown = tasks.filter(t => filter === 'all' || (filter === 'active' ? active.includes(t) : t.status === 'completed'))
  return <div className="page downloads-page">
    <div className="page-head"><div><h1>Téléchargements</h1><p className="sub">{active.length ? `${active.length} en cours · ${downloadBytes(tasks.reduce((n, t) => n + (t.status === 'downloading' ? t.speed : 0), 0))}/s` : 'Aucun transfert en cours'}</p></div><button className="btn" onClick={() => go({ page: 'discover' })}>Parcourir Découvrir</button></div>
    <section className="card download-places" aria-label="Emplacements">
      <h2 className="card-title">Emplacements</h2>
      <DownloadFolder compact />
      <div className="download-place"><span className="download-place-label"><Icon name="gamepad" size={16} /> Jeux Switch (Eden)</span><span className="selectable download-path">{state.settings.emulation?.folders.find(f => f.system === 'switch')?.path || 'À choisir au premier téléchargement Switch'}</span><span className="download-place-actions"><button className="link" onClick={() => go({ page: 'settings', section: 'emulation' })}>Changer</button></span></div>
    </section>
    {/* Onglets seulement quand il y a des transferts à trier. */}
    {tasks.length > 0 && <div className="row between wrap"><div className="tabs">{[['all', 'Tous'], ['active', 'En cours'], ['completed', 'Terminés']].map(([value, label]) => <button key={value} className={'tab' + (filter === value ? ' on' : '')} onClick={() => setFilter(value)}>{label}</button>)}</div>{tasks.some(canClearDownloadHistory) && <button className="btn btn-sm" disabled={clearing} onClick={clearHistory}>Effacer l’historique</button>}</div>}
    {error && <p role="alert" className="download-error">{error}</p>}
    {!shown.length && <div className="empty downloads-empty"><strong>Aucun téléchargement {filter === 'active' ? 'en cours' : filter === 'completed' ? 'terminé' : ''}</strong><span>Choisis un jeu dans Découvrir, puis clique sur Télécharger.</span></div>}
    {shown.map(task => <article className="download-card" key={task.id}>
      <div className="row between wrap"><div className="download-filename"><button className="download-title" onClick={() => go({ page: 'discoverGame', title: task.title })}>{task.title}</button><span className="muted selectable">{task.name}</span></div></div>
      <DownloadProgress task={task} />
    </article>)}
    <p className="dim" style={{ fontSize: 13 }}>Les transferts continuent fenêtre fermée ; quitter AppJeux les interrompt.</p>
  </div>
}
