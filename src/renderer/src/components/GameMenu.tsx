import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { displayName } from '../lib/format'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { Icon } from './Icon'
import { confirmAction } from './Dialog'

/** Menu du clic droit sur un jeu : Jouer, Fiche, Favori, Collections, Dossier. */
export function useGameMenu(game: Game): { onContextMenu: (e: ReactMouseEvent) => void; menu: ReactNode } {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  return {
    onContextMenu: (e) => {
      e.preventDefault()
      setPos({ x: e.clientX, y: e.clientY })
    },
    menu: pos ? createPortal(<GameMenu game={game} x={pos.x} y={pos.y} onClose={() => setPos(null)} />, document.body) : null
  }
}

function GameMenu({ game: g, x, y, onClose }: { game: Game; x: number; y: number; onClose: () => void }) {
  const { state, run, go, toast } = useApp()
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ x, y })
  const [collections, setCollections] = useState(false)
  const ids = g.collectionIds ?? []
  const running = state.running?.gameId === g.id

  // Le menu reste entièrement dans la fenêtre, même ouvert près d'un bord.
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    setAt({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) })
  }, [x, y, collections])

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', key)
    window.addEventListener('blur', onClose)
    document.querySelector('.main')?.addEventListener('scroll', onClose, { once: true })
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const act = (fn: () => void) => () => {
    onClose()
    fn()
  }

  return (
    <div
      ref={box}
      className="ctx-menu fade-in"
      role="menu"
      aria-label={displayName(g)}
      style={{ left: at.x, top: at.y }}
      // Rendu dans un portail, le menu reste un enfant React de la ligne de la vue Liste : sans ces arrêts,
      // chaque clic (ou Entrée) remonterait jusqu'à elle et ouvrirait aussi la Fiche.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="ctx-title">{displayName(g)}</div>
      {g.missing ? (
        <button role="menuitem" onClick={act(() => run(window.api.relocateGame(g.id)))}>
          <Icon name="folder" size={16} /> Localiser le dossier
        </button>
      ) : (
        <button
          role="menuitem"
          disabled={!!state.running}
          onClick={act(() => {
            void run(window.api.launch(g.id), state.settings.minimizeToTray ? undefined : `${displayName(g)} est lancé`)
          })}
        >
          <Icon name="play" size={15} /> {running ? 'En cours' : 'Jouer'}
        </button>
      )}
      <button role="menuitem" onClick={act(() => go({ page: 'game', id: g.id }))}>
        <Icon name="grid" size={16} /> Voir la Fiche
      </button>
      <hr />
      <button role="menuitemcheckbox" aria-checked={g.favorite} onClick={act(() => run(window.api.updateGame(g.id, { favorite: !g.favorite })))}>
        <Icon name="heart" size={16} /> {g.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      </button>
      <button role="menuitem" aria-expanded={collections} onClick={() => setCollections(!collections)}>
        <Icon name="plus" size={16} /> Collections
        <Icon name="chevron" size={14} className="ctx-chevron" />
      </button>
      {collections && (
        <div className="ctx-sub">
          {!state.collections.some((c) => !c.rules) && <span className="dim" style={{ padding: '6px 10px', fontSize: 12.5 }}>Aucune collection</span>}
          {state.collections.filter((c) => !c.rules).map((c) => (
            <label key={c.id} className="ctx-check">
              <input
                type="checkbox"
                checked={ids.includes(c.id)}
                onChange={() =>
                  run(window.api.updateGame(g.id, { collectionIds: ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id] }))
                }
              />
              {c.name}
            </label>
          ))}
        </div>
      )}
      <hr />
      <button role="menuitem" onClick={act(() => run(window.api.openFolder(g.folder)))}>
        <Icon name="folder" size={16} /> Ouvrir le dossier
      </button>
      {!g.missing && (
        <button
          role="menuitem"
          className="danger"
          disabled={running}
          onClick={act(async () => {
            if (!(await confirmAction({ ...uninstallPrompt(g), confirm: 'Désinstaller', tone: 'danger' }))) return
            const r = await run(uninstallGame(g))
            if (r) toast(r.text, r.error)
          })}
        >
          <Icon name="trash" size={16} /> Désinstaller…
        </button>
      )}
    </div>
  )
}
