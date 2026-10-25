// Paramètres : Platform (extrait de pages/Settings.tsx).
import { useState } from 'react'
import { PLATFORM_NAMES, type Platform } from '@shared/types'
import { useApp } from '../../lib/app'
import { Icon } from '../Icon'

export function Platforms() {
  const { state, run, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const s = state.settings
  const count = (p: Platform) => state.games.filter((g) => g.platform === p).length
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Plateformes
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Jeux installés ajoutés automatiquement à chaque Scan.
      </p>
      {(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => (
        <label key={p} className="check-row">
          <span>
            {PLATFORM_NAMES[p]}
            <small>{count(p) ? `${count(p)} jeu${count(p) > 1 ? 'x' : ''} importé${count(p) > 1 ? 's' : ''}` : 'Aucun jeu importé'}</small>
          </span>
          <input
            type="checkbox"
            className="toggle"
            checked={s.importPlatforms[p]}
            onChange={(e) => run(window.api.updateSettings({ importPlatforms: { ...s.importPlatforms, [p]: e.target.checked } }))}
          />
        </label>
      ))}
      <div className="row wrap" style={{ paddingTop: 12 }}>
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const n = await run(window.api.importPlatforms())
            setBusy(false)
            if (n != null) toast(n ? `${n} jeu${n > 1 ? 'x' : ''} importé${n > 1 ? 's' : ''}` : 'Aucun nouveau jeu trouvé')
          }}
        >
          <Icon name="refresh" size={16} className={busy ? 'spin' : ''} /> {busy ? 'Import en cours…' : 'Importer maintenant'}
        </button>
      </div>
      <details className="settings-more" style={{ marginTop: 12 }}>
        <summary>En savoir plus</summary>
        <p>Ces jeux se lancent par leur Plateforme et leur Temps de jeu est compté comme pour les autres. Un jeu retiré de la Bibliothèque n'est plus réimporté : il se réactive dans « Dossiers ignorés ».</p>
      </details>
    </>
  )
}
