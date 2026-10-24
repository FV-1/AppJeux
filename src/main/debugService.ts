import type { DebugImage, DebugState } from '@shared/debug'
import type { DebugInput } from './debugData'
import { debugDatasets } from './debugData'
import { debugLog, type DebugLog } from './debugLog'
import { inventoryImages } from './debugImages'
import { runDebugQuery, stopDebugQueries } from './debugSql'

export class DebugService {
  private images: DebugImage[] = []
  private imageAt = 0
  private truncated = false
  private scanning?: Promise<void>
  constructor(private input: () => DebugInput, private info: { data: string; images: string; version: string }, private log: DebugLog = debugLog) {}
  async refreshImages(force = false): Promise<void> {
    if (this.scanning) return this.scanning
    if (!force && Date.now() - this.imageAt < 15_000) return
    const input = this.input()
    this.scanning = inventoryImages(this.info.images, input.library.games, input.discover, this.log).then(result => { this.images = result.rows; this.truncated = result.truncated; this.imageAt = Date.now() }).finally(() => { this.scanning = undefined })
    return this.scanning
  }
  async state(force = false): Promise<DebugState> {
    await this.refreshImages(force)
    const input = this.input(), tables = debugDatasets(input, this.images, this.log)
    return { at: Date.now(), capturing: this.log.capturing, networkLimit: this.log.networkLimit, eventLimit: this.log.eventLimit,
      ...this.log.snapshot(), tables: tables.map(({ rows: _rows, ...table }) => table), paths: { data: this.info.data, images: this.info.images }, version: this.info.version,
      runtime: { electron: process.versions.electron || '', node: process.versions.node, chrome: process.versions.chrome || '' },
      counts: { games: input.library.games.length, catalogue: tables.find(t => t.name === 'catalogue')!.count, downloads: input.downloads.length, images: this.images.length, missingImages: this.images.filter(i => i.status === 'missing').length, orphanImages: this.images.filter(i => i.status === 'orphan').length },
      imageInventoryAt: this.imageAt, imageInventoryTruncated: this.truncated }
  }
  async imageList(): Promise<DebugImage[]> { await this.refreshImages(); return this.images }
  async query(sql: string) {
    await this.refreshImages()
    const result = await runDebugQuery(debugDatasets(this.input(), this.images, this.log), sql)
    return this.log.redact(result) as typeof result
  }
  stop(): void { stopDebugQueries() }
}

export function debugCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const fields = columns || [...new Set(rows.flatMap(Object.keys))]
  const cell = (value: unknown) => {
    let text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
    if (/^[\t\r\n ]*[=+@-]/.test(text)) text = "'" + text
    return '"' + text.replace(/"/g, '""') + '"'
  }
  return '\uFEFF' + [fields.map(cell).join(';'), ...rows.map(row => fields.map(key => cell(row[key])).join(';'))].join('\r\n')
}
