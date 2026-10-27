// Filtres regroupés derrière un seul bouton : chaque famille (Plateforme, Genre, Mode de jeu…) se choisit
// en pastilles. Plusieurs valeurs d'une même famille s'additionnent (l'une OU l'autre), les familles se
// combinent entre elles (l'une ET l'autre). Les compteurs tiennent compte des autres familles choisies.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'

export interface Facet<T> {
  key: string
  label: string
  /** Valeurs portées par un élément (un jeu peut avoir plusieurs genres). */
  values: (item: T) => string[]
  /** Ordre fixe des valeurs ; sinon de la plus fréquente à la plus rare. */
  order?: string[]
  valueLabel?: (value: string) => string
}

export interface FilterGroup { label: string; keys: string[] }

export type Selection = Record<string, string[]>

export const activeCount = (sel: Selection) => Object.values(sel).reduce((n, v) => n + v.length, 0)

/** L'élément passe tous les filtres choisis, sauf ceux de la famille `except` (pour ses compteurs). */
export function passes<T>(item: T, facets: Facet<T>[], sel: Selection, except?: string): boolean {
  return facets.every((f) => {
    const chosen = sel[f.key]
    if (!chosen?.length || f.key === except) return true
    const own = f.values(item)
    return chosen.some((v) => own.includes(v))
  })
}

export function FiltersButton<T>({ items, facets, sel, onChange, groups }: { items: T[]; facets: Facet<T>[]; sel: Selection; onChange: (s: Selection) => void; groups?: FilterGroup[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  // Décalage horizontal de la fenêtre pour qu'elle reste entière dans la fenêtre d'AppJeux (marge de 16 px).
  const [left, setLeft] = useState(0)
  const n = facets.reduce((sum, f) => sum + (sel[f.key]?.length ?? 0), 0)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const id = useId()
  const clear = () => onChange(Object.fromEntries(Object.entries(sel).filter(([key]) => !facets.some(f => f.key === key))))

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const b = box.current?.getBoundingClientRect()
      const w = pop.current?.offsetWidth ?? 0
      if (!b) return
      setLeft(Math.max(16 - b.left, Math.min(0, window.innerWidth - 16 - b.left - w)))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  // Valeurs de chaque famille avec leur nombre d'éléments (selon les autres filtres choisis).
  const sections = useMemo(
    () =>
      facets
        .map((f) => {
          const counts = new Map<string, number>()
          for (const item of items) {
            if (!passes(item, facets, sel, f.key)) continue
            for (const v of new Set(f.values(item))) counts.set(v, (counts.get(v) ?? 0) + 1)
          }
          // Une valeur choisie reste visible même si plus aucun élément ne la porte.
          for (const v of sel[f.key] ?? []) if (!counts.has(v)) counts.set(v, 0)
          const values = [...counts.entries()].sort((a, b) =>
            f.order ? f.order.indexOf(a[0]) - f.order.indexOf(b[0]) : b[1] - a[1] || a[0].localeCompare(b[0], 'fr')
          )
          return { facet: f, values }
        })
        .filter((s) => s.values.length > 0),
    [items, facets, sel]
  )

  const toggle = (key: string, value: string) => {
    const chosen = sel[key] ?? []
    onChange({ ...sel, [key]: chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value] })
  }

  const sectionContent = ({ facet, values }: (typeof sections)[number], heading = true) => <section key={facet.key} aria-label={facet.label}>
    {heading && <h3 className="label-up">{facet.label}</h3>}
    <div className="chips">{values.map(([value, count]) => <button key={value} className={'chip chip-sm' + (sel[facet.key]?.includes(value) ? ' on' : '')} aria-pressed={!!sel[facet.key]?.includes(value)} disabled={!count && !sel[facet.key]?.includes(value)} onClick={() => toggle(facet.key, value)}>{facet.valueLabel?.(value) ?? value} <span className="chip-count">{count}</span></button>)}</div>
  </section>

  return (
    <div ref={box} className="filters">
      <button className={'btn' + (n ? ' active' : '')} aria-expanded={open} aria-haspopup="dialog" onClick={() => { if (!open) setExpanded(new Set(groups?.filter(g => g.keys.some(key => sel[key]?.length)).map(g => g.label))); setOpen(!open) }}>
        <Icon name="sliders" size={17} /> Filtres
        {n > 0 && <span className="count-badge">{n}</span>}
      </button>
      {open && (
        <div ref={pop} className={'filters-pop fade-in' + (groups ? ' filters-grouped' : '')} role="dialog" aria-label="Filtres" style={{ left }}>
          {groups ? groups.map((group, index) => {
            const children = sections.filter(s => group.keys.includes(s.facet.key))
            const count = group.keys.reduce((sum, key) => sum + (sel[key]?.length ?? 0), 0)
            return <section className="filters-group" key={group.label}>
              <button className="filters-group-toggle" aria-expanded={expanded.has(group.label)} aria-controls={`${id}-${index}`} onClick={() => setExpanded(previous => { const next = new Set(previous); if (next.has(group.label)) next.delete(group.label); else next.add(group.label); return next })}><span>{group.label}</span>{count > 0 && <span className="count-badge">{count}</span>}<Icon name="chevron" size={15} className={expanded.has(group.label) ? 'up' : ''} /></button>
              <div id={`${id}-${index}`} className="filters-group-body" hidden={!expanded.has(group.label)}>{children.length ? children.map(child => sectionContent(child, children.length > 1)) : <p className="muted">Aucun choix disponible pour ces jeux.</p>}</div>
            </section>
          }) : sections.map(section => sectionContent(section))}
          {n > 0 && (
            <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={clear}>
              <Icon name="x" size={14} /> Tout effacer
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Filtres choisis, en pastilles retirables sous la barre d'outils. */
export function ActiveFilters<T>({ facets, sel, onChange, shown }: { facets: Facet<T>[]; sel: Selection; onChange: (s: Selection) => void; shown: string }) {
  if (!facets.some(f => sel[f.key]?.length)) return null
  return (
    <div className="row wrap active-filters" aria-label="Filtres actifs">
      {facets.flatMap((f) =>
        (sel[f.key] ?? []).map((v) => (
          <button key={f.key + v} className="chip chip-sm on" title={`Retirer le filtre ${f.label} : ${f.valueLabel?.(v) ?? v}`} onClick={() => onChange({ ...sel, [f.key]: sel[f.key].filter((x) => x !== v) })}>
            {f.valueLabel?.(v) ?? v} <Icon name="x" size={12} />
          </button>
        ))
      )}
      <button className="link" onClick={() => onChange(Object.fromEntries(Object.entries(sel).filter(([key]) => !facets.some(f => f.key === key))))}>
        Tout effacer
      </button>
      <span className="muted" style={{ marginLeft: 'auto', fontSize: 13 }}>
        {shown}
      </span>
    </div>
  )
}
