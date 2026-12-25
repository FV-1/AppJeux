// Accueil : un jeu « En cours » laissé de côté depuis un mois. Une seule question à la fois, sans fenêtre.
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { statusToAsk } from '../lib/finish'
import { ago, displayName, playtime } from '../lib/format'

export function StatusQuestion({ games }: { games: Game[] }) {
  const { state, run, go } = useApp()
  const g = statusToAsk(games, state.running?.gameId)
  if (!g) return null
  return (
    <section className="status-ask" aria-label={`Où en es-tu dans ${displayName(g)} ?`}>
      <div className="status-ask-text">
        <button className="link" onClick={() => go({ page: 'game', id: g.id })}>
          {displayName(g)}
        </button>
        <span className="muted">
          Terminé ou en pause ? Dernière partie {ago(g.lastPlayedAt).toLowerCase()}, {playtime(g.playtimeSec)} de jeu.
        </span>
      </div>
      <div className="row wrap">
        <button className="btn btn-sm" onClick={() => run(window.api.updateGame(g.id, { status: 'finished' }), 'Marqué comme terminé')}>
          Terminé
        </button>
        <button className="btn btn-sm" onClick={() => run(window.api.updateGame(g.id, { status: 'paused' }), 'Mis en pause : il repassera « En cours » dès que tu y rejoues')}>
          En pause
        </button>
        <button className="btn btn-sm" onClick={() => run(window.api.updateGame(g.id, { statusAskedAt: Date.now() }), 'Il reste « En cours »')}>
          J’y joue encore
        </button>
      </div>
    </section>
  )
}
