// Choix du wiki Fandom d'une Série : aperçu des familles trouvées avant de l'utiliser, aucun wiki, ou retour
// à la recherche automatique. La Série est alors refaite (les cartes déjà possédées restent).
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { CARD_KINDS, KIND_PLURALS, type WikiPreview } from '@shared/cards'
import { useApp } from '../lib/app'
import { errorMessage } from '../lib/format'

/** Adresse lisible d'un wiki : « zelda/fr » → zelda.fandom.com/fr */
export const wikiAddress = (wiki: string) => {
  const [host, lang] = wiki.split('/')
  return `${host}.fandom.com${lang ? `/${lang}` : ''}`
}

export function WikiPicker({ gameId, title, current, override, onClose }: { gameId: string; title: string; current?: string; override?: string | null; onClose(): void }) {
  const { run, toast } = useApp()
  const [input, setInput] = useState(override ?? current ?? '')
  const [preview, setPreview] = useState<WikiPreview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null)

  const look = async () => {
    setBusy('preview')
    setError('')
    setPreview(null)
    try {
      setPreview(await window.api.cardsWikiPreview(input))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const apply = async (wiki: string | null | undefined, done: string) => {
    setBusy('apply')
    const ok = await run(window.api.cardsSetWiki(gameId, wiki).then(() => true))
    setBusy(null)
    if (ok) {
      toast(done)
      onClose()
    }
  }
  const total = preview ? Object.values(preview.families).reduce((t, n) => t + (n ?? 0), 0) : 0

  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal wiki-picker fade-in" role="dialog" aria-modal="true" aria-label={`Wiki de ${title}`}>
        <h2>Wiki de {title}</h2>
        <p className="muted">
          Les personnages, boss, armes et objets de la série viennent de ce wiki Fandom.{' '}
          {override === null ? 'Aucun wiki n’est utilisé pour ce jeu.' : current ? `Actuellement : ${wikiAddress(current)}${override ? ' (choisi à la main)' : ' (trouvé automatiquement)'}.` : 'Aucun wiki trouvé automatiquement.'}
        </p>
        <form
          className="row"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault()
            void look()
          }}
        >
          <input className="input" aria-label="Adresse du wiki" placeholder="hades, zelda/fr ou https://hades.fandom.com" value={input} onChange={(e) => setInput(e.target.value)} autoFocus />
          <button className="btn" type="submit" disabled={!input.trim() || !!busy}>
            {busy === 'preview' ? 'Lecture…' : 'Aperçu'}
          </button>
        </form>
        {error && (
          <p role="alert" className="download-error">
            {error}
          </p>
        )}
        {preview && (
          <div className="wiki-preview">
            <b>{preview.name}</b> <span className="dim">{wikiAddress(preview.wiki)}</span>
            <p className="muted">{total ? `${total} cartes avec image :` : 'Aucune carte trouvée sur ce wiki (catégories inconnues ou pages sans image).'}</p>
            <div className="row wrap" style={{ gap: 6 }}>
              {CARD_KINDS.filter((k) => preview.families[k]).map((k) => (
                <span key={k} className="tag">
                  {KIND_PLURALS[k]} · {preview.families[k]}
                </span>
              ))}
            </div>
          </div>
        )}
        <p className="dim" style={{ margin: 0, fontSize: 13 }}>
          La série est refaite : tes cartes déjà obtenues restent, les autres viennent du wiki choisi.
        </p>
        <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-danger" disabled={!!busy} onClick={() => apply(null, 'Série refaite sans wiki')}>
            Aucun wiki
          </button>
          {override !== undefined && (
            <button className="btn" disabled={!!busy} onClick={() => apply(undefined, 'Wiki retrouvé automatiquement')}>
              Recherche automatique
            </button>
          )}
          <button className="btn" disabled={!!busy} onClick={onClose}>
            Annuler
          </button>
          <button className="btn btn-primary" disabled={!preview || !total || !!busy} onClick={() => preview && apply(preview.wiki, `Série refaite d’après ${wikiAddress(preview.wiki)}`)}>
            {busy === 'apply' ? 'Création de la série…' : 'Utiliser ce wiki'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
