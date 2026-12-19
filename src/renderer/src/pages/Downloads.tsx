import { useEffect, useState } from 'react'
import type { DiscoverState, DownloadTask } from '@shared/types'
import { canClearDownloadHistory } from '@shared/downloadControls'
import { downloadTitle, useDownloads } from '../lib/downloads'
import { downloadGroups, downloadSummary } from '../lib/downloadView'
import { visual } from '../lib/visual'
import { useApp } from '../lib/app'
import { DownloadFeatured, DownloadFolder, DownloadItem } from '../components/Downloads'

/** Jaquettes de Découvrir par titre : lues une fois, puis gardées pour les visites suivantes. */
let discoverCovers: Map<string, string> | null = null
function useDiscoverCovers() {
  const [covers, setCovers] = useState(discoverCovers)
  useEffect(() => {
    let alive = true
    Promise.resolve()
      .then(() => window.api.discoverState())
      .then((d: DiscoverState | undefined) => {
        const map = new Map<string, string>()
        for (const item of d?.items ?? []) {
          const src = item.cover ?? item.header
          if (src) map.set(downloadTitle(item.title), src)
        }
        discoverCovers = map
        if (alive) setCovers(map)
      }, () => undefined)
    return () => { alive = false }
  }, [])
  return covers
}

/**
 * Page Téléchargements (proposition B du 19/12/2026) : le transfert en cours en grand, avec son débit récent,
 * puis « À suivre » et « Terminés » côte à côte, et les emplacements des jeux sur une ligne.
 */
export function DownloadsPage() {
  const { tasks, error, refresh } = useDownloads()
  const { go, run, state } = useApp()
  const covers = useDiscoverCovers()
  const [clearing, setClearing] = useState(false)
  const clearHistory = async () => {
    setClearing(true)
    try { await run(window.api.downloadClearHistory()); await refresh() } finally { setClearing(false) }
  }
  // Jeu déjà ajouté : sa jaquette de la bibliothèque ; sinon celle de Découvrir.
  const coverOf = (task: DownloadTask) => {
    const game = task.gameId ? state.games.find(g => g.id === task.gameId) : undefined
    return (game && visual(game, 'cover')) || covers?.get(downloadTitle(task.title))
  }
  const { featured, next, done } = downloadGroups(tasks)
  const switchFolder = state.settings.emulation?.folders.find(f => f.system === 'switch')?.path
  return <div className="page downloads-page">
    <div className="page-head"><div><h1>Téléchargements</h1><p className="sub">{downloadSummary(tasks)}</p></div><button className="btn" onClick={() => go({ page: 'discover' })}>Parcourir Découvrir</button></div>
    {error && <p role="alert" className="download-error">{error}</p>}
    {!tasks.length && <div className="empty downloads-empty"><strong>Aucun téléchargement</strong><span>Choisis un jeu dans Découvrir, puis clique sur Télécharger.</span></div>}
    {featured && <DownloadFeatured task={featured} cover={coverOf(featured)} />}
    {(next.length > 0 || done.length > 0) && <div className="download-columns">
      {next.length > 0 && <section className="download-group">
        <h2>À suivre <span className="download-count">{next.length}</span></h2>
        {next.map(task => <DownloadItem key={task.id} task={task} cover={coverOf(task)} />)}
      </section>}
      {done.length > 0 && <section className="download-group">
        <div className="download-group-head">
          <h2>Terminés <span className="download-count">{done.length}</span></h2>
          {tasks.some(canClearDownloadHistory) && <button className="link" disabled={clearing} onClick={clearHistory}>Effacer l’historique</button>}
        </div>
        {done.map(task => <DownloadItem key={task.id} task={task} cover={coverOf(task)} />)}
      </section>}
    </div>}
    <section className="download-places" aria-label="Emplacements">
      <span className="download-places-title">Emplacements</span>
      <DownloadFolder compact />
      <span className="download-place">
        <span className="download-place-label">Jeux Switch (Eden)</span>
        <span className="selectable download-path">{switchFolder || 'À choisir au premier téléchargement Switch'}</span>
        <button className="link" onClick={() => go({ page: 'settings', section: 'emulation' })}>Changer</button>
      </span>
    </section>
    <p className="dim" style={{ fontSize: 13 }}>Les transferts continuent fenêtre fermée ; quitter AppJeux les interrompt.</p>
  </div>
}
