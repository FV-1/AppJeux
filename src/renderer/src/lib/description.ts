import { useEffect, useState } from 'react'
import type { Game } from '@shared/types'

/**
 * Description complète d'un Jeu, demandée à l'ouverture de sa Fiche : elle ne fait pas partie de l'état
 * partagé (trop lourde pour être renvoyée à chaque changement). Relue quand la Fiche ou sa présentation change de source.
 */
export function useDescription(g: Game): { html?: string; text?: string } {
  const [desc, setDesc] = useState<{ html?: string; text?: string }>({})
  const key = `${g.id}|${g.fiche?.source}|${g.fiche?.title}|${g.fiche?.steamAppId}|${g.fiche?.descriptionSource}`
  useEffect(() => {
    setDesc({})
    let alive = true
    void window.api.gameDescription(g.id).then((d) => alive && setDesc(d), () => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return desc
}
