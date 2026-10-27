// Mode manette : bande-annonce du jeu sélectionné et nombre de colonnes des grilles.
import { useEffect, useState } from 'react'
import type { Game, Trailer } from '@shared/types'
import { GRID_GAP, GRID_W } from '../components/PadViews'

/** Bande-annonce du jeu sélectionné, chargée seulement si on s'y arrête un instant. */
const trailerCache = new Map<string, Trailer | undefined>()
export function useFocusTrailer(game?: Game): Trailer | undefined {
  const [trailer, setTrailer] = useState<Trailer>()
  useEffect(() => {
    let alive = true
    setTrailer(undefined)
    if (!game) return
    const id = game.id
    const timer = setTimeout(() => {
      if (trailerCache.has(id)) return setTrailer(trailerCache.get(id))
      window.api.gameTrailers(id).then(
        (list) => {
          if (!alive) return
          const t = list.find((x) => x.hls)
          trailerCache.set(id, t)
          setTrailer(t)
        },
        () => { if (alive) trailerCache.set(id, undefined) }
      )
    }, 1200)
    return () => { alive = false; clearTimeout(timer) }
  }, [game?.id])
  return trailer
}

export function useCols(): number {
  // Marges latérales du mode manette : 5 % de l'écran (zone sûre TV), 56 px au moins.
  const calc = () => Math.max(4, Math.floor((window.innerWidth - 2 * Math.max(56, window.innerWidth * 0.05) + GRID_GAP) / (GRID_W + GRID_GAP)))
  const [cols, setCols] = useState(calc)
  useEffect(() => {
    const on = () => setCols(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return cols
}
