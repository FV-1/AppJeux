import { useState } from 'react'
import { useApp } from '../lib/app'
import { Icon } from './Icon'

/** Bannière affichée quand une nouvelle version d'AppJeux est publiée. */
export function UpdateBanner() {
  const { state, run } = useApp()
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [installing, setInstalling] = useState(false)
  const next = state.update.available
  const downloading = state.update.downloading
  if (!next || dismissed === next.version) return null
  return (
    <div className="update-banner fade-in" role="status">
      <span className="update-dot">
        <Icon name="refresh" size={16} />
      </span>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <b>AppJeux {next.version} est disponible</b>
        <span className="muted" style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {next.notes || `Tu utilises la version ${state.update.current}.`}
        </span>
      </span>
      <button className="btn btn-sm" onClick={() => setDismissed(next.version)}>
        Plus tard
      </button>
      <button
        className="btn btn-sm btn-primary"
        disabled={installing || downloading !== undefined || !!state.running}
        title={state.running ? 'Attends la fin de la Session de jeu' : undefined}
        onClick={async () => {
          setInstalling(true)
          await run(window.api.installUpdate())
          setInstalling(false)
        }}
      >
        {downloading !== undefined ? `Téléchargement… ${downloading} %` : installing ? 'Installation…' : next.source === 'github' ? 'Télécharger et installer' : 'Installer et redémarrer'}
      </button>
    </div>
  )
}
