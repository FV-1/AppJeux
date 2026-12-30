// Succès d'un jeu, dans un panneau de la fiche : interrupteur de suivi, avancement, puis la liste (débloqués
// d'abord, du plus récent au plus ancien).
import { achievementsOn, type AchievementSource, type AchievementsResult, type Game } from '@shared/types'
import { useApp } from '../lib/app'

const SOURCES: Record<AchievementSource, string> = {
  steam: 'Lus sur ton profil Steam (les détails de tes jeux doivent être publics).',
  emulator: 'Lus dans la sauvegarde locale du jeu (émulateur Steam). La liste vient de Steam.'
}

const when = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

export function GameAchievements({ game: g, result, onRefresh }: { game: Game; result: AchievementsResult; onRefresh(): void }) {
  const { run } = useApp()
  const tracked = achievementsOn(g, result.source)
  const d = result.data
  const list = d ? [...d.list].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0)) : []
  const pct = d?.total ? Math.round((d.unlocked / d.total) * 100) : 0
  return (
    <div className="ach">
      <label className="ach-track">
        <input type="checkbox" className="toggle" checked={tracked} onChange={() => run(window.api.updateGame(g.id, { achievementsTracked: !tracked }), tracked ? 'Suivi des succès arrêté' : 'Suivi des succès activé')} />
        <span>
          <b>Suivre les succès</b>
          {result.source && <small>{SOURCES[result.source]}</small>}
        </span>
      </label>
      {tracked && (
        <>
          {result.error && <p className="ach-error">{result.error}</p>}
          {d ? (
            <>
              <div className="ach-sum">
                <span className="ach-big">
                  {d.unlocked}
                  {d.total > 0 && <small> / {d.total}</small>}
                </span>
                <span className="muted">{d.total ? `${pct} % des succès débloqués` : `succès débloqué${d.unlocked > 1 ? 's' : ''}`}</span>
                <button className="btn btn-sm" onClick={onRefresh}>
                  Actualiser
                </button>
              </div>
              {d.total > 0 && (
                <div className="bar" aria-hidden="true">
                  <i style={{ width: `${pct}%` }} />
                </div>
              )}
              {list.length ? (
                <ul className="ach-list">
                  {list.map((a) => {
                    const icon = a.unlocked ? (a.icon ?? a.iconLocked) : (a.iconLocked ?? a.icon)
                    return (
                      <li key={a.id} className={a.unlocked ? 'on' : ''}>
                        {icon ? <img src={icon} alt="" loading="lazy" /> : <span className="ach-icon" aria-hidden="true" />}
                        <div>
                          <b>{a.name}</b>
                          {a.description && <span>{a.description}</span>}
                        </div>
                        {a.unlocked && <time>{a.unlockedAt ? when(a.unlockedAt) : 'Débloqué'}</time>}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="muted">Ce jeu n’a pas de succès sur Steam.</p>
              )}
            </>
          ) : (
            !result.error && <p className="muted">Lecture des succès…</p>
          )}
        </>
      )}
    </div>
  )
}
