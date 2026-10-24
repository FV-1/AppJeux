import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icon'

export interface SelectOption<T extends string> {
  value: T
  label: string
  hint?: string
}

/** Liste déroulante au style de l'appli, à la place du menu natif de Windows. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  prefix,
  mono = false,
  width,
  ariaLabel
}: {
  value: T
  options: SelectOption<T>[]
  onChange: (v: T) => void
  /** Libellé affiché au-dessus (champ de formulaire). */
  label?: ReactNode
  /** Texte discret avant la valeur, ex. « Trier par ». */
  prefix?: string
  mono?: boolean
  width?: number | string
  ariaLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open, options, value])

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const pick = (o: SelectOption<T>) => {
    onChange(o.value)
    setOpen(false)
  }

  const onKey = (e: KeyboardEvent) => {
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault()
      setOpen(true)
      return
    }
    if (!open) return
    if (e.key === 'ArrowDown') setActive((i) => Math.min(options.length - 1, i + 1))
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1))
    else if (e.key === 'Enter' || e.key === ' ') pick(options[active])
    else if (e.key === 'Escape' || e.key === 'Tab') return setOpen(false)
    else return
    e.preventDefault()
  }

  const control = (
    <div ref={box} className={'select' + (open ? ' open' : '')} style={{ width }}>
      <button
        type="button"
        className={'select-btn' + (mono ? ' mono' : '')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={ariaLabel}
        onClick={() => setOpen(!open)}
        onKeyDown={onKey}
      >
        {prefix && <span className="select-prefix">{prefix}</span>}
        <span className="select-value">{current?.label}</span>
        <Icon name="chevron" size={16} className="select-chevron" />
      </button>
      {open && (
        <ul ref={list} id={id} role="listbox" className="select-list fade-in" aria-activedescendant={`${id}-${active}`}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={'select-option' + (i === active ? ' active' : '') + (mono ? ' mono' : '')}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(o)
              }}
            >
              <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span className="select-option-label">{o.label}</span>
                {o.hint && <span className="select-hint">{o.hint}</span>}
              </span>
              {o.value === value && <Icon name="check" size={15} className="select-check" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  if (!label) return control
  return (
    <div className="field">
      <span>{label}</span>
      {control}
    </div>
  )
}
