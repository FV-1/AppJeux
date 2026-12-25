// Mode manette : Accueil. Rangées de jeux du thème classique, rangée de tuiles du thème PS5.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Collection, Game } from '@shared/types'
import type { PadRow } from '../components/PadHome'
import type { PadAction } from './gamepad'
import { collectionGames } from './libraryFacets'
import { byName } from './padLibrary'
import type { PadTools } from './padTools'
import { PS5_HOME, ps5RowGames, type Ps5Focus } from './ps5Home'

export function usePadRows(games: Game[], collections: Collection[], play: PadTools['play']) {
  const rows = useMemo<PadRow[]>(() => {
    const played = games.filter((g) => g.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
    const list: PadRow[] = [
      { id: 'recents', title: 'Reprendre', games: played.slice(0, 15) },
      { id: 'switch', title: 'Nintendo Switch', games: games.filter((g) => g.emulation?.system === 'switch').sort(byName) },
      { id: 'favoris', title: 'Favoris', games: games.filter((g) => g.favorite).sort(byName) },
      ...collections.map((c) => ({ id: c.id, title: c.name, games: collectionGames(c, games, collections).sort(byName) })),
      { id: 'jamais', title: 'Jamais lancés', games: games.filter((g) => !g.playtimeSec && !g.missing).sort((a, b) => b.addedAt - a.addedAt) },
      { id: 'tous', title: 'Tous les jeux', games: [...games].sort(byName) }
    ]
    return list.filter((r) => r.games.length)
  }, [games, collections])
  const [row, setRow] = useState(0)
  const [rowCols, setRowCols] = useState<Record<string, number>>({})
  const current = rows[Math.min(row, rows.length - 1)]
  const col = current ? Math.min(rowCols[current.id] ?? 0, current.games.length - 1) : 0
  // Rangée apparue ou disparue au-dessus (premier favori, nouvelle collection) : la sélection reste sur la même rangée.
  const rowId = useRef<string | undefined>(undefined)
  useEffect(() => {
    const i = rows.findIndex((r) => r.id === rowId.current)
    if (i >= 0 && i !== row) setRow(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])
  useEffect(() => {
    rowId.current = rows[row]?.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row])
  return {
    rows,
    row,
    rowCols,
    game: current?.games[col] as Game | undefined,
    /** Retour au premier jeu de « Reprendre » (fin de partie). */
    reset() {
      setRow(0)
      setRowCols((m) => ({ ...m, recents: 0 }))
    },
    input(a: PadAction) {
      if (!current) return
      const setCol = (c: number) => setRowCols((m) => ({ ...m, [current.id]: Math.max(0, Math.min(current.games.length - 1, c)) }))
      const moves: Partial<Record<PadAction, () => void>> = {
        left: () => setCol(col - 1),
        right: () => setCol(col + 1),
        up: () => setRow((r) => Math.max(0, r - 1)),
        down: () => setRow((r) => Math.min(rows.length - 1, r + 1)),
        lt: () => setCol(col - 6),
        rt: () => setCol(col + 6)
      }
      if (!moves[a]) return
      play('move')
      moves[a]!()
    }
  }
}

/** Rangée du thème PS5 (jeux puis tuile Bibliothèque) et sélection. */
export function usePs5Tiles(games: Game[]) {
  const row = useMemo(() => ps5RowGames(games), [games])
  const [focus, setFocus] = useState<Ps5Focus>(PS5_HOME)
  const tile = Math.min(focus.tile, row.length)
  // Jeu qui change de place dans la rangée (il vient d'être joué) : la sélection le suit.
  const id = useRef<string | undefined>(undefined)
  useEffect(() => {
    const i = row.findIndex((g) => g.id === id.current)
    if (i >= 0 && i !== focus.tile) setFocus((f) => ({ ...f, tile: i }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row])
  useEffect(() => {
    id.current = row[tile]?.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tile])
  return { row, focus: { ...focus, tile }, setFocus, onLibraryTile: focus.zone === 'tiles' && tile >= row.length }
}
