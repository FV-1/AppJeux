export type DebugCell = string | number | null
export interface DebugColumn { name: string; type: 'TEXT' | 'REAL' }
export interface DebugTable { name: string; label: string; source: string; columns: DebugColumn[]; count: number }
export interface DebugQuery { columns: string[]; rows: Record<string, DebugCell>[]; elapsedMs: number; truncated: boolean; snapshotAt: number }
export interface DebugNetwork {
  id: number; startedAt: number; source: string; method: string; url: string; host: string; type: string
  status?: number; durationMs?: number; pending: boolean; bytes?: number; cached?: boolean; error?: string
  requestHeaders?: Record<string, string>; responseHeaders?: Record<string, string>
  requestBody?: string; responseBody?: string
}
export interface DebugEvent { id: number; at: number; level: 'info' | 'warn' | 'error'; source: string; message: string; detail?: string; durationMs?: number }
export interface DebugImage {
  id: string; gameId?: string; title: string; role: string; url: string; preview?: string; path?: string
  status: 'present' | 'missing' | 'orphan' | 'remote'; bytes?: number; modifiedAt?: number
}
export interface DebugState {
  at: number; capturing: boolean; networkLimit: number; eventLimit: number
  network: DebugNetwork[]; events: DebugEvent[]; tables: DebugTable[]
  paths: { data: string; images: string }; version: string; runtime: { electron: string; node: string; chrome: string }
  counts: { games: number; catalogue: number; downloads: number; images: number; missingImages: number; orphanImages: number }
  imageInventoryAt: number; imageInventoryTruncated: boolean
}
export interface DebugExport { kind: 'snapshot' | 'network' | 'events' | 'images' | 'query'; sql?: string; format?: 'json' | 'csv' }
