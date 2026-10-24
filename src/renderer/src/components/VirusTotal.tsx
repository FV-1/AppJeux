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
    <h2 className="sec" style={{ fontSize: 18 }}>VirusTotal</h2>
    <p className="muted" style={{ margin: 0 }}>Vérifie les archives avant leur extraction.</p>
    <p role="status" style={{ margin: 0 }}>{configured ? 'Clé configurée · stockée avec le chiffrement Windows' : 'Aucune clé configurée · vérification VirusTotal inactive'}</p>
    <label className="field">Clé API personnelle<input className="input" type="password" autoComplete="off" spellCheck={false} value={key} placeholder={configured ? 'Nouvelle clé pour remplacer la clé existante' : 'Colle ta clé VirusTotal ici'} onChange={e => setKey(e.target.value)} /></label>
    <div className="row wrap"><button className="btn btn-primary" disabled={busy || !key.trim()} onClick={() => save(key)}>Enregistrer la clé</button>{configured && <button className="btn" disabled={busy} onClick={() => save('')}>Supprimer la clé</button>}<button className="btn" onClick={() => run(window.api.openExternal('https://www.virustotal.com/gui/my-apikey'))}>Obtenir ma clé API</button></div>
    <label className="check-row"><span>Vérifier automatiquement avant extraction<small>Avec une clé configurée, les archives signalées, inconnues ou non vérifiées restent en attente.</small></span><input className="toggle" type="checkbox" checked={state.settings.virusTotalAutoCheck} onChange={e => run(window.api.updateSettings({ virusTotalAutoCheck: e.target.checked }))} /></label>
    <details className="settings-more"><summary>Limites et confidentialité</summary>
      <p>La recherche transmet seulement l’empreinte SHA-256 de l’archive. Aucun verdict ne garantit qu’un fichier est sûr.</p>
      <p>L’API publique est gratuite pour un usage personnel non commercial : 4 requêtes/minute et 500/jour. Les envois manuels sont limités à 650 Mo et leur contenu peut être partagé par VirusTotal. Pour une grosse archive inconnue, aucun verdict ne peut être déduit.</p>
      <p>L’intégrité de décompression est contrôlée pendant l’extraction (CRC selon le format). Une erreur de décompression empêche l’ajout automatique.</p>
    </details>
  </>
}
