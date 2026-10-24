// Fenêtres de question de l'appli, à la place des fenêtres de Windows : même style que le reste de
// l'interface, utilisables à la souris, au clavier et à la manette. Les questions du processus principal
// (téléchargements, VirusTotal) passent aussi par ici.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AskOptions } from '@shared/types'
import { useGamepad } from '../lib/gamepad'
import { Icon } from './Icon'

interface Pending extends AskOptions {
  key: number
  done: (response: number) => void
}

let enqueue: ((p: Pending) => void) | null = null
let nextKey = 1

/** Pose une question ; renvoie l'indice du bouton choisi (cancelId si la fenêtre est fermée). */
export function ask(o: AskOptions): Promise<number> {
  return new Promise((resolve) => {
    const p = { ...o, key: nextKey++, done: resolve }
    if (enqueue) enqueue(p)
    else resolve(o.cancelId ?? 0)
  })
}

/** Confirmation à deux boutons (Annuler / action) ; true si l'action est choisie. */
export async function confirmAction(o: { title: string; message: string; detail?: string; confirm: string; cancel?: string; tone?: AskOptions['tone'] }): Promise<boolean> {
  const danger = o.tone === 'danger'
  // Action destructive : le bouton sûr est sélectionné à l'ouverture.
  return (await ask({ title: o.title, message: o.message, detail: o.detail, buttons: [o.cancel ?? 'Annuler', o.confirm], defaultId: danger ? 0 : 1, cancelId: 0, tone: o.tone })) === 1
}

/** Affiche les questions une à une, dans l'ordre d'arrivée. */
export function DialogHost() {
  const [queue, setQueue] = useState<Pending[]>([])
  useEffect(() => {
    enqueue = (p) => setQueue((q) => [...q, p])
    const off = window.api.onAsk((r) => enqueue?.({ ...r, key: nextKey++, done: (response) => void window.api.answerAsk(r.id, response) }))
    return () => {
      enqueue = null
      off()
    }
  }, [])
  const current = queue[0]
  if (!current) return null
  return (
    <DialogBox
      key={current.key}
      request={current}
      onAnswer={(response) => {
        current.done(response)
        setQueue((q) => q.slice(1))
      }}
    />
  )
}

function DialogBox({ request: r, onAnswer }: { request: Pending; onAnswer: (response: number) => void }) {
  const cancelId = r.cancelId ?? 0
  const [focus, setFocus] = useState(r.defaultId ?? r.buttons.length - 1)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => buttons.current[focus]?.focus(), [focus])

  // Clavier : Échap ferme, ← → changent de bouton. Capté avant les raccourcis du reste de l'appli.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAnswer(cancelId)
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') setFocus((f) => Math.max(0, f - 1))
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') setFocus((f) => Math.min(r.buttons.length - 1, f + 1))
      else if (e.key !== 'Enter' && e.key !== ' ') return
      // Entrée et Espace activent le bouton sélectionné (comportement normal d'un bouton).
      if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [cancelId, onAnswer, r.buttons.length])

  // Manette : ← → (ou ↑ ↓) pour choisir, A pour valider, B pour fermer.
  useGamepad(
    (a) => {
      if (a === 'left' || a === 'up') setFocus((f) => Math.max(0, f - 1))
      else if (a === 'right' || a === 'down') setFocus((f) => Math.min(r.buttons.length - 1, f + 1))
      else if (a === 'a') onAnswer(focus)
      else if (a === 'b') onAnswer(cancelId)
    },
    true,
    true
  )

  const last = r.buttons.length - 1
  const icon = r.tone === 'danger' ? 'trash' : r.tone === 'warning' ? 'warn' : null
  return createPortal(
    <div className="overlay dialog-overlay" onMouseDown={(e) => e.target === e.currentTarget && onAnswer(cancelId)}>
      <div className={'modal dialog fade-in ' + (r.tone ?? 'info')} role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-text">
        <div className="dialog-head">
          {icon && (
            <span className="dialog-icon" aria-hidden="true">
              <Icon name={icon} size={20} />
            </span>
          )}
          <div className="grow">
            <span className="dialog-kicker">{r.title}</span>
            <h2 id="dialog-title">{r.message}</h2>
          </div>
        </div>
        {r.detail && (
          <p id="dialog-text" className="dialog-detail">
            {r.detail}
          </p>
        )}
        <div className="dialog-actions">
          {r.buttons.map((label, i) => (
            <button
              key={label}
              ref={(el) => {
                buttons.current[i] = el
              }}
              className={'btn' + (i === last && i !== cancelId ? (r.tone === 'danger' ? ' btn-danger-solid' : ' btn-primary') : '') + (i === focus ? ' focus' : '')}
              onFocus={() => setFocus(i)}
              onClick={() => onAnswer(i)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
