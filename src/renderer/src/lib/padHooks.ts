// Mode manette : bande-annonce du jeu sélectionné et nombre de colonnes des grilles.
import { useEffect, useState } from 'react'
import type { Game, Trailer } from '@shared/types'
import { GRID_GAP, GRID_W } from '../components/PadViews'

/** Bande-annonce du jeu sélectionné, chargée seulement si on s'y arrête un instant. Un échec compte comme « pas de vidéo ». */
const trailerCache = new Map<string, Promise<Trailer[]>>()
/** Vidéos du jeu (bandes-annonces et gameplay Steam), demandées une fois par jeu. */
function trailersOf(id: string): Promise<Trailer[]> {
  let p = trailerCache.get(id)
  if (!p) {
    p = window.api.gameTrailers(id).then(
      (list) => list.filter((x) => x.hls),
      () => []
    )
    trailerCache.set(id, p)
  }
  return p
}

export function useFocusTrailer(game?: Game): Trailer | undefined {
  const [trailer, setTrailer] = useState<Trailer>()
  useEffect(() => {
    let alive = true
    setTrailer(undefined)
    if (!game) return
    const id = game.id
    const timer = setTimeout(() => void trailersOf(id).then((list) => alive && setTrailer(list[0])), 1200)
    return () => { alive = false; clearTimeout(timer) }
  }, [game?.id])
  return trailer
}

/** Vidéos d'un jeu de la Bibliothèque (undefined tant qu'elles ne sont pas connues), lues après `delay` ms sur le même jeu. */
export function useGameTrailers(id: string | undefined, delay = 0): Trailer[] | undefined {
  const [state, setState] = useState<{ id: string; list: Trailer[] }>()
  useEffect(() => {
    if (!id) return
    let alive = true
    const load = () => void trailersOf(id).then((list) => alive && setState({ id, list }))
    const timer = delay ? setTimeout(load, delay) : (load(), undefined)
    return () => { alive = false; clearTimeout(timer) }
  }, [id, delay])
  return id && state?.id === id ? state.list : undefined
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
