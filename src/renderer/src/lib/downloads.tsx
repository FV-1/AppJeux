import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DownloadSource, DownloadTask } from '@shared/types'
import { count, errorMessage } from './format'
import { appVisible, onAppVisibility } from './visibility'
import { recordSpeeds } from './downloadView'

/** Un transfert, une vérification ou une extraction avance : la liste est relue souvent. */
const isLive = (t: DownloadTask) =>
  t.status === 'downloading' ||
  t.importStatus === 'checking' || t.importStatus === 'extracting' || t.importStatus === 'scanning' ||
  t.archiveIntegrity === 'checking' ||
  (!!t.virusTotal && ['hashing', 'checking', 'uploading'].includes(t.virusTotal.status))
const LIVE_MS = 700
const IDLE_MS = 5000

const Context = createContext<{ sourcesByTitle: Map<string, DownloadSource[]>; tasks: DownloadTask[]; error?: string; refresh: () => Promise<void> }>({ sourcesByTitle: new Map(), tasks: [], refresh: async () => {} })
export const downloadTitle = (title: string) => title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const downloadBytes = (bytes: number) => {
  const unit = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0
  return `${count(bytes / 1024 ** unit, unit ? 1 : 0)} ${['o', 'Ko', 'Mo', 'Go'][unit]}`
}
export const useDownloads = () => useContext(Context)

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<DownloadSource[]>([])
  const [tasks, setTasks] = useState<DownloadTask[]>([])
  const [error, setError] = useState<string>()
  const sourcesByTitle = useMemo(() => {
    const map = new Map<string, DownloadSource[]>()
    for (const source of sources) { const key = downloadTitle(source.title); map.set(key, [...(map.get(key) ?? []), source]) }
    return map
  }, [sources])
  const kick = useRef<() => Promise<void>>(async () => {})
  // Relit la liste tout de suite (après une action) et reprend le rythme rapide si un transfert démarre.
  const refresh = useCallback(() => kick.current(), [])
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: Promise<void> | null = null
    let again = false
    // Le catalogue (près de 900 liens) n'est pas utile au premier affichage : lu une fois l'appli au repos.
    const idle = window.requestIdleCallback(() => window.api.downloadSources().then(s => alive && setSources(s), e => alive && setError(errorMessage(e))), { timeout: 3000 })
    const read = async () => {
      let live = false
      try {
        const list = await window.api.downloadList()
        live = list.some(isLive)
        recordSpeeds(list)
        if (alive) { setTasks(previous => JSON.stringify(previous) === JSON.stringify(list) ? previous : list); setError(undefined) }
      } catch (e) { if (alive) setError(errorMessage(e)) }
      return live
    }
    const poll = (): Promise<void> => {
      clearTimeout(timer)
      // Une lecture est déjà en cours : une autre suivra aussitôt pour voir l'effet de l'action.
      if (current) { again = true; return current }
      current = (async () => {
        let live = await read()
        while (again && alive) { again = false; live = await read() }
        current = null
        // Fenêtre masquée (partie en cours, zone de notification) : rien à afficher, la relecture reprend à son retour.
        if (alive && appVisible()) timer = setTimeout(poll, live ? LIVE_MS : IDLE_MS)
      })()
      return current
    }
    kick.current = poll
    const off = onAppVisibility(v => { if (v) void poll(); else clearTimeout(timer) })
    void poll()
    return () => { alive = false; clearTimeout(timer); window.cancelIdleCallback(idle); off(); kick.current = async () => {} }
  }, [])
  const value = useMemo(() => ({ sourcesByTitle, tasks, error, refresh }), [sourcesByTitle, tasks, error, refresh])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
