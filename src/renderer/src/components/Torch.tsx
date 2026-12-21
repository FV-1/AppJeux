// Mode lampe torche : la fiche d'un jeu d'horreur est dans le noir, la souris l'éclaire.
// Les calques couvrent la partie visible de la zone principale (position fixe) et laissent passer les clics.
import { useEffect, useRef, useState } from 'react'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { EYE_SPOTS, eyesLit, isHorror, nextSpot, torchMessage, torchRadius } from '../lib/torch'
import { useReducedMotion } from './Media'

/** Une unité de batterie toutes les 900 ms : un peu moins d'1 min 30 de lumière. */
const DRAIN_MS = 900
/** Temps avant que les yeux réapparaissent ailleurs. */
const HIDE_MS = 2200

export function Torch({ game: g }: { game: Game }) {
  const { state } = useApp()
  // Lumière rallumée : pour cette visite de la fiche seulement.
  const [lit, setLit] = useState<string | null>(null)
  if (state.settings.horrorTorch === false || g.missing || !isHorror(g) || lit === g.id) return null
  return <TorchLayer key={g.id} game={g} onLight={() => setLit(g.id)} />
}

type Box = { left: number; top: number; width: number; height: number }
type Point = { x: number; y: number }

function TorchLayer({ game: g, onLight }: { game: Game; onLight: () => void }) {
  const reduce = useReducedMotion()
  const anchor = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [beam, setBeam] = useState<Point>({ x: 360, y: 340 })
  const [battery, setBattery] = useState(100)
  const [spot, setSpot] = useState(0)
  const [hidden, setHidden] = useState(false)
  const radius = torchRadius(battery)
  const live = useRef({ beam, radius })
  live.current = { beam, radius }

  // Zone éclairable : la partie visible de la zone principale.
  useEffect(() => {
    const main = anchor.current?.closest<HTMLElement>('.main')
    if (!main) return
    const measure = () => {
      const r = main.getBoundingClientRect()
      setBox({ left: r.left, top: r.top, width: r.width, height: r.height })
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(main)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useEffect(() => {
    if (!box) return
    let raf = 0
    let last = live.current.beam
    const move = (e: PointerEvent) => {
      last = { x: e.clientX - box.left, y: e.clientY - box.top }
      if (!raf) raf = requestAnimationFrame(() => ((raf = 0), setBeam(last)))
    }
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
  }, [box])

  // La batterie se vide (pas avec « réduire les animations »).
  useEffect(() => {
    if (reduce) return
    const t = setInterval(() => setBattery((b) => Math.max(0, b - 1)), DRAIN_MS)
    return () => clearInterval(t)
  }, [reduce])

  // Les yeux fuient la lumière et réapparaissent ailleurs.
  useEffect(() => {
    if (box && !hidden && eyesLit(spot, beam, box.width, box.height, radius)) setHidden(true)
  }, [box, beam, spot, hidden, radius])
  useEffect(() => {
    if (!hidden || !box) return
    const t = setTimeout(() => {
      setSpot((s) => nextSpot(s, live.current.beam, box.width, box.height, live.current.radius))
      setHidden(false)
    }, HIDE_MS)
    return () => clearTimeout(t)
  }, [hidden, box])

  const recharge = () => setBattery(100)
  const dark = `radial-gradient(circle ${radius}px at ${Math.round(beam.x)}px ${Math.round(beam.y)}px, rgb(255 228 180 / .07) 0%, rgb(0 0 0 / 0) 45%, rgb(2 3 5 / .62) 78%, rgb(2 3 5 / .985) 100%)`
  return (
    <>
      <span ref={anchor} hidden />
      {box && (
        <div className="torch" style={box}>
          <span className="torch-note" aria-hidden="true">
            {torchMessage(g.id)}
          </span>
          <div className="torch-dark" aria-hidden="true" style={{ background: dark }} />
          <div className={'torch-flicker' + (battery < 20 ? ' hard' : '')} aria-hidden="true" />
          <div className={'torch-eyes' + (hidden ? ' gone' : '')} aria-hidden="true" style={{ left: `${EYE_SPOTS[spot][0]}%`, top: `${EYE_SPOTS[spot][1]}%` }}>
            <i />
            <i />
          </div>
          <div className="torch-hud" role="group" aria-label="Lampe torche">
            <span className="torch-battery" aria-hidden="true">
              <i className={battery < 20 ? 'low' : undefined} style={{ width: `${battery}%` }} />
            </span>
            <span className="torch-level" aria-label={`Batterie de la lampe : ${battery} %`}>
              {battery} %
            </span>
            <button className="btn btn-sm" onClick={recharge}>
              Recharger
            </button>
            <button className="btn btn-sm" onClick={onLight}>
              Allumer la lumière
            </button>
          </div>
          {battery === 0 && (
            <div className="torch-dead" role="status">
              <b>Plus de batterie.</b>
              <button className="btn" onClick={recharge}>
                Recharger la lampe
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
