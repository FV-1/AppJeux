// Carte à collectionner : face (image, nom, jeu, rareté, numéro), silhouette si manquante, et vue agrandie
// qui se retourne pour montrer le dos (description). Partagée par le mode bureau et le mode manette.
import { COVER_SIZES, coverSrcSet } from '@shared/thumbs'
import { memo, useState, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { craftCost, KIND_NAMES, RARITY_NAMES, rarityOf, type CardDef, type OwnedCard, type SeriesSummary } from '@shared/cards'

/** Reflet de la carte holographique qui suit le pointeur. */
function tilt(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`)
  e.currentTarget.style.setProperty('--my', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`)
}

export interface TradingCardProps {
  card: CardDef
  /** Nom du jeu. */
  title: string
  /** Cartes de la Série (0 : numéro seul). */
  total: number
  owned?: OwnedCard
  /** Exemplaire holographique (Booster) ; par défaut : holo si un exemplaire holo est possédé. */
  holo?: boolean
  /** Face cachée (Booster pas encore retourné). */
  hidden?: boolean
  isNew?: boolean
  focus?: boolean
  /** Toujours montrée de face, même sans exemplaire (Booster, vue agrandie). */
  reveal?: boolean
  className?: string
  style?: CSSProperties
  onClick?: () => void
}

export const TradingCard = memo(function TradingCard({ card, title, total, owned, holo, hidden, isNew, focus, reveal, className = '', style, onClick }: TradingCardProps) {
  const rarity = rarityOf(card)
  const missing = !reveal && !owned
  const shiny = holo ?? !!owned?.h
  const count = (owned?.n ?? 0) + (owned?.h ?? 0)
  const src = card.image ?? card.remote
  // Image déjà au format commun (carré, bords retirés, voir images.ts) : affichée telle quelle.
  const normalized = !!card.image?.includes('/carte2-')
  const cls = ['tcard', `r-${rarity}`, `k-${card.kind}`, shiny && !missing ? 'holo' : '', missing ? 'missing' : '', hidden ? 'hidden' : '', focus ? 'focus' : '', className].filter(Boolean).join(' ')
  const label = missing ? `${KIND_NAMES[card.kind]} manquante, ${card.n} sur ${total}` : `${card.name}, ${RARITY_NAMES[rarity]}${shiny ? ' holographique' : ''}`
  return (
    <button type="button" className={cls} style={style} aria-label={hidden ? 'Carte face cachée' : label} title={hidden ? undefined : label} onClick={onClick} onPointerMove={shiny ? tilt : undefined} tabIndex={onClick ? 0 : -1}>
      <span className="tcard-flip">
        <span className="tcard-face">
          <span className="tcard-art">
            {missing ? (
              <span className="tcard-unknown">?</span>
            ) : src ? (
              <>
                {/* Pas encore au format commun : entière et centrée, sur le fond flouté de la même image. */}
                {!normalized && card.kind !== 'cover' && <img className="tcard-bg" src={src} alt="" loading="lazy" decoding="async" draggable={false} />}
                <img className={'tcard-img' + (normalized ? ' fit' : '')} src={src} alt="" loading="lazy" decoding="async" draggable={false} />
              </>
            ) : null}
          </span>
          <span className="tcard-band">
            <b>{missing ? '???' : card.name}</b>
            <small>{title}</small>
          </span>
          <span className="tcard-foot">
            <span>{KIND_NAMES[card.kind]}</span>
            <span className="tcard-gem" aria-hidden="true" />
            <span>{total ? `${String(card.n).padStart(2, '0')}/${String(total).padStart(2, '0')}` : `n°${card.n}`}</span>
          </span>
          {shiny && !missing && <span className="tcard-shine" aria-hidden="true" />}
        </span>
        <span className="tcard-back" aria-hidden="true" />
      </span>
      {isNew && !hidden && <span className="tcard-new">NOUVEAU</span>}
      {count > 1 && !hidden && <span className="tcard-count">×{count}</span>}
    </button>
  )
})

export interface CardZoomProps {
  card: CardDef
  title: string
  total: number
  owned?: OwnedCard
  /** Résumé du jeu, au dos des cartes sans description. */
  summary?: string
  dust: number
  /** Retournée (dos visible) : commandée par le parent en mode manette. */
  flipped?: boolean
  onFlip?: () => void
  onCraft?: () => void
  onClose: () => void
  pad?: boolean
}

/** Carte agrandie : un clic la retourne ; une carte manquante peut être fabriquée avec de la Poussière. */
export function CardZoom({ card, title, total, owned, summary, dust, flipped, onFlip, onCraft, onClose, pad }: CardZoomProps) {
  const [ownFlip, setOwnFlip] = useState(false)
  const back = flipped ?? ownFlip
  const flip = onFlip ?? (() => setOwnFlip((f) => !f))
  const rarity = rarityOf(card)
  const cost = craftCost(rarity)
  const text = card.description || summary
  return createPortal(
    <div className={'overlay card-zoom' + (pad ? ' pad' : '')} onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="card-zoom-body fade-in" role="dialog" aria-modal="true" aria-label={owned ? card.name : 'Carte manquante'}>
        <div className={'card-zoom-card' + (back ? ' flipped' : '')}>
          {owned ? (
            <TradingCard card={card} title={title} total={total} owned={owned} reveal onClick={flip} className={'big' + (back ? ' show-back' : '')} />
          ) : (
            <TradingCard card={card} title={title} total={total} className="big" />
          )}
          {back && owned && (
            <div className="card-zoom-text" onClick={flip}>
              <span className={'tcard-rarity r-' + rarity}>{RARITY_NAMES[rarity]}</span>
              <h2>{card.name}</h2>
              <p className="muted">
                {KIND_NAMES[card.kind]} · {title} · n°{card.n}/{total}
              </p>
              {text ? <p className="card-zoom-desc">{text}</p> : <p className="dim">Pas de description.</p>}
              <p className="dim">
                {owned.n} normale{owned.n > 1 ? 's' : ''} · {owned.h} holo · obtenue le {new Date(owned.firstAt).toLocaleDateString('fr-FR')}
              </p>
            </div>
          )}
        </div>
        <div className="row wrap card-zoom-actions">
          {owned ? (
            !pad && (
              <button className="btn" onClick={flip}>
                {back ? 'Voir la face' : 'Retourner'}
              </button>
            )
          ) : (
            <>
              <span className="muted">
                {KIND_NAMES[card.kind]} {RARITY_NAMES[rarity].toLowerCase()} · fabrication : {cost} de Poussière (tu en as {dust})
              </span>
              {onCraft && !pad && (
                <button className="btn btn-primary" disabled={dust < cost} onClick={onCraft}>
                  Fabriquer
                </button>
              )}
            </>
          )}
          {!pad && (
            <button className="btn" onClick={onClose} autoFocus>
              Fermer
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

/** Série dans l'album : visuel, nom du jeu et complétion. */
/** `eager` : visuel chargé tout de suite (mode manette, où l'album défile d'un coup de rangée en rangée : chargé à la
 * demande, chaque rangée arrivait avec ses images à décoder et faisait accrocher le défilement). */
/** `cover` : visuel à montrer à la place de celui de la Série (la page Cartes du bureau y met la jaquette entière du jeu). */
export function SeriesTile({ series: s, focus, onOpen, eager, cover = s.cover }: { series: SeriesSummary; focus?: boolean; onOpen?: () => void; eager?: boolean; cover?: string }) {
  return (
    <button className={'cards-series' + (s.complete ? ' complete' : '') + (s.archived ? ' archived' : '') + (focus ? ' focus' : '')} onClick={onOpen}>
      <span className="cards-series-art">{cover && <img loading={eager ? 'eager' : 'lazy'} decoding="async" sizes={COVER_SIZES} srcSet={coverSrcSet(cover)} src={cover} alt="" />}</span>
      <span className="cards-series-info">
        <b>{s.title}</b>
        <span className="cards-series-meta">
          {s.owned}/{s.total}
          {s.complete ? ' · complète' : ''}
          {s.archived ? ' · archivée' : ''}
        </span>
        <span className="bar" aria-hidden="true">
          <i style={{ width: `${Math.round((s.owned / Math.max(1, s.total)) * 100)}%` }} />
        </span>
      </span>
    </button>
  )
}
