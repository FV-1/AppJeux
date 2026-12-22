// Paramètres › Général : comptage du temps de jeu, et sauvegarde de la bibliothèque (export, import, copies).
import { useApp } from '../../lib/app'
import { Icon } from '../Icon'
import { Select } from '../Select'

export function PlaytimeSettings() {
  const { state, run } = useApp()
  const s = state.settings
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Temps de jeu
      </h2>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Durée minimale d'une partie
          <small>Plus courte, elle n'est pas comptée.</small>
        </span>
        <Select
          ariaLabel="Durée minimale d'une partie"
          width={170}
          value={String(s.minSessionSec ?? 60)}
          onChange={(v) => run(window.api.updateSettings({ minSessionSec: Number(v) }))}
          options={[
            { value: '0', label: 'Tout compter' },
            { value: '30', label: '30 secondes' },
            { value: '60', label: '1 minute' },
            { value: '120', label: '2 minutes' },
            { value: '300', label: '5 minutes' }
          ]}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Ne pas compter l'inactivité
          <small>Sans clavier ni souris. À laisser désactivé si tu joues à la manette.</small>
        </span>
        <Select
          ariaLabel="Délai d'inactivité"
          width={170}
          value={String(s.idlePauseMin ?? 0)}
          onChange={(v) => run(window.api.updateSettings({ idlePauseMin: Number(v) }))}
          options={[
            { value: '0', label: 'Désactivé' },
            { value: '10', label: 'Après 10 min' },
            { value: '15', label: 'Après 15 min' },
            { value: '30', label: 'Après 30 min' },
            { value: '60', label: 'Après 1 h' }
          ]}
        />
      </div>
      <label className="check-row">
        <span>
          Reprendre le temps de jeu de Steam
          <small>Quand il est plus grand que celui d'AppJeux.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.countSteamPlaytime !== false} onChange={(e) => run(window.api.updateSettings({ countSteamPlaytime: e.target.checked }))} />
      </label>
    </>
  )
}

export function BackupSettings() {
  const { run, toast } = useApp()
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Sauvegarde de la bibliothèque
      </h2>
      <p className="muted" style={{ margin: '0 0 6px', fontSize: 14 }}>
        Copiée chaque jour, les 7 dernières copies sont gardées.
      </p>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Exporter
          <small>Jeux, temps de jeu, collections, notes et réglages, dans un seul fichier.</small>
        </span>
        <button
          className="btn btn-sm"
          onClick={async () => {
            const path = await run(window.api.exportLibrary())
            if (path) toast(`Bibliothèque exportée : ${path}`)
          }}
        >
          <Icon name="download" size={15} /> Exporter
        </button>
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Importer
          <small>Remplace la bibliothèque actuelle, qui est copiée avant.</small>
        </span>
        <button
          className="btn btn-sm"
          onClick={async () => {
            if (await run(window.api.importLibrary())) toast('Bibliothèque importée')
          }}
        >
          <Icon name="undo" size={15} /> Importer
        </button>
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Copies quotidiennes</span>
        <button className="btn btn-sm" onClick={() => run(window.api.debugOpen('data'))}>
          <Icon name="folder" size={15} /> Ouvrir
        </button>
      </div>
    </>
  )
}
