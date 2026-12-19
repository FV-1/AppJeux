import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

export interface MenuAction {
  label: string
  icon?: Parameters<typeof Icon>[0]['name']
  action: () => unknown
  disabled?: boolean
  danger?: boolean
  checked?: boolean
  separator?: boolean
}

/** Menu d'actions compact, utilisable au clavier et positionné dans la fenêtre. `small` : bouton-icône de 32 px, pour une ligne de liste. */
export function ActionMenu({ label, ariaLabel, items, primary = false, small = false }: { label: ReactNode; ariaLabel: string; items: MenuAction[]; primary?: boolean; small?: boolean }) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ left: 0, top: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = (focus = false) => { setOpen(false); if (focus) button.current?.focus() }
  useLayoutEffect(() => {
    if (!open) return
    const anchor = button.current!.getBoundingClientRect()
    const box = menu.current!.getBoundingClientRect()
    setAt({ left: Math.max(8, Math.min(anchor.right - box.width, window.innerWidth - box.width - 8)), top: anchor.bottom + box.height + 8 <= window.innerHeight ? anchor.bottom + 8 : Math.max(8, anchor.top - box.height - 8) })
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (event: MouseEvent) => { if (!button.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) close() }
    const hide = () => close()
    document.addEventListener('mousedown', outside)
    window.addEventListener('resize', hide)
    document.querySelector('.main')?.addEventListener('scroll', hide)
    return () => { document.removeEventListener('mousedown', outside); window.removeEventListener('resize', hide); document.querySelector('.main')?.removeEventListener('scroll', hide) }
  }, [open])
  return <>
    <button ref={button} className={'btn' + (small ? ' btn-sm btn-icon' : '') + (primary ? ' btn-primary' : '')} aria-label={ariaLabel} title={ariaLabel} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true) } }}>{label}</button>
    {open && createPortal(<div ref={menu} className="ctx-menu library-action-menu fade-in" role="menu" aria-label={ariaLabel} style={at} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return }
      if (event.key === 'Tab') { close(true); return }
      const actions = [...menu.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      const index = actions.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? (index + 1) % actions.length : event.key === 'ArrowUp' ? (index - 1 + actions.length) % actions.length : event.key === 'Home' ? 0 : event.key === 'End' ? actions.length - 1 : -1
      if (next >= 0) { event.preventDefault(); actions[next]?.focus() }
    }}>{items.map(item => <div className="library-menu-item" key={item.label}>{item.separator && <hr />}<button role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.checked} className={item.danger ? 'danger' : undefined} disabled={item.disabled} onClick={() => { close(true); void item.action() }}>{item.icon && <Icon name={item.icon} size={16} />}<span>{item.label}</span>{item.checked && <Icon name="check" size={15} />}</button></div>)}</div>, document.body)}
  </>
}
