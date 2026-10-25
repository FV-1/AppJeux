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
        <h2 className="sec" style={{ fontSize: 18 }}>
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
          <button className="btn btn-primary" disabled={!!state.running} onClick={() => run(window.api.installUpdate())}>
            Installer la version {u.available.version} et redémarrer
          </button>
        )}
      </div>
      <details className="settings-more">
        <summary>Options avancées</summary>
        <p>AppJeux vérifie au démarrage puis toutes les 6 heures.</p>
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
