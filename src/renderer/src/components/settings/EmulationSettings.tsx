// Paramètres › Émulation : émulateurs installés, dossiers de jeux émulés, options de lancement.
import { useState } from 'react'
import { SYSTEM_NAMES, type EmulationSettings as ES, type EmuSystem } from '@shared/types'
import { useApp } from '../../lib/app'
import { ago } from '../../lib/format'
import { Icon } from '../Icon'
import { EMU_STATE_TEXT, useEmulators } from '../EmulationCard'

export function Emulators() {
  const { run, toast } = useApp()
  const { list, refresh } = useEmulators()
  const [busy, setBusy] = useState(false)
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Émulateurs
      </h2>
      {!list && <p className="muted">Lecture…</p>}
      {list?.map((e) => (
        <div key={e.id} className="folder-row" style={{ alignItems: 'flex-start' }}>
          <span className="folder-ico">
            <Icon name="gamepad" />
          </span>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <span>
              <b>{e.systems.map((s) => SYSTEM_NAMES[s]).join(', ')}</b> · {e.name}{' '}
              <span className={'pill ' + EMU_STATE_TEXT[e.state].cls} style={{ marginLeft: 6 }}>
                {EMU_STATE_TEXT[e.state].label}
              </span>
            </span>
            <span className="mono selectable" style={{ fontSize: 13, wordBreak: 'break-all' }}>{e.path ?? 'Aucun chemin'}</span>
            {e.state !== 'ok' && e.message && <span className="dim" style={{ fontSize: 13 }}>{e.message}</span>}
            <span className="row wrap" style={{ gap: 8, paddingTop: 4 }}>
              <button
                className="btn btn-sm"
                onClick={async () => {
                  const s = await run(window.api.emulatorPick(e.id))
                  if (s) toast(`${s.name} : ${EMU_STATE_TEXT[s.state].label.toLowerCase()}`)
                  refresh()
                }}
              >
                <Icon name="folder" size={15} /> Modifier le chemin
              </button>
              {e.state !== 'ok' && <button
                className="btn btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  const s = await run(window.api.emulatorDetect(e.id))
                  setBusy(false)
                  if (s) toast(s.state === 'ok' ? `${s.name} détecté` : `${s.name} introuvable dans les emplacements courants`, s.state !== 'ok')
                  refresh()
                }}
              >
                <Icon name="search" size={15} /> Détecter
              </button>}
              {e.state === 'ok' && <button className="btn btn-sm" onClick={() => run(window.api.emulatorTest(e.id), `${e.name} ouvert`)}>
                <Icon name="play" size={15} /> Tester
              </button>}
            </span>
          </span>
        </div>
      ))}
    </>
  )
}

export function EmulationFolders() {
  const { state, run, toast } = useApp()
  const emu = state.settings.emulation
  const count = (path: string) => state.games.filter((g) => g.emulation && g.emulation.file.toLowerCase().startsWith(path.toLowerCase().replace(/\\?$/, '\\'))).length
  const last = emu?.lastScan
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Dossiers de jeux émulés
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Leurs fichiers NSP et XCI sont ajoutés à la Bibliothèque.
      </p>
      <div>
        {emu?.folders.map((f) => (
          <div key={f.path} className="folder-row">
            <span className="folder-ico">
              <Icon name="folder" />
            </span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="mono selectable">{f.path}</span>
              <span className="dim" style={{ fontSize: 13 }}>
                {SYSTEM_NAMES[f.system]} · {count(f.path)} jeu{count(f.path) > 1 ? 'x' : ''} · {f.lastScanAt ? `scanné ${ago(f.lastScanAt).toLowerCase()}` : 'jamais scanné'}
                {f.system === 'switch' && emu.folders.find(folder => folder.system === 'switch')?.path === f.path ? ' · destination des téléchargements Switch' : ''}
              </span>
            </span>
            <button className="btn btn-sm btn-danger" onClick={() => run(window.api.emuRemoveFolder(f.path))}>
              Retirer
            </button>
          </div>
        ))}
        {!emu?.folders.length && <p className="muted">Aucun dossier pour le moment.</p>}
      </div>
      <div className="row wrap">
        {(Object.keys(SYSTEM_NAMES) as EmuSystem[]).map((s) => (
          <button key={s} className="btn btn-primary" onClick={() => run(window.api.emuAddFolder(s))}>
            <Icon name="plus" size={16} /> Ajouter un dossier {SYSTEM_NAMES[s]}
          </button>
        ))}
        <button
          className="btn"
          disabled={!!state.emuScanning || !emu?.folders.length}
          onClick={async () => {
            const r = await run(window.api.emuScan())
            if (r) toast(`${r.files} fichier${r.files > 1 ? 's' : ''} examiné${r.files > 1 ? 's' : ''} · ${r.added} ajouté${r.added > 1 ? 's' : ''}${r.relinked ? ` · ${r.relinked} retrouvé${r.relinked > 1 ? 's' : ''}` : ''}`)
          }}
        >
          <Icon name="refresh" size={16} className={state.emuScanning ? 'spin' : ''} /> {state.emuScanning ? 'Scan en cours…' : 'Scanner maintenant'}
        </button>
      </div>
      {last && last.problems.length > 0 && (
            <details className="settings-more" style={{ marginTop: 12 }}>
              <summary>
                {last.problems.length} problème{last.problems.length > 1 ? 's' : ''}
              </summary>
              {last.problems.slice(0, 50).map((p, i) => (
                <p key={i} style={{ margin: '4px 0' }}>
                  <span className="mono" style={{ wordBreak: 'break-all' }}>{p.path}</span> — {p.message}
                </p>
              ))}
            </details>
      )}
    </>
  )
}

export function EmulationOptions() {
  const { state, run } = useApp()
  const emu = state.settings.emulation
  const set = (patch: Partial<Pick<ES, 'recursive' | 'scanOnStart' | 'fullscreen' | 'closeAfterGame'>>) => run(window.api.emuOptions(patch))
  const rows: [keyof Parameters<typeof set>[0], string][] = [
    ['fullscreen', 'Lancer en plein écran'],
    ['closeAfterGame', 'Fermer l’émulateur après le jeu'],
    ['scanOnStart', 'Scanner les dossiers au démarrage'],
    ['recursive', 'Inclure les sous-dossiers']
  ]
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Options
      </h2>
      {rows.map(([key, label]) => (
        <label key={key} className="check-row">
          {label}
          <input type="checkbox" className="toggle" checked={!!emu?.[key]} onChange={(e) => set({ [key]: e.target.checked })} />
        </label>
      ))}
    </>
  )
}
