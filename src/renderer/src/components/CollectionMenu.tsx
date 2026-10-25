import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { displayName } from '../lib/format'
import { visual } from '../lib/visual'
import { Cover } from './common'
import { Icon } from './Icon'

/** Bouton « Collections » d'une page de jeu : cocher les Collections, ou en créer une. `compact` : icône seule (barre de la bannière). */
export function CollectionMenu({ game, compact = false }: { game: Game; compact?: boolean }) {
  const { state, run } = useApp()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const ids = game.collectionIds ?? []

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const toggle = (id: string) =>
    run(window.api.updateGame(game.id, { collectionIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }))

  return (
    <div ref={box} style={{ position: 'relative' }}>
      {compact ? (
        <button
          className="btn hero-tool"
          aria-label={ids.length ? `Collections (${ids.length})` : 'Ajouter à une Collection'}
          title={ids.length ? `${ids.length} collection${ids.length > 1 ? 's' : ''}` : 'Ajouter à une Collection'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="list" size={19} />
          {ids.length > 0 && <span className="hero-tool-count">{ids.length}</span>}
        </button>
      ) : (
        <button
          className="btn btn-ghost"
          style={{ height: 54, borderRadius: 13, padding: '0 18px' }}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="plus" size={16} />
          {ids.length ? `${ids.length} collection${ids.length > 1 ? 's' : ''}` : 'Collection'}
        </button>
      )}
      {open && (
        <div className="menu" style={{ width: 280 }}>
          {/* Les collections automatiques se remplissent seules : pas de case à cocher. */}
          {state.collections.filter((c) => !c.rules).map((c) => (
            <label key={c.id} className="row" style={{ gap: 10, padding: '9px 12px', borderRadius: 9, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={ids.includes(c.id)} onChange={() => toggle(c.id)} style={{ width: 17, height: 17, accentColor: 'var(--accent)' }} />
              {c.name}
            </label>
          ))}
          {state.collections.some((c) => !c.rules) && <hr />}
          <form
            className="row"
            style={{ gap: 6, padding: 6 }}
            onSubmit={async (e) => {
              e.preventDefault()
              if (!name.trim()) return
              const id = await run(window.api.createCollection(name))
              if (id) await run(window.api.updateGame(game.id, { collectionIds: [...ids, id] }))
              setName('')
            }}
          >
            <input className="input" style={{ height: 36 }} placeholder="Nouvelle collection" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-sm btn-primary" aria-label="Créer la collection">
              <Icon name="plus" size={15} />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

/** Choisir, depuis une Collection, les jeux de la Bibliothèque qui en font partie. */
export function CollectionGamesPicker({ collectionId, onClose }: { collectionId: string; onClose: () => void }) {
  const { state, run } = useApp()
  const [q, setQ] = useState('')
  const name = state.collections.find((c) => c.id === collectionId)?.name ?? 'Collection'
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const term = q.trim().toLowerCase()
  const games = useMemo(
    () => [...state.games].sort((a, b) => displayName(a).localeCompare(displayName(b), 'fr')).filter((g) => !term || displayName(g).toLowerCase().includes(term)),
    [state.games, term]
  )
  const count = state.games.filter((g) => g.collectionIds?.includes(collectionId)).length
  const toggle = (g: Game) => {
    const ids = g.collectionIds ?? []
    void run(window.api.updateGame(g.id, { collectionIds: ids.includes(collectionId) ? ids.filter((x) => x !== collectionId) : [...ids, collectionId] }))
  }
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal fade-in" role="dialog" aria-modal="true" aria-label={`Jeux de la collection ${name}`}>
        <div className="row between">
          <div>
            <h2>Ajouter des jeux à « {name} »</h2>
            <small className="muted">
              {count} jeu{count > 1 ? 'x' : ''} dans cette collection
            </small>
          </div>
          <button className="btn btn-sm" aria-label="Fermer" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <input className="input" style={{ flex: 'none' }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un jeu de la bibliothèque" />
        <div className="results">
          {!games.length && <p className="muted">Aucun jeu ne correspond.</p>}
          {games.map((g) => {
            const inside = !!g.collectionIds?.includes(collectionId)
            return (
              <button key={g.id} className={'result' + (inside ? ' on' : '')} aria-pressed={inside} onClick={() => toggle(g)}>
                <Cover src={visual(g, 'cover')} title={displayName(g)} />
                <b className="grow">{displayName(g)}</b>
                <span className={'pick-check' + (inside ? ' on' : '')}>{inside && <Icon name="check" size={15} />}</span>
              </button>
            )
          })}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" onClick={onClose}>
            Terminé
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
