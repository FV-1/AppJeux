import { execFile, type ChildProcess } from 'node:child_process'
import type { DebugCell, DebugQuery, DebugTable } from '@shared/debug'

export interface DebugDataset extends DebugTable { rows: Record<string, DebugCell>[] }

/** Retire les commentaires et littéraux pour contrôler la structure, sans exécuter le texte. */
export function validateDebugSql(sql: string): void {
  if (typeof sql !== 'string' || !sql.trim() || sql.length > 20_000) throw new Error('Saisis une requête SELECT de moins de 20 000 caractères.')
  let structure = '', quote = ''
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (quote) {
      if (ch === quote) { if (sql[i + 1] === quote) i++; else quote = '' }
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') { quote = ch === '[' ? ']' : ch; structure += ' '; continue }
    if (ch === '-' && sql[i + 1] === '-') { while (i < sql.length && sql[i] !== '\n') i++; structure += ' '; continue }
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2)
      if (end < 0) throw new Error('Commentaire SQL non terminé.')
      i = end + 1; structure += ' '; continue
    }
    structure += ch
  }
  if (quote) throw new Error('Chaîne SQL non terminée.')
  structure = structure.trim().replace(/;\s*$/, '')
  if (!/^(SELECT|WITH|EXPLAIN\s+(?:QUERY\s+PLAN\s+)?SELECT)\b/i.test(structure) || structure.includes(';')) throw new Error('Une seule requête SELECT ou WITH est autorisée, en lecture seule.')
  if (/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|ANALYZE|load_extension|readfile|writefile|randomblob|zeroblob)\b/i.test(structure)) throw new Error('Cette opération n’est pas disponible dans la console de lecture seule.')
}

// Processus Node isolé : SQLite ne voit qu'un instantané en mémoire, jamais les fichiers de l'application.
const SQL_PROCESS = String.raw`
const { DatabaseSync } = require('node:sqlite');
let input = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  let db;
  try {
    const { tables, sql } = JSON.parse(input);
    db = new DatabaseSync(':memory:', { allowExtension: false });
    const ident = value => '"' + value.replace(/"/g, '""') + '"';
    db.exec('PRAGMA temp_store=MEMORY; PRAGMA cache_size=-4096; BEGIN');
    for (const table of tables) {
      db.exec('CREATE TABLE ' + ident(table.name) + ' (' + table.columns.map(c => ident(c.name) + ' ' + c.type).join(',') + ')');
      const insert = db.prepare('INSERT INTO ' + ident(table.name) + ' VALUES (' + table.columns.map(() => '?').join(',') + ')');
      for (const row of table.rows) insert.run(...table.columns.map(c => row[c.name] ?? null));
    }
    db.exec('COMMIT; PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
    const statement = db.prepare(sql); statement.setReadBigInts(true);
    let columns = typeof statement.columns === 'function' ? statement.columns().map(c => c.name) : [];
    const rows = []; let bytes = 0, truncated = false;
    for (const original of statement.iterate()) {
      if (rows.length >= 500) { truncated = true; break; }
      const row = Object.fromEntries(Object.entries(original).map(([key, value]) => [key, typeof value === 'bigint' ? (value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(value) : value.toString()) : typeof value === 'string' ? value.slice(0, 24000) : value instanceof Uint8Array ? '[binaire ' + value.length + ' octets]' : value]));
      bytes += Buffer.byteLength(JSON.stringify(row));
      if (bytes > 2000000) { truncated = true; break; }
      rows.push(row);
    }
    if (!columns.length && rows.length) columns = Object.keys(rows[0]);
    db.close(); db = undefined;
    process.stdout.write(JSON.stringify({ columns, rows, truncated }));
  } catch (error) { try { db?.close(); } catch {} process.stdout.write(JSON.stringify({ error: error.message })); }
});
`

const processes = new Set<ChildProcess>()
export function stopDebugQueries(): void { for (const child of processes) child.kill() }
export function runDebugQuery(tables: DebugDataset[], sql: string): Promise<DebugQuery> {
  validateDebugSql(sql)
  if (processes.size >= 2) return Promise.reject(new Error('Deux lectures SQL sont déjà en cours. Réessaie dans un instant.'))
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, ['--no-warnings', '-e', SQL_PROCESS], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024
    }, (error, stdout) => {
      processes.delete(child)
      if (error) { reject(new Error(error.killed ? 'Requête interrompue après 5 secondes. Ajoute des filtres ou une limite.' : 'Impossible de lancer le moteur SQL de diagnostic.')); return }
      try {
        const result = JSON.parse(stdout) as DebugQuery & { error?: string }
        if (result.error) throw new Error(result.error)
        resolve({ ...result, elapsedMs: Date.now() - started, snapshotAt: started })
      } catch (error) { reject(error) }
    })
    processes.add(child)
    child.stdin?.on('error', () => {})
    child.stdin?.end(JSON.stringify({ tables, sql }))
  })
}
