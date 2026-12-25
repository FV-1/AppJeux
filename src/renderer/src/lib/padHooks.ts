// Mode manette : bande-annonce et fond du jeu choisi, colonnes des grilles, économiseur, lumière, batterie et horloge.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, Game, Trailer } from '@shared/types'
import type { usePadBattery } from '../components/PadExtras'
import { GRID_GAP, GRID_W } from '../components/PadViews'
import { dualSenseLight, dualSenseStop } from './dualsense'
import { hexRgb } from './padNav'
import { useAppVisible } from './visibility'
import { useHero, useSettled } from './visual'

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

/**
 * Économiseur d'écran après `minutes` sans rien toucher (0 : jamais ; en pause pendant une partie). La fin d'une partie
 * ou un popup le ferment aussi, pour être vus. `wake` : quelqu'un est là.
 */
export function usePadSaver(minutes: number, paused: boolean): { saver: boolean; wake: () => void } {
  const [saver, setSaver] = useState(false)
  const last = useRef(Date.now())
  const wake = useCallback(() => {
    last.current = Date.now()
    setSaver(false)
  }, [])
  useEffect(() => {
    if (!minutes || paused) return
    const t = setInterval(() => {
      if (Date.now() - last.current > minutes * 60_000) setSaver(true)
    }, 5000)
    return () => clearInterval(t)
  }, [minutes, paused])
  useEffect(() => {
    window.addEventListener('mousemove', wake)
    window.addEventListener('mousedown', wake)
    const offEnd = window.api.onSessionEnded(wake)
    const offPopup = window.api.onPopup(wake)
    return () => {
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('mousedown', wake)
      offEnd()
      offPopup()
    }
  }, [wake])
  return { saver, wake }
}

/** DualSense : barre lumineuse aux couleurs du jeu choisi, ou à la couleur d'AppJeux. */
export function usePadLight(gameId: string | undefined, followGame: boolean, color: string): void {
  const accent = useMemo(() => hexRgb(color), [color])
  useEffect(() => {
    if (!followGame) return void dualSenseLight(...accent)
    if (!gameId) return
    const t = setTimeout(() => void window.api.coverColor(gameId).then((c) => dualSenseLight(...(c ?? accent)), () => undefined), 250)
    return () => clearTimeout(t)
  }, [gameId, followGame, accent])
  useEffect(() => () => void dualSenseLight(...accent), [accent])
  useEffect(() => () => dualSenseStop(), [])
}

/** Prévient une fois quand la batterie de la manette passe sous 15 %. */
export function useLowBattery(battery: ReturnType<typeof usePadBattery>, toast: (text: string, error?: boolean) => void): void {
  const warned = useRef(false)
  useEffect(() => {
    const low = !!battery && !battery.wired && !battery.charging && (battery.pct ?? 100) <= 15
    if (low && !warned.current) toast(`Batterie de la manette faible (${battery!.pct} %) : pense à la recharger`, true)
    warned.current = low
  }, [battery?.pct, battery?.charging])
}

/** Heure affichée et chronomètre de la partie en cours. */
export function useSessionClock(running: AppState['running']): { clock: string; hms: string } {
  const [now, setNow] = useState(() => Date.now())
  const shown = useAppVisible()
  useEffect(() => {
    // Fenêtre cachée pendant la partie : pas de rafraîchissement de tout le mode manette chaque seconde.
    if (!shown) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), running ? 1000 : 15000)
    return () => clearInterval(t)
  }, [running, shown])
  const sec = running ? Math.floor((now - running.startedAt) / 1000) : 0
  const two = (n: number) => String(n).padStart(2, '0')
  return { clock: new Date(now).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), hms: `${Math.floor(sec / 3600)}:${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}` }
}

/** Image de fond du jeu choisi, chargée seulement si on s'y arrête un instant. `ready` : elle est bien celle de ce jeu. */
export function usePadBackdrop(game: Game | undefined, allowed: boolean): { bg?: string; ready: boolean } {
  const settledId = useSettled(game?.id, 900)
  const [shown, setShown] = useState<Game>()
  useEffect(() => {
    if (!allowed) return setShown(undefined)
    const t = setTimeout(() => setShown(game), 180)
    return () => clearTimeout(t)
  }, [game, allowed])
  const src = useHero(shown, !!shown && settledId === shown.id)
  return { bg: shown && allowed ? src : undefined, ready: !!shown && shown.id === game?.id }
}
