// Ajout manuel d'un jeu émulé : système, Fichier de jeu (NSP / XCI), émulateur, nom et jaquette, puis validation.
// Le fichier est lu par le processus principal ; il n'est ni copié ni déplacé.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { EMULATOR_NAMES, SYSTEM_NAMES, type EmuFileInfo, type EmulatorStatus, type EmuSystem } from '@shared/types'
import { useApp } from '../lib/app'
import { size } from '../lib/format'
import { Icon } from './Icon'
import { Select } from './Select'

const CONTENT_TEXT = {
  update: 'Ce fichier est une mise à jour, pas un jeu : installe-la dans Eden (Fichier › Installer des fichiers).',
  dlc: 'Ce fichier est un contenu additionnel, pas un jeu : installe-le dans Eden (Fichier › Installer des fichiers).'
}

export function AddEmulatedGame({ onClose }: { onClose: () => void }) {
  const { run, go, state } = useApp()
  const [system, setSystem] = useState<EmuSystem>('switch')
  const [info, setInfo] = useState<EmuFileInfo | null>(null)
  const [name, setName] = useState('')
  const [cover, setCover] = useState<string | null>(null)
  const [emulator, setEmulator] = useState<EmulatorStatus | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.api.emulators().then((list) => setEmulator(list.find((e) => e.systems.includes(system)) ?? null), () => undefined)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [system, onClose])

  const pick = async () => {
    const r = await run(window.api.emuPickGame(system))
    if (!r) return
    setInfo(r)
    setName(r.name)
  }
  const duplicate = info?.duplicateOf ? state.games.find((g) => g.id === info.duplicateOf) : undefined
  const blocked = !info || info.content === 'update' || info.content === 'dlc'

  const submit = async () => {
    if (!info || blocked) return
    setBusy(true)
    const id = await run(window.api.emuAddGame(info.file, name), duplicate ? undefined : `${name || info.name} ajouté à ta bibliothèque`)
    if (id && cover) await run(window.api.setCustomImage(id, 'cover', cover))
    setBusy(false)
    if (id) {
      onClose()
      go({ page: 'game', id })
    }
  }

  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal fade-in" role="dialog" aria-modal="true" aria-label="Ajouter un jeu émulé">
        <div className="row between">
          <h2>Ajouter un jeu émulé</h2>
          <button className="btn btn-sm" aria-label="Fermer" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="field-row">
          <label className="field grow">
            Plateforme
            <Select ariaLabel="Plateforme" value={system} onChange={(v) => { setSystem(v); setInfo(null) }} options={(Object.keys(SYSTEM_NAMES) as EmuSystem[]).map((s) => ({ value: s, label: SYSTEM_NAMES[s] }))} />
          </label>
          <label className="field grow">
            Émulateur
            <span className="input" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {emulator ? EMULATOR_NAMES[emulator.id] : '…'}
              {emulator && <span className={'pill ' + (emulator.state === 'ok' ? 'ok' : 'bad')} style={{ fontSize: 11.5 }}>{emulator.state === 'ok' ? 'Détecté' : 'Introuvable'}</span>}
            </span>
          </label>
        </div>
        {emulator && emulator.state !== 'ok' && (
          <p className="muted" style={{ margin: 0 }}>
            {emulator.message}{' '}
            <button className="link" onClick={() => { onClose(); go({ page: 'settings', section: 'emulation' }) }}>
              Paramètres › Émulation
            </button>
          </p>
        )}
        <div className="field">
          Fichier du jeu (NSP ou XCI)
          <span className="field-row">
            <span className="input mono" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }} title={info?.file}>
              {info?.file ?? 'Aucun fichier choisi'}
            </span>
            <button className="btn" onClick={pick}>
              <Icon name="folder" size={16} /> Choisir…
            </button>
          </span>
          {info && (
            <small className="muted">
              {info.format.toUpperCase()} · {size(info.sizeBytes)}
              {info.titleId ? ` · ${info.titleId}` : ' · identifiant de titre inconnu'}
              {info.version ? ` · ${info.version}` : ''}
            </small>
          )}
        </div>
        {info && (info.content === 'update' || info.content === 'dlc') && <p className="pill bad" style={{ whiteSpace: 'normal', margin: 0 }}>{CONTENT_TEXT[info.content]}</p>}
        {duplicate && <p className="pill" style={{ whiteSpace: 'normal', margin: 0 }}>Déjà dans ta bibliothèque : « {duplicate.customName || duplicate.fiche?.title} ». Valider ouvre sa fiche.</p>}
        {info && !blocked && !duplicate && (
          <>
            <label className="field">
              Nom du jeu
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              <small className="muted">La Fiche (présentation, visuels) est cherchée sur IGDB d’après ce nom ; elle se change ensuite dans les Réglages du jeu.</small>
            </label>
            <div className="field">
              Jaquette (facultatif)
              <span className="field-row">
                <span className="input mono" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>{cover ?? 'Celle de la Fiche trouvée'}</span>
                <button
                  className="btn"
                  onClick={async () => {
                    const f = await run(window.api.pickFile('image'))
                    if (f) setCover(f)
                  }}
                >
                  <Icon name="image" size={16} /> Image…
                </button>
              </span>
            </div>
          </>
        )}
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn btn-primary" disabled={blocked || busy} onClick={submit}>
            <Icon name="check" size={16} /> {duplicate ? 'Ouvrir sa fiche' : 'Valider l’importation'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
