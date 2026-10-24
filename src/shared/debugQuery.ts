import type { DebugTable } from './debug'
export interface DebugFilter { column: string; operator: 'contains' | '=' | '!=' | '>' | '<' | 'empty' | 'notempty'; value: string }
const identifier = (value: string) => '"' + value.replace(/"/g, '""') + '"'
const literal = (value: string) => "'" + value.replace(/'/g, "''") + "'"
export function debugBrowserQuery(table: DebugTable, search: string, filters: DebugFilter[], sort: string, descending: boolean, page: number): string {
  const names = table.columns.map(c => c.name)
  const clauses: string[] = []
  if (search.trim()) clauses.push('(' + names.map(name => `instr(lower(COALESCE(CAST(${identifier(name)} AS TEXT), '')), lower(${literal(search.trim())})) > 0`).join(' OR ') + ')')
  for (const filter of filters) {
    if (!names.includes(filter.column)) continue
    const column = identifier(filter.column)
    if (filter.operator === 'empty') clauses.push(`(${column} IS NULL OR CAST(${column} AS TEXT) = '')`)
    else if (filter.operator === 'notempty') clauses.push(`(${column} IS NOT NULL AND CAST(${column} AS TEXT) != '')`)
    else if (filter.operator === 'contains') clauses.push(`instr(lower(COALESCE(CAST(${column} AS TEXT), '')), lower(${literal(filter.value)})) > 0`)
    else if (['=', '!=', '>', '<'].includes(filter.operator)) {
      const numeric = table.columns.find(c => c.name === filter.column)?.type === 'REAL' && filter.value.trim() !== '' && Number.isFinite(Number(filter.value))
      clauses.push(`${column} ${filter.operator} ${numeric ? Number(filter.value) : literal(filter.value)}`)
    }
  }
  return `SELECT *, COUNT(*) OVER() AS __total FROM ${identifier(table.name)}${clauses.length ? '\nWHERE ' + clauses.join(' AND ') : ''}${names.includes(sort) ? '\nORDER BY ' + identifier(sort) + (descending ? ' DESC' : ' ASC') : ''}\nLIMIT 100 OFFSET ${Math.max(0, Math.floor(page)) * 100}`
}
