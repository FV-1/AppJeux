import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

/**
 * Panneau qui glisse depuis la droite, sous la barre de titre : Échap, la croix ou un clic à côté le ferment.
 * Une fenêtre, une liste ou un menu ouvert depuis le panneau garde Échap pour lui.
 */
export function Drawer({ title, onClose, wide = false, children }: { title: string; onClose: () => void; /** Pour un tableau large (config requise). */ wide?: boolean; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  // onClose change à chaque rendu de la fiche : gardé dans une ref pour ne pas reprendre le focus à chaque fois.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.overlay, .select-list, .ctx-menu')) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      back?.focus?.()
    }
  }, [])
  return createPortal(
    <div className="drawer-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={'drawer' + (wide ? ' drawer-wide' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <header className="drawer-head">
          <h2>{title}</h2>
          <button className="btn btn-sm btn-square" aria-label="Fermer" title="Fermer (Échap)" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
      </aside>
    </div>,
    document.body
  )
}
