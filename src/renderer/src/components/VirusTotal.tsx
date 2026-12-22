import { useEffect, useState } from 'react'
import type { DownloadAction, DownloadTask } from '@shared/types'
import { useApp } from '../lib/app'
import { downloadBytes } from '../lib/downloads'

const names = { hashing: 'Calcul de l’empreinte', checking: 'Consultation du rapport', uploading: 'Envoi de l’archive', pending: 'Analyse en attente', 'no-detections': 'Aucune détection signalée', flagged: 'Menaces signalées', unknown: 'Archive inconnue', error: 'Vérification indisponible', 'not-configured': 'Clé API nécessaire' }

export function VirusTotalStatus({ task, busy, action }: { task: DownloadTask; busy: boolean; action: (action: DownloadAction) => Promise<void> }) {
  const { go } = useApp()
  const result = task.virusTotal
  const checking = task.importStatus === 'checking' || !!result && ['hashing', 'checking', 'uploading'].includes(result.status)
  const disabled = busy || checking || task.importStatus === 'extracting' || task.importStatus === 'scanning'
  const uploadable = (result?.fileSize ?? task.total) <= 650_000_000 && result?.status !== 'not-configured'
  return <section className={'virus-total' + (result?.status === 'flagged' ? ' virus-total-flagged' : '')} aria-label="Vérification VirusTotal">
    <div className="row between wrap"><strong>VirusTotal</strong><span className={result?.status === 'flagged' ? 'download-error' : 'muted'}>{result ? names[result.status] : 'Pas encore vérifié'}</span></div>
    <p role="status" className={result?.status === 'flagged' ? 'download-error' : 'muted'}>{result?.message ?? 'Consulte les analyses connues de cette archive à partir de son empreinte SHA-256.'}</p>
    {result?.status === 'hashing' && <progress aria-label="Calcul SHA-256" max={result.fileSize || 1} value={result.hashedBytes ?? 0} />}
    {result?.sha256 && <details><summary>Empreinte et détails du rapport</summary><div className="virus-total-details">
      <code className="selectable download-path">SHA-256 : {result.sha256}</code>
      <span>{result.fileSize !== undefined ? downloadBytes(result.fileSize) : ''}{result.checkedAt ? ` · Consultation le ${new Date(result.checkedAt).toLocaleString('fr-FR')}` : ''}</span>
      {result.analysisAt && <span>Dernière analyse VirusTotal : {new Date(result.analysisAt).toLocaleString('fr-FR')}</span>}
      {result.detections?.map(d => <span className="download-error" key={d.engine}>{d.engine} : {d.result}</span>)}
      <span>L’empreinte identifie les octets du fichier. Sans empreinte fournie par l’éditeur, elle ne prouve pas son authenticité. Une analyse d’archive peut ne pas couvrir tous les fichiers internes.</span>
    </div></details>}
    <div className="row wrap">
      {!task.archiveDeleted && <button className="btn btn-sm" disabled={disabled} onClick={() => action('check')}>{checking ? 'Vérification en cours…' : result?.status === 'pending' ? 'Actualiser l’analyse' : 'Vérifier avec VirusTotal'}</button>}
      {result?.sha256 && <button className="btn btn-sm" disabled={busy} onClick={() => action('security-report')}>Voir le rapport</button>}
      {!task.archiveDeleted && result && ['unknown', 'error'].includes(result.status) && uploadable && <button className="btn btn-sm" disabled={disabled} onClick={() => action('upload-scan')}>Envoyer l’archive pour analyse…</button>}
      {result?.status === 'not-configured' && <button className="btn btn-sm" onClick={() => go({ page: 'settings', section: 'virustotal' })}>Configurer VirusTotal</button>}
    </div>
    {result && ['unknown', 'error'].includes(result.status) && !uploadable && <small className="muted">Cette archive dépasse la limite d’envoi de 650 Mo. La recherche d’un rapport existant par empreinte reste possible.</small>}
    {task.gameId && result?.status === 'flagged' && <p className="download-error">Ce jeu est déjà dans ta bibliothèque. Consulte les détections avant de le lancer.</p>}
    {task.archiveDeleted && <small className="dim">Archive supprimée après extraction : résultat enregistré avant sa suppression.</small>}
  </section>
}

export function VirusTotalSettings() {
  const { state, run, toast } = useApp()
  const [configured, setConfigured] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { window.api.virusTotalConfigured().then(setConfigured, () => {}) }, [])
  async function save(value: string) {
    setBusy(true)
    try {
      await window.api.virusTotalSetKey(value)
      setKey(''); setConfigured(await window.api.virusTotalConfigured())
      toast(value ? 'Clé VirusTotal enregistrée.' : 'Clé VirusTotal supprimée.')
    } catch (e) { toast(e instanceof Error ? e.message : 'Impossible d’enregistrer la clé.') }
    finally { setBusy(false) }
  }
  return <>
    <div className="row between"><h2 className="card-title">VirusTotal</h2>{configured ? <span className="pill ok" role="status">Clé enregistrée</span> : <span className="pill" role="status" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>Aucune clé</span>}</div>
    <p className="muted" style={{ margin: 0 }}>Vérifie les archives téléchargées avant de les extraire.</p>
    <label className="field">Clé API personnelle<input className="input" type="password" autoComplete="off" spellCheck={false} value={key} placeholder={configured ? 'Remplacer la clé' : 'Colle ta clé ici'} onChange={e => setKey(e.target.value)} /></label>
    <div className="row wrap"><button className="btn btn-primary" disabled={busy || !key.trim()} onClick={() => save(key)}>Enregistrer la clé</button>{configured && <button className="btn" disabled={busy} onClick={() => save('')}>Supprimer la clé</button>}<button className="btn" onClick={() => run(window.api.openExternal('https://www.virustotal.com/gui/my-apikey'))}>Obtenir ma clé API</button></div>
    <label className="check-row"><span>Vérifier automatiquement avant extraction<small>Une archive signalée ou inconnue reste en attente. Seule son empreinte est envoyée, jamais le fichier.</small></span><input className="toggle" type="checkbox" checked={state.settings.virusTotalAutoCheck} onChange={e => run(window.api.updateSettings({ virusTotalAutoCheck: e.target.checked }))} /></label>
  </>
}
