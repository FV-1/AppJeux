import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import type { Game, SgdbImage, VisualKind } from '@shared/types'
import { useApp } from '../lib/app'
import { displayName, errorMessage } from '../lib/format'
import { Icon } from './Icon'

const KINDS: [VisualKind, string][] = [
  ['cover', 'Jaquettes'],
  ['hero', 'Bannières'],
  ['logo', 'Logos']
]

/** Galerie des visuels de la communauté SteamGridDB pour un jeu ; un clic applique le visuel. */
export interface SgdbTarget {
  title: string
  assets(kind: VisualKind): Promise<SgdbImage[]>
  apply(kind: VisualKind, image: SgdbImage): Promise<void>
}
type PickerProps = { initialKind?: VisualKind; onClose: () => void } & ({ game: Game; target?: never } | { game?: never; target: SgdbTarget })
export function SgdbPicker({ game, target, initialKind = 'cover', onClose }: PickerProps) {
  const { run, toast, go } = useApp()
  const [kind, setKind] = useState<VisualKind>(initialKind)
  const [animated, setAnimated] = useState(false)
  const [cache, setCache] = useState<Record<string, SgdbImage[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState<number | null>(null)
  const key = (k: VisualKind, a: boolean) => `${k}-${a ? 'anim' : 'fixe'}`
  const items = cache[key(kind, animated)]

  useEffect(() => {
    const k = key(kind, animated)
    if (cache[k]) return
    setError(null)
    let alive = true
    const request = target ? target.assets(kind) : window.api.sgdbAssets(game!.id, kind, animated)
    request.then(
      (list) => alive && setCache((c) => ({ ...c, [k]: list })),
      (err) => alive && setError(errorMessage(err))
    )
    return () => { alive = false }
  }, [kind, animated, game?.id, target, cache])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const apply = async (img: SgdbImage) => {
    setApplying(img.id)
    const ok = await run((target ? target.apply(kind, img) : window.api.setRemoteImage(game!.id, kind, img.url, img.animated)).then(() => true))
    setApplying(null)
    if (ok) toast(`${KINDS.find((k) => k[0] === kind)![1].slice(0, -1)}${img.animated ? ' animée' : ''} appliquée`)
  }

  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal sgdb fade-in" role="dialog" aria-modal="true" aria-label="Visuels SteamGridDB">
        <div className="row between">
          <div>
            <h2>Visuels SteamGridDB</h2>
            <span className="muted">{target?.title ?? displayName(game!)} · proposés par la communauté</span>
          </div>
          <button className="btn btn-sm" aria-label="Fermer" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="row between" style={{ alignItems: 'flex-end' }}>
          <div className="tabs" role="tablist" style={{ flex: 1 }}>
            {KINDS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={kind === k} className={'tab' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>
                {label}
                {cache[key(k, animated)] ? <span className="dim"> · {cache[key(k, animated)].length}</span> : null}
              </button>
            ))}
          </div>
          {!target && <div className="view-switch sgdb-anim" role="radiogroup" aria-label="Type de visuels">
            <button role="radio" aria-checked={!animated} className={!animated ? 'on' : ''} onClick={() => setAnimated(false)}>
              Fixes
            </button>
            <button role="radio" aria-checked={animated} className={animated ? 'on' : ''} onClick={() => setAnimated(true)}>
              Animés
            </button>
          </div>}
        </div>
        {animated && (
          <p className="dim" style={{ margin: 0, fontSize: 12.5 }}>
            Les visuels animés pèsent souvent plusieurs Mo : leur téléchargement peut prendre quelques secondes.
          </p>
        )}

        <div className="sgdb-scroll">
          {error ? (
            <div className="empty">
              <strong>Visuels indisponibles</strong>
              <span>{error}</span>
              {/clé/i.test(error) && (
                <button
                  className="btn"
                  onClick={() => {
                    onClose()
                    go({ page: 'settings', section: 'cles' })
                  }}
                >
                  Ouvrir les Clés API
                </button>
              )}
            </div>
          ) : !items ? (
            <p className="muted">Chargement des visuels…</p>
          ) : !items.length ? (
            <div className="empty">
              <strong>{animated ? 'Aucun visuel animé' : 'Aucun visuel trouvé'}</strong>
              <span>
                {animated
                  ? 'Personne n’a encore proposé de visuel animé de ce type pour ce jeu sur SteamGridDB.'
                  : 'SteamGridDB ne propose rien pour ce jeu, ou la Fiche associée ne correspond pas. Essaie « Changer la Fiche associée ».'}
              </span>
            </div>
          ) : (
            <div className={'sgdb-grid k-' + kind}>
              {items.map((img) => {
                const current = applying === img.id
                return (
                  <button key={img.id} className="sgdb-item" disabled={applying !== null} onClick={() => apply(img)} title={img.author ? `Par ${img.author}` : undefined}>
                    <span className="sgdb-thumb">
                      {/\.webm$/i.test(img.thumb) ? (
                        <video src={img.thumb} autoPlay muted loop playsInline />
                      ) : (
                        <img decoding="async" src={img.thumb} alt="" loading="lazy" />
                      )}
                      {img.animated && <span className="sgdb-anim-badge">Animé</span>}
                      {current && (
                        <span className="sgdb-busy">
                          <Icon name="refresh" size={22} className="spin" />
                        </span>
                      )}
                    </span>
                    <span className="sgdb-meta">
                      {img.width && img.height ? `${img.width}×${img.height}` : ''}
                      {img.style && img.style !== 'alternate' ? ` · ${img.style}` : ''}
                      {img.author ? ` · ${img.author}` : ''}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
