import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

const COLLAPSED_HEIGHT = 520

/** Texte brut en paragraphes et listes (« • » ou « * » en début de ligne). */
function PlainText({ text }: { text: string }) {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n').map((l) => l.trim()).filter(Boolean)
        if (lines.every((l) => /^[•*-]\s/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^[•*-]\s+/, '')}</li>
              ))}
            </ul>
          )
        // Une ligne courte en capitales sert de titre de section.
        if (lines.length === 1 && lines[0].length < 60 && lines[0] === lines[0].toUpperCase() && /[A-ZÀ-Ý]/.test(lines[0]))
          return <h3 key={i}>{lines[0]}</h3>
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {l}
              </span>
            ))}
          </p>
        )
      })}
    </>
  )
}

/**
 * Présentation d'un jeu : le résumé en accroche, puis la description complète mise en forme,
 * repliée au-delà d'une certaine hauteur.
 */
export function Description({ summary, html, text, empty, footnote, full = false }: { summary?: string; html?: string; text?: string; empty?: ReactNode; footnote?: ReactNode; full?: boolean }) {
  const body = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(false)
  // Le résumé sert d'accroche ; si la description commence par lui, on ne le répète pas dans le corps.
  const s = summary?.trim()
  const flat = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  const htmlRepeatsSummary = !!(s && html && flat(html).startsWith(flat(s).slice(0, 40)))
  const lead = s && !htmlRepeatsSummary ? s : undefined
  if (s && text && !html && text.trim().startsWith(s)) text = text.trim().slice(s.length).trim() || undefined

  useLayoutEffect(() => {
    const el = body.current
    if (!el) return
    const check = () => setLong(!full && el.scrollHeight > COLLAPSED_HEIGHT + 80)
    check()
    // Les images de la description changent la hauteur en se chargeant.
    const imgs = [...el.querySelectorAll('img')]
    imgs.forEach((i) => i.addEventListener('load', check))
    return () => imgs.forEach((i) => i.removeEventListener('load', check))
  }, [html, text])

  if (!lead && !html && !text) return <div className="description muted">{empty}</div>

  return (
    <div className="description">
      {lead && <p className="desc-lead selectable">{lead}</p>}
      {(html || text) && (
        <div className={'desc-body' + (long && !open ? ' clamped' : '')} style={long && !open ? { maxHeight: COLLAPSED_HEIGHT } : undefined}>
          <div ref={body} className="rich selectable">
            {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <PlainText text={text!} />}
          </div>
        </div>
      )}
      {long && (
        <button className="btn btn-sm desc-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Afficher moins' : 'Afficher toute la présentation'}
          <Icon name="chevron" size={15} className={open ? 'up' : ''} />
        </button>
      )}
      {footnote && <p className="dim" style={{ fontSize: 13, margin: 0 }}>{footnote}</p>}
    </div>
  )
}
