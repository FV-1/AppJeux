// Mode manette : Accueil, avec le jeu sélectionné en vedette et les rangées de jaquettes.
import type { Game } from '@shared/types'
import type { PadStyle } from '../lib/gamepad'
import { Card, GAP, Spotlight } from './PadViews'

export interface PadRow {
  id: string
  title: string
  games: Game[]
}

// Taille fixe des rangées (jaquettes au format 2:3) ; dessous, le nom du jeu sélectionné en taille TV.
const ROW_H = 430
const COVER_W = 184

export function PadHome({ game, rows, row, rowCols, style, running }: {
  game: Game | undefined
  rows: PadRow[]
  row: number
  /** Colonne choisie dans chaque rangée. */
  rowCols: Record<string, number>
  style: PadStyle
  running: boolean
}) {
  if (!game) return <div className="bp-empty">Ta bibliothèque est vide.</div>
  return (
    <>
      <Spotlight game={game} style={style} running={running} />
      <div className="bp-rows">
        <div className="bp-rows-inner" style={{ transform: `translateY(${-row * ROW_H}px)` }}>
          {rows.map((r, ri) => {
            const c = Math.min(rowCols[r.id] ?? 0, r.games.length - 1)
            const offset = Math.max(0, c - 1) * (COVER_W + GAP)
            return (
              <section key={r.id} className={'bp-row' + (ri === row ? ' on' : '')} style={{ height: ROW_H }}>
                <h2>
                  {r.title} <span>{r.games.length}</span>
                </h2>
                <div className="bp-strip" style={{ transform: `translateX(${-offset}px)` }}>
                  {r.games.map((g, gi) => (
                    <Card key={g.id} game={g} focus={ri === row && gi === c} width={COVER_W} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </>
  )
}
