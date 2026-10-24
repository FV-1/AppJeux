import type { DebugCell } from '@shared/debug'
import { useApp } from '../lib/app'

export const debugTime = (time?: number) => time ? new Date(time).toLocaleTimeString('fr-FR') : '—'
export const debugValue = (value: unknown) => value === null || value === undefined ? 'NULL' : typeof value === 'object' ? JSON.stringify(value) : String(value)
export function DebugJson({ value }: { value: unknown }) {
  const { toast } = useApp()
  let text = ''
  try { text = typeof value === 'string' ? JSON.stringify(JSON.parse(value), null, 2) : JSON.stringify(value, null, 2) } catch { text = String(value) }
  return <div className="debug-json"><button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(text).then(() => toast('Copié.'), () => toast('Copie indisponible.', true))}>Copier</button><pre className="selectable">{text}</pre></div>
}
export function DebugGrid({ columns, rows, selected, select, sort, sortColumn, descending }: { columns: string[]; rows: Record<string, DebugCell>[]; selected?: number; select?: (index: number) => void; sort?: (column: string) => void; sortColumn?: string; descending?: boolean }) {
  return <div className="debug-table-scroll"><table className="debug-table"><thead><tr><th className="debug-row-number">#</th>{columns.map((column, i) => <th key={column + i}>{sort ? <button onClick={() => sort(column)}>{column}{sortColumn === column ? descending ? ' ↓' : ' ↑' : ''}</button> : column}</th>)}</tr></thead><tbody>
    {rows.map((row, index) => <tr key={index} aria-selected={selected === index} className={selected === index ? 'selected' : ''} tabIndex={select ? 0 : undefined} onClick={() => select?.(index)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select?.(index) } }}><td className="debug-row-number">{index + 1}</td>{columns.map((column, i) => <td key={column + i} className={row[column] === null || row[column] === undefined ? 'debug-null' : ''} title={debugValue(row[column])}>{debugValue(row[column])}</td>)}</tr>)}
  </tbody></table>{!rows.length && <div className="debug-empty">Aucune ligne pour cette sélection.</div>}</div>
}
