// Section « Compatibilité manette » des réglages d'un jeu : DualSense détectée, mode choisi et mode
// appliqué au lancement, outils disponibles (DS4Windows, ViGEmBus, HidHide) et risques de double entrée.
import { useEffect, useState } from 'react'
import { CONTROLLER_MODE_LABELS, CONTROLLER_MODES, type CompatPlan, type CompatStatus, type ControllerMode, type Game } from '@shared/types'
import { useApp } from '../lib/app'
import { errorMessage } from '../lib/format'
import { Icon } from './Icon'
import { Select } from './Select'

const MODE_HINTS: Record<ControllerMode, string> = {
  auto: 'Choisi d’après le jeu et les outils installés',
  native: 'Communication directe, sans émulation',
  xinput: 'DS4Windows ouvert le temps de la partie',
  steam: 'Jeux Steam seulement'
}

const STATE_TEXT: Record<CompatPlan['state'], [string, string]> = {
  ready: ['Prêt', 'ok'],
  unavailable: ['Indisponible', 'warn'],
  conflict: ['Conflit', 'bad']
}

type Loaded = { plan: CompatPlan; status: CompatStatus }

/** Plan de compatibilité d'un jeu, relu quand son mode change. */
export function useControllerPlan(game: Game): { data: Loaded | null; error: string | null; loading: boolean; reload: (force?: boolean) => Promise<void> } {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const reload = async (force = false) => {
    setLoading(true)
    try {
      setData(await window.api.controllerPlan(game.id, force))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, game.controllerMode, game.fiche?.controller, game.fiche?.dualsense])
  return { data, error, loading, reload }
}

/** Libellé de l'outil trouvé : « DS4Windows 3.0.18 » ou « DS4Windows Nexus 1.0.2 ». */
export const ds4Name = (ds4: CompatStatus['tools']['ds4windows']) => `DS4Windows${ds4.nexus ? ' Nexus' : ''}${ds4.version ? ' ' + ds4.version : ''}`

export function deviceText(status: CompatStatus): string {
  const d = status.devices[0]
  if (!d) return 'Aucune DualSense branchée'
  const link = d.connection === 'usb' ? 'USB' : d.connection === 'bluetooth' ? 'Bluetooth' : 'connexion inconnue'
  return `${d.model} · ${link}${status.devices.length > 1 ? ` (+${status.devices.length - 1})` : ''}`
}

export function ControllerCompatCard({ game: g }: { game: Game }) {
  const { run } = useApp()
  const { data, error, loading, reload } = useControllerPlan(g)
  const [details, setDetails] = useState(false)
  const mode = g.controllerMode ?? 'auto'
  const status = data?.status
  const plan = data?.plan
  const tools = status?.tools
  const ds4 = tools?.ds4windows
  const state: [string, string] = error || status?.error ? ['Erreur', 'bad'] : !plan ? ['Chargement…', ''] : STATE_TEXT[plan.state]

  return (
    <section className="card compat-card" aria-busy={loading}>
      <div className="row between">
        <h3 className="card-title">Compatibilité manette</h3>
        <span className={'pill ' + state[1]}>{state[0]}</span>
      </div>
      <div className="field">
        <span>
          Mode pour ce jeu <small className="muted">· {MODE_HINTS[mode]}. Le choix est mémorisé pour ce jeu.</small>
        </span>
        <Select
          ariaLabel="Mode de compatibilité manette"
          width="100%"
          value={mode}
          onChange={(v) => run(window.api.updateGame(g.id, { controllerMode: v === 'auto' ? undefined : v }))}
          options={CONTROLLER_MODES.map((m) => ({ value: m, label: CONTROLLER_MODE_LABELS[m] }))}
        />
      </div>
      {(error || status?.error) && <p className="download-error">{error ?? status?.error}</p>}
      {plan && status && (
        <>
          <dl className="compat-grid">
            <dt>Manette</dt>
            <dd>{deviceText(status)}</dd>
            <dt>Au lancement</dt>
            <dd>
              {CONTROLLER_MODE_LABELS[plan.mode]}
              {plan.requested === 'auto' && plan.ambiguous && <span className="pill warn compat-tag">À confirmer</span>}
            </dd>
            <dt>Traduction XInput</dt>
            <dd>
              {!ds4?.path ? 'DS4Windows introuvable' : `${ds4Name(ds4)} · ${ds4.running ? (ds4.managed ? 'ouvert par AppJeux' : 'déjà ouvert') : 'fermé'}`}
              {ds4?.nexus ? !tools?.usbip && ' · USB/IP absent' : !tools?.vigem && ' · ViGEmBus inactif'}
            </dd>
            <dt>Manette virtuelle</dt>
            <dd>{tools?.virtualXbox ? `${tools.virtualXbox} manette${tools.virtualXbox > 1 ? 's' : ''} Xbox virtuelle${tools.virtualXbox > 1 ? 's' : ''}` : 'Aucune'}</dd>
          </dl>
          {[...plan.reasons].map((r) => (
            <p key={r} className="muted compat-line">
              {r}
            </p>
          ))}
          {plan.warnings.map((w) => (
            <p key={w} className="compat-warning">
              <Icon name="warn" size={15} /> {w}
            </p>
          ))}
        </>
      )}
      <div className="row wrap">
        <button
          className="btn btn-sm"
          disabled={loading}
          onClick={async () => {
            setDetails(true)
            await reload(true)
          }}
        >
          <Icon name="refresh" size={15} className={loading ? 'spin' : ''} /> Diagnostic
        </button>
        {details && (
          <button className="btn btn-sm" onClick={() => setDetails(false)}>
            Masquer le détail
          </button>
        )}
      </div>
      {details && tools && (
        <ul className="compat-details">
          <li>{ds4?.nexus ? 'DS4Windows Nexus' : 'DS4Windows'} : {ds4?.path ? `${ds4.path} (version ${ds4.version ?? 'inconnue'}${ds4.commands ? ', commandes -command prises en charge' : ', fermé par sa fenêtre en fin de partie'})` : 'introuvable dans Program Files, AppData, les programmes ouverts et l’emplacement choisi (Paramètres › Manette)'}</li>
          <li>ViGEmBus : {tools.vigem ? 'actif' : 'absent ou arrêté'}{ds4?.nexus ? ' (non utilisé par Nexus)' : ''}</li>
          <li>USB/IP (VIIPER) : {tools.usbip ? 'présent' : 'absent'}{ds4?.path && !ds4.nexus ? ' (non utilisé par le DS4Windows classique)' : ''}</li>
          <li>
            HidHide :{' '}
            {!tools.hidhide.installed
              ? 'non installé'
              : `${tools.hidhide.running ? 'actif' : 'arrêté'} · masquage ${tools.hidhide.cloaking == null ? 'inconnu' : tools.hidhide.cloaking ? 'activé' : 'désactivé'} · DualSense ${tools.hidhide.dualSenseHidden == null ? '?' : tools.hidhide.dualSenseHidden ? 'masquée' : 'non masquée'} · DS4Windows ${tools.hidhide.ds4windowsAllowed == null ? '?' : tools.hidhide.ds4windowsAllowed ? 'autorisé' : 'non autorisé'}`}
          </li>
          <li>Steam : {tools.steamRunning ? 'ouvert' : 'fermé'}{g.platform === 'steam' ? ' · jeu lancé par Steam (Steam Input possible)' : ' · jeu hors Steam (Steam Input non applicable)'}</li>
          <li>Autres remappeurs : {tools.remappers.length ? tools.remappers.join(', ') : 'aucun'}</li>
          <li className="dim">Lecture seule : AppJeux n’installe aucun pilote et ne modifie pas HidHide.</li>
        </ul>
      )}
    </section>
  )
}
