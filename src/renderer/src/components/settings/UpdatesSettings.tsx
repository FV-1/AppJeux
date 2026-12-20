// Paramètres : Updates (extrait de pages/Settings.tsx).
import { useEffect, useState } from 'react'
import { useApp } from '../../lib/app'
import { ago } from '../../lib/format'
import { Icon } from '../Icon'

export function Updates() {
  const { state, run } = useApp()
  const u = state.update
  const [folder, setFolder] = useState('')
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    void window.api.updatesFolder().then(setFolder)
  }, [state.settings.updatesFolder])

  return (
    <>
      <div className="row between wrap">
        <h2 className="card-title">
          Mises à jour
        </h2>
        {u.available ? <span className="pill ok">Version {u.available.version} disponible</span> : <span className="pill" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>À jour</span>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Version installée : <b style={{ color: 'var(--text)' }}>{u.current}</b>
        {u.checkedAt ? ` · vérifiée ${ago(u.checkedAt).toLowerCase()}` : ''}
      </p>
      {u.error && <span className="pill bad">{u.error}</span>}
      {u.available?.notes && (
        <p style={{ margin: 0, whiteSpace: 'pre-line', color: 'var(--soft)' }}>
          <b>Nouveautés :</b> {u.available.notes}
        </p>
      )}
      {u.available && (
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {u.available.source === 'github' ? 'Trouvée sur GitHub : l’installateur sera téléchargé puis vérifié avant l’installation.' : 'Trouvée dans le dossier de publication.'}
        </p>
      )}
      {u.downloading !== undefined && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="muted" style={{ fontSize: 13 }}>Téléchargement de l’installateur… {u.downloading} %</span>
          <div className="bar">
            <i style={{ width: `${u.downloading}%` }} />
          </div>
        </div>
      )}
      <div className="row wrap">
        <button
          className="btn"
          disabled={checking}
          onClick={async () => {
            setChecking(true)
            const s = await run(window.api.checkUpdates())
            setChecking(false)
            if (s && !s.available && !s.error) void run(Promise.resolve(), 'AppJeux est à jour')
          }}
        >
          <Icon name="refresh" size={16} className={checking ? 'spin' : ''} /> Vérifier maintenant
        </button>
        {u.available && (
          <button className="btn btn-primary" disabled={!!state.running || u.downloading !== undefined} onClick={() => run(window.api.installUpdate())}>
            {u.available.source === 'github' ? 'Télécharger' : 'Installer'} la version {u.available.version} et redémarrer
          </button>
        )}
      </div>
      <details className="settings-more">
        <summary>Options avancées</summary>
        <p>
          AppJeux vérifie au démarrage, toutes les 15 minutes et quand tu reviens sur l’appli : le dossier de publication (une version publiée est vue en quelques secondes) et les releases GitHub (au plus toutes les 10 minutes, sauf « Vérifier maintenant »).
        </p>
        <label className="field">
          Dossier de publication des mises à jour
          <span className="field-row">
            <input
              className="input mono"
              defaultValue={state.settings.updatesFolder}
              placeholder={folder}
              onBlur={(e) => e.target.value !== state.settings.updatesFolder && run(window.api.updateSettings({ updatesFolder: e.target.value.trim() }))}
            />
            <button className="btn" onClick={() => run(window.api.openFolder(folder))}>
              Ouvrir
            </button>
          </span>
        </label>
      </details>
    </>
  )
}
