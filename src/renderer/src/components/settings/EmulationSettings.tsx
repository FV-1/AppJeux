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
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Émulateurs installés
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Cherchés dans les emplacements courants (ex. C:\Emulation\Eden), sans parcourir tout le disque.
      </p>
      {!list && <p className="muted">Lecture…</p>}
      {list?.map((e) => (
        <div key={e.id} className="folder-row" style={{ alignItems: 'flex-start' }}>
          <span className="folder-ico">
            <Icon name="gamepad" />
          </span>
          <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <span>
              <b>{e.systems.map((s) => SYSTEM_NAMES[s]).join(', ')}</b> · Émulateur : {e.name}{' '}
              <span className={'pill ' + EMU_STATE_TEXT[e.state].cls} style={{ marginLeft: 6 }}>
                {EMU_STATE_TEXT[e.state].label}
              </span>
            </span>
            <span className="mono selectable" style={{ fontSize: 12.5, wordBreak: 'break-all' }}>{e.path ?? 'Aucun chemin'}</span>
            {e.state !== 'ok' && e.message && <span className="dim" style={{ fontSize: 12.5 }}>{e.message}</span>}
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
              <button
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
              </button>
              <button className="btn btn-sm" disabled={e.state !== 'ok'} onClick={() => run(window.api.emulatorTest(e.id), `${e.name} ouvert`)}>
                <Icon name="play" size={15} /> Test de lancement
              </button>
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
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Dossiers de jeux émulés
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Les fichiers NSP et XCI de ces dossiers sont ajoutés à la Bibliothèque. Le premier dossier Nintendo Switch reçoit aussi les téléchargements Switch ; les fichiers déjà présents ne sont pas déplacés.
      </p>
      <div>
        {emu?.folders.map((f) => (
          <div key={f.path} className="folder-row">
            <span className="folder-ico">
              <Icon name="folder" />
            </span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span className="mono selectable">{f.path}</span>
              <span className="dim" style={{ fontSize: 12.5, color: '#8b93a7' }}>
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
      {last && (
        <div className="item" style={{ paddingTop: 12 }}>
          <span className="label-up">Dernier scan · {ago(last.at).toLowerCase()}</span>
          <span className="muted" style={{ fontSize: 13 }}>
            {last.files} fichier{last.files > 1 ? 's' : ''} · {last.added} ajouté{last.added > 1 ? 's' : ''} · {last.known} déjà connu{last.known > 1 ? 's' : ''}
            {last.relinked ? ` · ${last.relinked} retrouvé${last.relinked > 1 ? 's' : ''}` : ''}
            {last.extras.length ? ` · ${last.extras.length} mise${last.extras.length > 1 ? 's' : ''} à jour ou DLC ignoré${last.extras.length > 1 ? 's' : ''}` : ''}
          </span>
          {last.problems.length > 0 && (
            <details className="settings-more">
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
        </div>
      )}
    </>
  )
}

export function EmulationOptions() {
  const { state, run } = useApp()
  const emu = state.settings.emulation
  const set = (patch: Partial<Pick<ES, 'recursive' | 'scanOnStart' | 'fullscreen' | 'closeAfterGame'>>) => run(window.api.emuOptions(patch))
  const rows: [keyof Parameters<typeof set>[0], string, string][] = [
    ['fullscreen', 'Plein écran', 'Le jeu démarre directement en plein écran.'],
    ['closeAfterGame', 'Fermer l’émulateur après le jeu', 'Quand tu quittes le jeu, la fenêtre de l’émulateur ouverte par AppJeux se ferme (normalement, jamais de force) et AppJeux revient.'],
    ['scanOnStart', 'Scanner au démarrage', 'Les dossiers de jeux émulés sont relus à chaque ouverture d’AppJeux.'],
    ['recursive', 'Inclure les sous-dossiers', 'Les fichiers rangés dans des sous-dossiers sont aussi trouvés.']
  ]
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Options de lancement
      </h2>
      {rows.map(([key, label, hint]) => (
        <label key={key} className="check-row">
          <span>
            {label}
            <small>{hint}</small>
          </span>
          <input type="checkbox" className="toggle" checked={!!emu?.[key]} onChange={(e) => set({ [key]: e.target.checked })} />
        </label>
      ))}
      <details className="settings-more" style={{ marginTop: 12 }}>
        <summary>En savoir plus</summary>
        <p>Le rendu, la manette, les sauvegardes, le firmware et les clés restent gérés par l’émulateur : AppJeux ne les lit ni ne les modifie. Les mises à jour et contenus additionnels (NSP) s’installent dans l’émulateur, ils ne sont pas ajoutés comme jeux.</p>
      </details>
    </>
  )
}
