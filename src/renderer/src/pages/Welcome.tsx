import { useApp } from '../lib/app'
import { Icon } from '../components/Icon'
import { Keys } from '../components/settings/KeysSettings'

export function Welcome() {
  const { state, run } = useApp()
  const finish = () => run(window.api.updateSettings({ onboarded: true }))
  return (
    <div className="main">
      <div className="welcome fade-in">
        <span className="brand-mark" style={{ width: 52, height: 52, borderRadius: 15 }}>
          <Icon name="play" size={22} />
        </span>
        <h1>Bienvenue dans AppJeux</h1>
        <p className="muted" style={{ margin: 0, fontSize: 16, lineHeight: 1.6 }}>
          Tous tes jeux installés, réunis au même endroit avec leur jaquette, leur présentation, leur config requise et ton temps de jeu.
        </p>

        <div className="card">
          <div className="step">
            <span className="step-n">1</span>
            <div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <b style={{ fontSize: 16 }}>Indique où sont installés tes jeux</b>
              <span className="muted">Par exemple D:\Jeux : chaque sous-dossier sera proposé comme jeu dans « À valider ».</span>
              <div className="row wrap">
                <button className="btn btn-primary" onClick={() => run(window.api.addLibraryFolder())}>
                  <Icon name="folder" size={16} /> Ajouter un dossier de bibliothèque
                </button>
                {state.settings.libraryFolders.map((f) => (
                  <span key={f.path} className="pill ok mono">
                    {f.path}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="step">
            <span className="step-n">2</span>
            <div className="grow">
              <b style={{ fontSize: 16 }}>Facultatif : de plus belles fiches</b>
              <div style={{ marginTop: 12 }}>
                <Keys compact />
              </div>
            </div>
          </div>
        </div>

        <div className="row wrap">
          <button className="btn btn-primary" style={{ height: 48, padding: '0 28px' }} onClick={finish}>
            {state.settings.libraryFolders.length ? 'Voir mes jeux' : 'Continuer'}
          </button>
          <button className="btn" style={{ height: 48 }} onClick={finish}>
            Plus tard
          </button>
        </div>
      </div>
    </div>
  )
}
