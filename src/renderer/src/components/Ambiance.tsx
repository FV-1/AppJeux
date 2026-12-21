import { useEffect, useState } from 'react'
import { useApp } from '../lib/app'
import { ambianceOpacity, coverColorOf, useAmbianceTarget, type Rgb } from '../lib/ambiance'

/**
 * Voile aux couleurs du jeu affiché (Accueil, fiche), en haut de la zone principale. Il défile avec la page et
 * garde la dernière couleur pendant qu'il s'efface ou passe à celle du jeu suivant.
 */
export function Ambiance() {
  const { state } = useApp()
  const level = state.settings.ambiance ?? 'light'
  const id = useAmbianceTarget()
  const cover = id ? state.games.find((g) => g.id === id)?.fiche?.cover : undefined
  const on = level !== 'off' && !!id && !!cover
  const [color, setColor] = useState<{ id: string; rgb: Rgb | null } | null>(null)

  useEffect(() => {
    if (!on || !id || !cover) return
    let alive = true
    void coverColorOf(id, cover).then((rgb) => alive && setColor({ id, rgb }))
    return () => {
      alive = false
    }
  }, [on, id, cover])

  // Jusqu'à ce que la couleur du nouveau jeu soit lue, l'ancienne reste : pas de clignotement entre deux jeux.
  const opacity = on && color ? ambianceOpacity(color.rgb, level) : 0
  return <div className="ambiance" aria-hidden="true" data-game={on ? color?.id : undefined} style={{ backgroundColor: color?.rgb ? `rgb(${color.rgb.join(', ')})` : undefined, opacity }} />
}
