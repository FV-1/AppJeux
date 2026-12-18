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

/** Longueur au-delà de laquelle la phrase de la bannière est coupée (à un mot). */
const BANNER_MAX = 220

/**
 * Phrase d'accroche pour une bannière : la première phrase du résumé, sans parenthèses ni « stylisé … »
 * (tournures d'encyclopédie des résumés tirés de Wikipédia). Une première phrase très courte garde la suivante.
 */
export function bannerLine(summary?: string): string {
  let s = (summary ?? '').replace(/\s+/g, ' ').trim()
  for (let before = ''; before !== s; ) {
    before = s
    s = s.replace(/\s*\([^()]*\)/g, '')
  }
  s = s.replace(/,\s*stylisée?\s[^,]+,/g, '').replace(/\s+([,.])/g, '$1')
  const sentences = s.split(/(?<=[.!?…])\s+(?=[«"A-ZÀ-ÖØ-Þ])/)
  let line = sentences[0] ?? ''
  if (line.length < 60 && sentences[1]) line += ' ' + sentences[1]
  if (line.length > BANNER_MAX) line = line.slice(0, BANNER_MAX).replace(/[\s,;:]+\S*$/, '') + '…'
  return line
}
