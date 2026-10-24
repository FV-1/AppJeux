// Fenêtre visible ou non. La page n'est jamais ralentie en arrière-plan (bouton PS / Xbox pendant une
// partie) et l'API Page Visibility la croit donc toujours affichée : c'est le processus principal qui prévient.
import { useEffect, useState } from 'react'

let visible = true
const listeners = new Set<(v: boolean) => void>()
window.api.onVisibility((v) => {
  if (v === visible) return
  visible = v
  for (const fn of listeners) fn(v)
})

export const appVisible = () => visible

export function onAppVisibility(fn: (v: boolean) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useAppVisible(): boolean {
  const [v, setV] = useState(visible)
  useEffect(() => onAppVisibility(setV), [])
  return v
}
