// Réglages d'un jeu émulé (fiche › Réglages) : console, émulateur, fichier et état. Le reste (graphismes,
// manette, sauvegardes, firmware) se règle dans l'émulateur lui-même.
import { useCallback, useEffect, useState } from 'react'
import { EMULATOR_NAMES, SYSTEM_NAMES, type EmulatorStatus, type Game } from '@shared/types'
import { useApp } from '../lib/app'
import { size } from '../lib/format'
import { Icon } from './Icon'

/** État des émulateurs, relu à la demande (`refresh`) et quand la bibliothèque change. */
export function useEmulators(): { list: EmulatorStatus[] | null; refresh: () => void } {
  const { state } = useApp()
  const [list, setList] = useState<EmulatorStatus[] | null>(null)
  const refresh = useCallback(() => void window.api.emulators().then(setList, () => setList([])), [])
  const paths = JSON.stringify(state.settings.emulation?.emulators ?? {})
  useEffect(refresh, [refresh, paths])
  return { list, refresh }
}

export const EMU_STATE_TEXT: Record<EmulatorStatus['state'], { label: string; cls: string }> = {
  ok: { label: 'Détecté', cls: 'ok' },
  missing: { label: 'Introuvable', cls: 'bad' },
  invalid: { label: 'Exécutable invalide', cls: 'bad' },
  'not-configured': { label: 'Non configuré', cls: 'warn' }
}

export function EmulationCard({ game: g }: { game: Game }) {
  const { go, run } = useApp()
  const { list } = useEmulators()
  const emu = g.emulation!
  const status = list?.find((e) => e.id === emu.emulatorId)
  return (
    <div className="card" style={{ flex: '1 1 420px', minWidth: 0 }}>
      <h3 className="card-title">Émulation</h3>
      <dl className="info-list">
        <dt>Plateforme</dt>
        <dd>{SYSTEM_NAMES[emu.system]}</dd>
        <dt>Émulateur</dt>
        <dd className="row" style={{ gap: 8 }}>
          {EMULATOR_NAMES[emu.emulatorId]}
          {status && <span className={'pill ' + EMU_STATE_TEXT[status.state].cls}>{EMU_STATE_TEXT[status.state].label}</span>}
        </dd>
        <dt>Fichier</dt>
        <dd className="row" style={{ gap: 8 }}>
          {emu.format.toUpperCase()} · {size(g.sizeBytes)}
          <span className={'pill ' + (g.missing ? 'bad' : 'ok')}>{g.missing ? 'Introuvable' : 'Disponible'}</span>
        </dd>
        {emu.titleId && (
          <>
            <dt>Identifiant de titre</dt>
            <dd className="mono selectable">{emu.titleId}</dd>
          </>
        )}
        {emu.version && (
          <>
            <dt>Version</dt>
            <dd>{emu.version}</dd>
          </>
        )}
      </dl>
      {status && status.state !== 'ok' && <p className="muted" style={{ margin: 0 }}>{status.message}</p>}
      <div className="row wrap" style={{ gap: 8 }}>
        <button className="btn btn-sm" onClick={() => go({ page: 'settings', section: 'emulation' })}>
          <Icon name="sliders" size={15} /> Configurer l’émulateur
        </button>
        {g.missing && (
          <button className="btn btn-sm" onClick={() => run(window.api.relocateGame(g.id))}>
            <Icon name="folder" size={15} /> Retrouver le fichier
          </button>
        )}
      </div>
      <span className="dim" style={{ fontSize: 12.5 }}>
        « Jouer » ouvre {EMULATOR_NAMES[emu.emulatorId]} directement sur le jeu. Graphismes, manette (DualSense comprise), sauvegardes et firmware se règlent dans {EMULATOR_NAMES[emu.emulatorId]}. Le Temps de jeu compte dès que le jeu est affiché et s’arrête quand il est quitté.
      </span>
    </div>
  )
}
