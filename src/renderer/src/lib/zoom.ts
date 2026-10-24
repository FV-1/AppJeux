// Applique le zoom de l'interface (shared/zoom.ts) et le recalcule quand la fenêtre change de taille
// (plein écran du mode manette, déplacement vers un autre écran, redimensionnement).
import { useEffect } from 'react'
import { uiZoom } from '@shared/zoom'

export function useUiZoom(padMode: boolean, uiScale: number): void {
  useEffect(() => {
    const apply = () => {
      const current = window.api.getZoom()
      // Taille de l'écran à 100 % : la taille visible multipliée par le zoom déjà appliqué.
      const screen = { width: window.innerWidth * current, height: window.innerHeight * current }
      const next = uiZoom(screen, padMode, uiScale)
      if (Math.abs(next - current) > 0.005) window.api.setZoom(next)
    }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [padMode, uiScale])
}
