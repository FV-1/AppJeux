// Sauvegarde des parties : bloc de l'onglet Réglages d'un jeu (emplacements, versions, restauration) et section
// de Paramètres › Général (activation, dossier des copies, versions gardées).
import { useCallback, useEffect, useState } from 'react'
import { SAVE_HOW_TEXT, SAVE_REASON_TEXT, type Game, type GameSavesInfo, type SaveRoot, type SaveVersion, type SavesSummary } from '@shared/types'
import { useApp } from '../lib/app'
import { ago, count, displayName, fileSize } from '../lib/format'
import { confirmAction } from './Dialog'
import { Icon } from './Icon'
import { Select } from './Select'

const when = (at: number) => new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n > 1 ? many : one}`
const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Chemin raccourci pour l'affichage : sans C:\Users\<compte>\AppData\ (le chemin entier reste en info-bulle). */
export const shortPath = (p: string): string =>
  p.replace(/^[A-Za-z]:\\Users\\Public\\/i, 'Public\\').replace(/^[A-Za-z]:\\Users\\[^\\]+\\(AppData\\)?/i, '')

/** Chemin coupable seulement après un séparateur. */
function PathText({ path }: { path: string }) {
  const parts = path.split(/(?<=\\)/)
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <wbr />}
        </span>
      ))}
    </>
  )
}

/** Onglet Sauvegardes de la fiche d'un jeu : emplacements trouvés à gauche, copies gardées à droite. */
export function GameSavesTab({ game: g }: { game: Game }) {
  const { state, run, toast, go } = useApp()
  const [info, setInfo] = useState<GameSavesInfo | null>(null)
  /** 'backup', ou la version en cours de restauration. */
  const [busy, setBusy] = useState<string | null>(null)
  const running = state.running?.gameId === g.id
  const load = useCallback(() => window.api.gameSaves(g.id).then((i) => setInfo(i ?? { roots: [], ignored: [], versions: [] }), () => setInfo({ roots: [], ignored: [], versions: [] })), [g.id])
  // Relu quand les emplacements changent, et après une partie (la copie se fait quelques secondes après).
  useEffect(() => {
    void load()
    if (!g.lastPlayedAt || Date.now() - g.lastPlayedAt > 60_000) return
    const t = setTimeout(() => void load(), 12_000)
    return () => clearTimeout(t)
  }, [load, g.saveFolders, g.saveIgnored, g.lastPlayedAt])
  useEffect(() => setInfo(null), [g.id])

  const remove = (r: SaveRoot) =>
    run(
      r.how === 'manual'
        ? window.api.updateGame(g.id, { saveFolders: (g.saveFolders ?? []).filter((p) => !samePath(p, r.path)) })
        : window.api.updateGame(g.id, { saveIgnored: [...(g.saveIgnored ?? []), r.path] })
    )
  const putBack = (r: SaveRoot) => run(window.api.updateGame(g.id, { saveIgnored: (g.saveIgnored ?? []).filter((p) => !samePath(p, r.path)) }))

  const backup = async () => {
    setBusy('backup')
    const r = await run(window.api.gameSavesBackup(g.id))
    setBusy(null)
    if (r) toast(r.status === 'saved' ? 'Sauvegarde faite' : r.status === 'unchanged' ? 'Rien de nouveau depuis la dernière copie' : r.status === 'running' ? 'Ferme le jeu pour le sauvegarder' : 'Aucune sauvegarde trouvée pour ce jeu')
    void load()
  }

  const restore = async (v: SaveVersion) => {
    const ok = await confirmAction({
      title: 'Restaurer cette sauvegarde ?',
      message: `${displayName(g)} reprend la partie du ${when(v.at)}.`,
      detail: "La partie actuelle est d'abord copiée : elle reste dans la liste, tu pourras y revenir.",
      confirm: 'Restaurer'
    })
    if (!ok) return
    setBusy(v.id)
    const r = await run(window.api.gameSavesRestore(g.id, v.id))
    setBusy(null)
    if (r) toast(`Partie du ${when(v.at)} remise en place`)
    void load()
  }

  return (
    <div className="split saves-tab" style={{ gap: 20 }}>
      <section className="card" style={{ flex: '1 1 520px', minWidth: 0 }}>
        <div className="row between">
          <h3 className="card-title">Emplacements</h3>
          <button className="btn btn-sm" onClick={() => run(window.api.gameSavesAddFolder(g.id))}>
            <Icon name="plus" size={15} /> Ajouter un dossier
          </button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          {state.settings.savesBackup === false ? (
            <>
              Copie automatique désactivée dans{' '}
              <button className="link" onClick={() => go({ page: 'settings', section: 'parties' })}>
                Paramètres
              </button>
              . « Sauvegarder » marche toujours.
            </>
          ) : (
            'Copiés après chaque partie, au démarrage et toutes les 6 heures, quand ils ont changé. Journaux, caches et vidéos sont laissés de côté.'
          )}
        </p>
        {!info ? (
          <p className="dim" style={{ margin: 0 }}>
            Recherche des sauvegardes…
          </p>
        ) : (
          <div>
            {info.roots.map((r) => (
              <div key={r.path} className="folder-row saves-row">
                <span className="folder-ico">
                  <Icon name={r.kind === 'registry' ? 'list' : 'folder'} />
                </span>
                <span className="grow saves-text" title={r.path}>
                  <span className="path selectable">
                    <PathText path={shortPath(r.path)} />
                  </span>
                  <span className="dim">
                    {r.kind === 'registry' ? 'Registre de Windows' : SAVE_HOW_TEXT[r.how]} · {r.tooBig ? 'plus de 1 Go, pas copié' : r.kind === 'registry' ? fileSize(r.bytes) : `${plural(r.files, 'fichier')}, ${fileSize(r.bytes)}`}
                  </span>
                </span>
                {r.kind === 'folder' && (
                  <button className="btn btn-sm btn-icon" aria-label="Ouvrir le dossier" title="Ouvrir le dossier" onClick={() => run(window.api.gameSavesOpen(g.id, { path: r.path }))}>
                    <Icon name="external" size={15} />
                  </button>
                )}
                <button className="btn btn-sm btn-icon" aria-label="Ne plus sauvegarder cet emplacement" title="Ne plus sauvegarder cet emplacement" onClick={() => remove(r)}>
                  <Icon name="x" size={15} />
                </button>
              </div>
            ))}
            {!info.roots.length && (
              <p className="muted" style={{ fontSize: 14 }}>
                Aucune sauvegarde trouvée sur ce PC : jeu en ligne, jamais lancé, ou sauvegardes rangées ailleurs. Ajoute leur dossier s'il existe.
              </p>
            )}
            {info.ignored.map((r) => (
              <div key={r.path} className="folder-row saves-row is-off">
                <span className="grow saves-text" title={r.path}>
                  <span className="path">
                    <PathText path={shortPath(r.path)} />
                  </span>
                  <span className="dim">Retiré : pas sauvegardé</span>
                </span>
                <button className="btn btn-sm" onClick={() => putBack(r)}>
                  <Icon name="undo" size={15} /> Remettre
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" style={{ flex: '1 1 380px', minWidth: 0 }}>
        <div className="row between">
          <h3 className="card-title">Copies gardées</h3>
          <button className="btn btn-sm" disabled={!info?.roots.length || busy !== null || running} title={running ? 'Ferme le jeu pour le sauvegarder' : undefined} onClick={backup}>
            <Icon name="refresh" size={15} className={busy === 'backup' ? 'spin' : ''} /> Sauvegarder
          </button>
        </div>
        {info && !info.versions.length && (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {info.roots.length ? 'Pas encore de copie : la première se fera à la fin de ta prochaine partie, ou tout de suite avec « Sauvegarder ».' : 'Rien à copier pour le moment.'}
          </p>
        )}
        {!!info?.versions.length && (
          <>
            <div className="saves-versions">
              {info.versions.map((v) => (
                <div key={v.id} className="saves-version">
                  <span className="grow saves-text">
                    <span>{when(v.at)}</span>
                    <span className="dim">
                      {SAVE_REASON_TEXT[v.reason]} · {fileSize(v.bytes)}
                    </span>
                  </span>
                  <button className="btn btn-sm" disabled={busy !== null || running} title={running ? 'Ferme le jeu avant de restaurer' : undefined} onClick={() => restore(v)}>
                    {busy === v.id ? 'Restauration…' : 'Restaurer'}
                  </button>
                </div>
              ))}
            </div>
            <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => run(window.api.gameSavesOpen(g.id))}>
              Ouvrir le dossier des copies
            </button>
          </>
        )}
      </section>
    </div>
  )
}

export function SavesSettings() {
  const { state, run, toast } = useApp()
  const s = state.settings
  const [sum, setSum] = useState<SavesSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => window.api.savesSummary().then(setSum, () => undefined), [])
  useEffect(() => void load(), [load, s.savesFolder])

  const backupAll = async () => {
    setBusy(true)
    const r = await run(window.api.savesBackupAll())
    setBusy(false)
    if (r) toast(r.saved ? `${plural(r.saved, 'jeu sauvegardé', 'jeux sauvegardés')}` : 'Rien de nouveau à sauvegarder')
    void load()
  }

  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Sauvegardes des parties
      </h2>
      <p className="muted" style={{ margin: '0 0 6px', fontSize: 14 }}>
        Les fichiers de sauvegarde de tes jeux sont copiés après chaque partie, au démarrage et toutes les 6 heures, seulement quand ils ont changé. Journaux, caches et vidéos sont laissés de côté. Chaque jeu se règle dans sa fiche, onglet Sauvegardes.
      </p>
      <label className="check-row">
        <span>
          Sauvegarder les parties automatiquement
          <small>Une version par changement ; « Sauvegarder » dans la fiche d'un jeu marche toujours.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.savesBackup !== false} onChange={(e) => run(window.api.updateSettings({ savesBackup: e.target.checked }))} />
      </label>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Dossier des copies
          <small className="mono selectable path">{sum?.folder ?? '…'}</small>
          <small>Sur un autre disque, ou dans un dossier Google Drive ou OneDrive, elles survivent aussi à une panne du disque.</small>
        </span>
        <span className="row" style={{ gap: 8 }}>
          <button className="btn btn-sm" onClick={async () => void ((await run(window.api.savesChooseFolder())) && load())}>
            Changer
          </button>
          <button className="btn btn-sm" onClick={() => run(window.api.savesOpenFolder())}>
            <Icon name="folder" size={15} /> Ouvrir
          </button>
        </span>
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Versions gardées par jeu
          <small>Les plus anciennes sont retirées.</small>
        </span>
        <Select
          ariaLabel="Versions gardées par jeu"
          width={170}
          value={String(s.savesKeep ?? 5)}
          onChange={(v) => run(window.api.updateSettings({ savesKeep: Number(v) }))}
          options={[3, 5, 10, 20].map((n) => ({ value: String(n), label: `${n} versions` }))}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Tout sauvegarder maintenant
          <small>{sum ? (sum.games ? `${plural(sum.games, 'jeu', 'jeux')}, ${plural(sum.versions, 'version')}, ${fileSize(sum.bytes)} · dernière copie ${ago(sum.lastAt).toLowerCase()}` : 'Aucune copie pour le moment.') : '…'}</small>
        </span>
        <button className="btn btn-sm" disabled={busy} onClick={backupAll}>
          <Icon name="refresh" size={15} className={busy ? 'spin' : ''} /> {busy ? 'Sauvegarde…' : 'Sauvegarder'}
        </button>
      </div>
    </>
  )
}
