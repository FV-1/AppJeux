// Statut d'un jeu (à jouer, en cours, en pause, terminé, 100 %, abandonné) et note personnelle sur 5.
import { STATUS_NAMES, statusOf, type Game, type GameStatus } from '@shared/types'
import { useActions } from '../lib/app'

export const STATUS_ORDER: GameStatus[] = ['todo', 'playing', 'paused', 'finished', 'completed', 'dropped']

const DONE_MESSAGE: Partial<Record<GameStatus, string>> = {
  paused: 'Mis en pause : il repassera « En cours » dès que tu y rejoues',
  finished: 'Marqué comme terminé',
  completed: 'Terminé à 100 %',
  dropped: 'Marqué comme abandonné : il sort de « À finir »'
}

/** Pastilles de statut : un clic choisit, un clic sur le statut choisi revient au statut automatique. */
export function StatusPicker({ game: g, compact = false }: { game: Game; compact?: boolean }) {
  const { run } = useActions()
  const current = statusOf(g)
  return (
    <div className={'status-picker' + (compact ? ' compact' : '')} role="radiogroup" aria-label="Statut">
      {STATUS_ORDER.map((s) => (
        <button
          key={s}
          role="radio"
          aria-checked={current === s}
          className={'status-chip st-' + s + (current === s ? ' on' : '') + (current === s && !g.status ? ' auto' : '')}
          title={current === s && !g.status ? 'Statut déduit du temps de jeu' : undefined}
          onClick={() => run(window.api.updateGame(g.id, { status: g.status === s ? null : s }), g.status === s ? undefined : DONE_MESSAGE[s])}
        >
          {STATUS_NAMES[s]}
        </button>
      ))}
    </div>
  )
}

/** Note de 1 à 5 étoiles ; recliquer sur la note actuelle l'efface. */
export function RatingStars({ game: g, size = 20 }: { game: Game; size?: number }) {
  const { run } = useActions()
  return (
    <div className="stars" role="radiogroup" aria-label="Ma note">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          role="radio"
          aria-checked={g.rating === n}
          aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
          className={'star' + ((g.rating ?? 0) >= n ? ' on' : '')}
          onClick={() => run(window.api.updateGame(g.id, { rating: g.rating === n ? 0 : n }))}
        >
          <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
          </svg>
        </button>
      ))}
    </div>
  )
}

/** Note en lecture seule (listes). */
export function RatingText({ rating }: { rating?: number }) {
  if (!rating) return <span className="dim">—</span>
  return (
    <span className="rating-text" aria-label={`${rating} sur 5`}>
      {'★'.repeat(rating)}
      <span className="dim">{'★'.repeat(5 - rating)}</span>
    </span>
  )
}
