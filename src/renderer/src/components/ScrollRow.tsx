// Rangée qui défile horizontalement, sans barre de défilement : fondu sur le bord qui cache encore des éléments,
// flèches posées sur les bords et visibles au survol de la rangée (molette et glisser marchent aussi).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function ScrollRow({ className = 'strip', label = 'éléments', children }: { className?: string; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: true })
  const count = Array.isArray(children) ? children.length : 1
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setEdges({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 })
    update()
    el.addEventListener('scroll', update, { passive: true })
    // Absent des tests (jsdom) : la rangée se met alors à jour au défilement seulement.
    const ro = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro?.disconnect()
    }
  }, [count])
  const page = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' })
  return (
    <div className="scroll-row">
      <div ref={ref} className={className + (edges.end ? '' : ' more-right') + (edges.start ? '' : ' more-left')}>
        {children}
      </div>
      {!edges.start && (
        <button className="scroll-arrow prev" aria-label={`${label[0].toUpperCase()}${label.slice(1)} précédents`} onClick={() => page(-1)}>
          <Icon name="back" size={18} />
        </button>
      )}
      {!edges.end && (
        <button className="scroll-arrow next" aria-label={`${label[0].toUpperCase()}${label.slice(1)} suivants`} onClick={() => page(1)}>
          <Icon name="forward" size={18} />
        </button>
      )}
    </div>
  )
}

/** Lien discret « Tout voir › » à côté du titre d'une section. */
export function SeeAll({ label = 'Tout voir', onClick }: { label?: string; onClick: () => void }) {
  return (
    <button className="see-all" onClick={onClick}>
      {label}
      <Icon name="forward" size={14} />
    </button>
  )
}
