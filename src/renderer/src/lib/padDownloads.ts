// Mode manette : onglet Téléchargements (sélection, reprise, arrêt et nettoyage confirmés par un second appui).
import { useEffect, useRef, useState } from 'react'
import { canClearDownloadHistory, canStopDownload, downloadPrimary } from '@shared/downloadControls'
import type { DownloadAction, Game } from '@shared/types'
import { useDownloads } from './downloads'
import { glyph, type PadAction } from './gamepad'
import type { PadTools } from './padTools'

export function usePadDownloadsTab(o: { active: boolean; games: Game[]; launch: (g: Game) => void; leave: () => void } & PadTools) {
  const { active, games, launch, leave, run, toast, play, style } = o
  const { tasks, refresh } = useDownloads()
  const [index, setIndex] = useState(0)
  const [confirm, setConfirm] = useState<string | null>(null)
  /** Y appuyé une fois : le prochain Y efface l'historique. */
  const [clearArmed, setClearArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  // La sélection suit son téléchargement quand la liste change d'ordre.
  const focusId = useRef<string | undefined>(undefined)
  useEffect(() => {
    const i = tasks.findIndex((t) => t.id === focusId.current)
    if (i >= 0) setIndex(i)
  }, [tasks])
  useEffect(() => {
    if (active) document.querySelector('.bp-download.focus')?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
  }, [index, active])

  const current = Math.min(index, Math.max(0, tasks.length - 1))
  const selected = tasks[current]
  const command = async (id?: string, action?: DownloadAction) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setConfirm(null)
    try {
      if (id && action) await run(window.api.downloadAction(id, action))
      else await run(window.api.downloadClearHistory())
      if (action === 'restart') {
        focusId.current = undefined
        setIndex(0)
      }
      await refresh()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const primary = () => {
    const p = downloadPrimary(selected)
    if (p) void command(selected.id, p.action)
    else if (selected.gameId) {
      const g = games.find((x) => x.id === selected.gameId)
      if (g) launch(g)
    } else if (selected.status === 'completed') void command(selected.id, 'show')
  }
  const stop = () => {
    if (lock.current) return
    if (confirm !== selected.id) setConfirm(selected.id)
    else void command(selected.id, 'cancel')
  }
  const select = (i: number) => {
    focusId.current = tasks[i].id
    setIndex(i)
    setConfirm(null)
  }

  return {
    tasks,
    busy,
    index: current,
    confirming: confirm === selected?.id,
    select,
    /** Toute autre touche que Y annule l'effacement en attente de confirmation. */
    disarm: (a: PadAction) => a !== 'y' && setClearArmed(false),
    input(a: PadAction) {
      if ((a === 'up' || a === 'down') && tasks.length) {
        play('move')
        select(Math.max(0, Math.min(tasks.length - 1, current + (a === 'down' ? 1 : -1))))
      } else if (a === 'a' && selected) {
        play('select')
        primary()
      } else if (a === 'x' && selected && canStopDownload(selected)) {
        play('select')
        stop()
      } else if (a === 'y' && tasks.some(canClearDownloadHistory)) {
        // Effacer tout l'historique : Y une seconde fois pour confirmer.
        play('select')
        if (clearArmed) {
          setClearArmed(false)
          void command()
        } else {
          setClearArmed(true)
          toast(`Appuie encore sur ${glyph('Y', style)} pour effacer l’historique des téléchargements`)
        }
      } else if (a === 'b') {
        play('back')
        if (confirm) setConfirm(null)
        else leave()
      }
    },
    legend: {
      downloadPrimary: selected ? downloadPrimary(selected)?.label ?? (selected.gameId ? 'Jouer' : selected.status === 'completed' ? 'Afficher le fichier' : undefined) : undefined,
      downloadStop: !!selected && canStopDownload(selected),
      downloadHistory: tasks.some(canClearDownloadHistory),
      downloadHistoryConfirm: clearArmed
    }
  }
}
