import { useEffect, useMemo, useState } from 'react'
import type { DebugExport, DebugQuery, DebugState } from '@shared/debug'
import { debugBrowserQuery, type DebugFilter } from '@shared/debugQuery'
import { errorMessage } from '../lib/format'
import { DebugGrid, DebugJson, debugTime } from './DebugCommon'

const EXAMPLES = [
  ['Jeux sans fichier', 'SELECT id, titre, fournisseur, fichiers, erreur\nFROM catalogue WHERE fichiers = 0 ORDER BY titre;'],
  ['Images manquantes', "SELECT titre, role, statut, chemin\nFROM images WHERE statut = 'missing';"],
  ['Erreurs réseau', 'SELECT source, methode, statut, url, erreur\nFROM reseau WHERE statut >= 400 OR erreur IS NOT NULL\nORDER BY id DESC;'],
  ['Téléchargements et jeux', 'SELECT t.titre, t.statut, t.import_statut, j.dossier\nFROM telechargements t LEFT JOIN jeux j ON j.id = t.jeu_id;'],
  ['Répartition des hébergeurs', 'SELECT fournisseur, COUNT(*) AS jeux, SUM(fichiers) AS fichiers\nFROM catalogue GROUP BY fournisseur ORDER BY jeux DESC;']
]
export function DebugDatabase({ state, active, tableName, setTable, exportData }: { state: DebugState; active: boolean; tableName: string; setTable: (name: string) => void; exportData: (options: DebugExport) => void }) {
  const [mode, setMode] = useState<'browser' | 'sql'>('browser')
  const [search, setSearch] = useState(''), [filters, setFilters] = useState<DebugFilter[]>([])
  const [sort, setSort] = useState(''), [descending, setDescending] = useState(false), [page, setPage] = useState(0)
  const [editor, setEditor] = useState(EXAMPLES[0][1]), [executed, setExecuted] = useState(EXAMPLES[0][1])
  const [result, setResult] = useState<DebugQuery>(), [selected, setSelected] = useState<number>()
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [revision, setRevision] = useState(0)
  const [tableSearch, setTableSearch] = useState('')
  const table = state.tables.find(t => t.name === tableName) || state.tables[0]
  const signature = table.columns.map(c => c.name).join('|')
  const sql = useMemo(() => mode === 'sql' ? executed : debugBrowserQuery(table, search, filters, sort, descending, page), [mode, executed, table.name, signature, search, filters, sort, descending, page])
  useEffect(() => {
    if (!active) return
    let alive = true
    const timer = setTimeout(async () => {
      setBusy(true); setError('')
      try { const rows = await window.api.debugQuery(sql); if (alive) { setResult(rows); setSelected(undefined) } }
      catch (e) { if (alive) { setError(errorMessage(e)); setResult(undefined) } }
      finally { if (alive) setBusy(false) }
    }, 220)
    return () => { alive = false; clearTimeout(timer) }
  }, [sql, revision, active])
  function choose(name: string) { setTable(name); setMode('browser'); setSearch(''); setFilters([]); setSort(''); setDescending(false); setPage(0); setSelected(undefined) }
  const columns = (result?.columns || []).filter(c => c !== '__total')
  const selectedRow = selected === undefined ? undefined : result?.rows[selected]
  const total = mode === 'browser' ? Number(result?.rows[0]?.__total || 0) : result?.rows.length || 0
  const run = () => { setExecuted(editor); setRevision(v => v + 1) }
  const updateFilter = (index: number, patch: Partial<DebugFilter>) => { setFilters(previous => previous.map((f, i) => i === index ? { ...f, ...patch } : f)); setPage(0) }
  return <div className="debug-database">
    <aside className="debug-schema"><input className="input" placeholder="Rechercher une table…" aria-label="Rechercher une table" value={tableSearch} onChange={e => setTableSearch(e.target.value)} />
      {state.tables.filter(t => `${t.name} ${t.label}`.toLowerCase().includes(tableSearch.toLowerCase())).map(t => <button className={t.name === table.name ? 'on' : ''} key={t.name} onClick={() => choose(t.name)} title={t.source}><span><strong>{t.name}</strong><small>{t.label}</small></span><b>{t.count}</b></button>)}
      <small>Instantanés des JSON et de l’état en mémoire. Aucune écriture dans les données de l’application.</small>
    </aside>
    <div className="debug-data-body">
      <div className="row between wrap"><div><h2>{mode === 'sql' ? 'Console SQL' : table.label}</h2><p className="muted">{mode === 'sql' ? 'SELECT, WHERE, JOIN, GROUP BY et fonctions JSON SQLite.' : table.source}</p></div><div className="debug-mode"><button className={mode === 'browser' ? 'on' : ''} onClick={() => setMode('browser')}>Table</button><button className={mode === 'sql' ? 'on' : ''} onClick={() => setMode('sql')}>SQL</button></div></div>
      {mode === 'browser' ? <>
        <div className="row wrap"><input className="input debug-search" aria-label="Rechercher dans toutes les colonnes" placeholder="Rechercher dans toutes les colonnes…" value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} /><button className="btn btn-sm" onClick={() => setFilters(previous => [...previous, { column: table.columns[0].name, operator: 'contains', value: '' }])}>+ Filtre</button><button className="btn btn-sm" onClick={() => setRevision(v => v + 1)}>Relire les données</button></div>
        {filters.map((filter, index) => <div className="row debug-filter" key={index}><select className="input" aria-label={`Colonne du filtre ${index + 1}`} value={filter.column} onChange={e => updateFilter(index, { column: e.target.value })}>{table.columns.map(c => <option key={c.name}>{c.name}</option>)}</select><select className="input" aria-label={`Opérateur du filtre ${index + 1}`} value={filter.operator} onChange={e => updateFilter(index, { operator: e.target.value as DebugFilter['operator'] })}>{[['contains', 'Contient'], ['=', 'Égal à'], ['!=', 'Différent de'], ['>', 'Supérieur à'], ['<', 'Inférieur à'], ['empty', 'Est vide / NULL'], ['notempty', 'N’est pas vide']].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>{!['empty', 'notempty'].includes(filter.operator) && <input className="input" aria-label={`Valeur du filtre ${index + 1}`} value={filter.value} onChange={e => updateFilter(index, { value: e.target.value })} />}<button className="btn btn-sm" aria-label={`Retirer le filtre ${index + 1}`} onClick={() => { setFilters(previous => previous.filter((_, i) => i !== index)); setPage(0) }}>×</button></div>)}
        <details className="debug-columns"><summary>Colonnes et requête générée</summary><div className="row wrap">{table.columns.map(c => <code key={c.name}>{c.name} <span className="dim">{c.type}</span></code>)}</div><pre className="selectable">{sql}</pre></details>
      </> : <>
        <div className="row wrap">{EXAMPLES.map(([label, example]) => <button className="btn btn-sm" key={label} onClick={() => setEditor(example)}>{label}</button>)}</div>
        <label className="debug-editor"><span className="dim">Requête sur un instantané en mémoire · Ctrl + Entrée pour exécuter</span><textarea className="input mono selectable" aria-label="Requête SQL de diagnostic" spellCheck={false} value={editor} onChange={e => setEditor(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run() } }} /></label>
        <div className="row between wrap"><button className="btn btn-primary" disabled={busy || !editor.trim()} onClick={run}>{busy ? 'Exécution…' : 'Exécuter la requête'}</button><small className="muted">Lecture seule · 500 lignes maximum · délai de 5 secondes</small></div>
      </>}
      {error && <p role="alert" className="download-error">{error}</p>}
      <div className="debug-result-meta row between wrap"><span role="status">{busy ? 'Lecture en cours…' : result ? `${total} ligne${total > 1 ? 's' : ''}${result.truncated ? ' · résultat limité' : ''} · ${result.elapsedMs} ms · instantané à ${debugTime(result.snapshotAt)}` : 'Choisis une table ou exécute une requête.'}</span><div className="row"><button className="btn btn-sm" disabled={!result || busy} onClick={() => exportData({ kind: 'query', sql, format: 'csv' })}>CSV</button><button className="btn btn-sm" disabled={!result || busy} onClick={() => exportData({ kind: 'query', sql })}>JSON</button></div></div>
      <div className={'debug-result' + (selectedRow ? ' has-detail' : '')} aria-busy={busy}><DebugGrid columns={columns} rows={result?.rows || []} selected={selected} select={setSelected} sort={mode === 'browser' ? column => { setSort(column); setDescending(sort === column ? !descending : false); setPage(0) } : undefined} sortColumn={sort} descending={descending} />
        {selectedRow && <aside className="debug-detail"><div className="row between"><strong>Détail de la ligne</strong><button className="btn btn-sm" onClick={() => setSelected(undefined)}>Fermer</button></div><DebugJson value={selectedRow.json || Object.fromEntries(Object.entries(selectedRow).filter(([key]) => key !== '__total'))} /></aside>}
      </div>
      {mode === 'browser' && <div className="row between"><span className="muted">Page {page + 1} · 100 lignes par page</span><div className="row"><button className="btn btn-sm" disabled={page === 0 || busy} onClick={() => setPage(p => p - 1)}>Précédente</button><button className="btn btn-sm" disabled={busy || (page + 1) * 100 >= total} onClick={() => setPage(p => p + 1)}>Suivante</button></div></div>}
    </div>
  </div>
}
