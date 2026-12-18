import { useEffect, useState } from 'react'
import type { DebugExport, DebugState } from '@shared/debug'
import { useApp } from '../lib/app'
import { errorMessage } from '../lib/format'
import { DebugDatabase } from '../components/DebugDatabase'
import { DebugImages, DebugJournal, DebugNetworkPanel } from '../components/DebugAssets'
import { debugTime } from '../components/DebugCommon'
import { confirmAction } from '../components/Dialog'

const TABS = [['overview', 'Vue d’ensemble'], ['data', 'Données / SQL'], ['images', 'Images'], ['network', 'Réseau'], ['journal', 'Journal']] as const
type Tab = typeof TABS[number][0]
export function DebugPage() {
  const { run, toast } = useApp()
  const [state, setState] = useState<DebugState>(), [error, setError] = useState(''), [tab, setTab] = useState<Tab>('overview')
  const [visited, setVisited] = useState<Tab[]>(['overview']), [live, setLive] = useState(true), [table, setTable] = useState('jeux')
  async function refresh(force = false) {
    try { setState(await window.api.debugState(force)); setError('') } catch (e) { setError(errorMessage(e)) }
  }
  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try { const next = await window.api.debugState(); if (alive) { setState(next); setError('') } }
      catch (e) { if (alive) setError(errorMessage(e)) }
      if (alive && live) timer = setTimeout(poll, 2000)
    }
    void poll()
    return () => { alive = false; clearTimeout(timer) }
  }, [live])
  function visit(next: Tab) { setTab(next); setVisited(previous => previous.includes(next) ? previous : [...previous, next]) }
  async function exportData(options: DebugExport) {
    const file = await run(window.api.debugExport(options))
    if (file) toast(`Diagnostic exporté : ${file}`)
  }
  async function clear(kind: 'network' | 'events') { await run(window.api.debugClear(kind)); await refresh() }
  return <div className="page debug-page"><div className="row between wrap debug-heading"><div><span className="debug-eyebrow">OUTILS DE DIAGNOSTIC</span><h1>Debug</h1><p className="muted">Données, images et activité de l’application dans un même espace.</p></div><div className="row wrap"><label className="debug-live"><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />Actualisation en direct</label><button className="btn" onClick={() => refresh(true)}>Actualiser</button><button className="btn" disabled={!state} onClick={() => exportData({ kind: 'snapshot' })}>Exporter l’état</button></div></div>
    <div className="debug-statusbar row between wrap"><span><i className={'debug-dot' + (state?.capturing ? ' on' : '')} />{state?.capturing ? 'Capture active' : 'Capture en pause'} · secrets masqués · données en lecture seule</span><div className="row"><span className="dim">{state ? `État à ${debugTime(state.at)}` : 'Connexion…'}</span><button className="btn btn-sm" disabled={!state} onClick={async () => { await run(window.api.debugCapture(!state?.capturing)); await refresh() }}>{state?.capturing ? 'Suspendre la capture' : 'Reprendre la capture'}</button></div></div>
    <nav className="tabs" aria-label="Outils de debug">{TABS.map(([id, label]) => <button key={id} className={'tab' + (tab === id ? ' on' : '')} aria-current={tab === id ? 'page' : undefined} onClick={() => visit(id)}>{label}{id === 'network' && state ? ` (${state.network.length})` : id === 'images' && state ? ` (${state.counts.images})` : ''}</button>)}</nav>
    {error && <p role="alert" className="download-error">{error}</p>}
    {!state && !error && <div className="debug-empty">Chargement des données de diagnostic…</div>}
    {state && <>
      <section hidden={tab !== 'overview'}><div className="debug-counters">{[['Jeux installés', state.counts.games, 'data'], ['Entrées du catalogue', state.counts.catalogue, 'data'], ['Images manquantes', state.counts.missingImages, 'images'], ['Erreurs réseau', state.network.filter(n => n.error || (n.status || 0) >= 400).length, 'network']].map(([label, count, target]) => <button key={label} className="debug-counter" onClick={() => { if (label === 'Entrées du catalogue') setTable('catalogue'); visit(target as Tab) }}><span>{label}</span><strong>{count}</strong><small>Inspecter →</small></button>)}</div>
        <div className="debug-overview"><section className="card"><h2>Sources de données</h2><p className="muted">La base d’AppJeux utilise des fichiers JSON. L’explorateur et la console SQL travaillent sur une copie de leur état courant.</p>{state.tables.map(t => <button className="debug-source" key={t.name} onClick={() => { setTable(t.name); visit('data') }}><span><strong>{t.label}</strong><small>{t.source}</small></span><code>{t.name}</code><b>{t.count}</b></button>)}</section>
          <div className="debug-overview-side"><section className="card"><h2>Images et cache</h2><p>{state.counts.images} référence(s) · {state.counts.orphanImages} fichier(s) non référencé(s)</p><p className="muted">Une image non référencée peut être une ancienne variante conservée dans le cache. L’inspecteur permet de voir le fichier et son usage sans le supprimer.</p><button className="btn" onClick={() => visit('images')}>Ouvrir l’inspecteur d’images</button></section><section className="card"><h2>Environnement</h2><dl className="debug-environment"><dt>AppJeux</dt><dd>{state.version}</dd><dt>Electron</dt><dd>{state.runtime.electron}</dd><dt>Node</dt><dd>{state.runtime.node}</dd><dt>Chromium</dt><dd>{state.runtime.chrome}</dd></dl><label className="field">Données<code className="selectable download-path">{state.paths.data}</code></label><button className="btn btn-sm" onClick={() => run(window.api.debugOpen('data'))}>Ouvrir le dossier de données</button></section><DebugCards /><section className="card"><h2>Portée de la capture</h2><p className="muted">Les {state.networkLimit} dernières requêtes et les {state.eventLimit} derniers événements restent en mémoire jusqu’à la fermeture. Une pause arrête les nouvelles entrées. Les archives, images binaires et formulaires ne sont pas copiés dans les journaux.</p></section></div>
        </div></section>
      {visited.includes('data') && <section hidden={tab !== 'data'}><DebugDatabase state={state} active={tab === 'data'} tableName={table} setTable={setTable} exportData={exportData} /></section>}
      {visited.includes('images') && <section hidden={tab !== 'images'}><DebugImages state={state} active={tab === 'images'} exportData={exportData} /></section>}
      {visited.includes('network') && <section hidden={tab !== 'network'}><DebugNetworkPanel state={state} clear={() => clear('network')} exportData={exportData} /></section>}
      {visited.includes('journal') && <section hidden={tab !== 'journal'}><DebugJournal state={state} clear={() => clear('events')} exportData={exportData} /></section>}
    </>}
  </div>
}

/** Cartes à collectionner : Boosters de test, nouvelle Série d'un jeu, collection remise à zéro. */
function DebugCards() {
  const { state, run, toast } = useApp()
  const [gameId, setGameId] = useState('')
  const games = [...state.games].sort((a, b) => (a.fiche?.title ?? a.folder).localeCompare(b.fiche?.title ?? b.folder, 'fr'))
  const reset = async () => {
    if (await confirmAction({ title: 'Réinitialiser la collection de cartes ?', message: 'Cartes, Poussière, Boosters en attente et Séries sont effacés. Le temps de jeu compte de nouveau à partir de maintenant.', confirm: 'Réinitialiser', tone: 'danger' })) await run(window.api.cardsDebug('reset'), 'Collection réinitialisée')
  }
  return <section className="card"><h2>Cartes à collectionner</h2><p className="muted">Pour tester sans jouer des heures.</p>
    <label className="check-row" style={{ padding: '6px 0' }}><span>Boosters de test illimités<small>Panneau de test sur la page Cartes (et X à la manette) : booster général ou d'un jeu, dernière carte forcée, cartes gardées ou non.</small></span><input type="checkbox" className="toggle" checked={!!state.settings.cardsTestMode} onChange={e => run(window.api.updateSettings({ cardsTestMode: e.target.checked }))} /></label>
    <div className="row wrap"><button className="btn btn-sm" onClick={async () => { await run(window.api.cardsDebug('give', 10)); toast('10 boosters ajoutés') }}>Donner 10 boosters</button><button className="btn btn-sm btn-danger" onClick={reset}>Réinitialiser la collection</button></div>
    <div className="row wrap"><select className="input" style={{ flex: 1, minWidth: 160, height: 32 }} aria-label="Jeu" value={gameId} onChange={e => setGameId(e.target.value)}><option value="">Choisir un jeu…</option>{games.map(g => <option key={g.id} value={g.id}>{g.customName ?? g.fiche?.title ?? g.folder}</option>)}</select><button className="btn btn-sm" disabled={!gameId} onClick={() => run(window.api.cardsDebug('regen', gameId), 'Série régénérée')}>Régénérer la série</button></div>
  </section>
}
