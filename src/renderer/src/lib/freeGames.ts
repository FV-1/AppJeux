import { useEffect, useState } from 'react'
import type { FreeGamesState } from '@shared/freeGames'

/** Offres du moment, tenues à jour par le processus principal. */
export function useFreeGames(): FreeGamesState | null {
  const [state, setState] = useState<FreeGamesState | null>(null)
  useEffect(() => {
    void window.api.freeGames().then((s) => s && setState(s), () => undefined)
    return window.api.onFreeGames(setState)
  }, [])
  return state
}

/** Heure courante, relue régulièrement pour les comptes à rebours. */
export function useNow(everyMs = 20_000): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}
