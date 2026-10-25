// Paramètres › Général : comptage du temps de jeu, et sauvegarde de la bibliothèque (export, import, copies).
import { useApp } from '../../lib/app'
import { Icon } from '../Icon'
import { Select } from '../Select'

export function PlaytimeSettings() {
  const { state, run } = useApp()
  const s = state.settings
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Temps de jeu
      </h2>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Durée minimale d'une partie
          <small>Plus courte, elle n'est pas comptée : lanceur refermé aussitôt, plantage au démarrage.</small>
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
          <small>Le temps ne compte plus après ce délai sans clavier ni souris (jeu laissé en pause). Une partie jouée uniquement à la manette peut ne pas être vue par Windows : laisse désactivé dans ce cas.</small>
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
          <small>Pour un jeu Steam joué aussi hors AppJeux, le temps relevé par Steam sert de total s'il est plus grand (clé Steam requise).</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.countSteamPlaytime !== false} onChange={(e) => run(window.api.updateSettings({ countSteamPlaytime: e.target.checked }))} />
      </label>
      <p className="dim" style={{ margin: '8px 0 0', fontSize: 12.5 }}>
        La mise en veille du PC n'est jamais comptée : la partie s'arrête à la veille et reprend au réveil.
      </p>
    </>
  )
}

export function BackupSettings() {
  const { run, toast } = useApp()
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Sauvegardes
      </h2>
      <p className="muted" style={{ margin: '0 0 6px', fontSize: 13.5 }}>
        Une copie de la bibliothèque est faite chaque jour (les 7 dernières sont gardées). Si le fichier devient illisible, AppJeux reprend la plus récente tout seul.
      </p>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Exporter ma bibliothèque
          <small>Fiches, temps de jeu, sessions, collections, notes et réglages, dans un seul fichier.</small>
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
          Importer une bibliothèque
          <small>Remplace la bibliothèque actuelle par un export (elle est d'abord copiée dans les sauvegardes).</small>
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
        <span>
          Copies de secours
          <small>Dans le sous-dossier « sauvegardes » du dossier de données.</small>
        </span>
        <button className="btn btn-sm" onClick={() => run(window.api.debugOpen('data'))}>
          <Icon name="folder" size={15} /> Ouvrir
        </button>
      </div>
    </>
  )
}
