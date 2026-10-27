import { useMemo, type Ref } from 'react'
import type { Game } from '@shared/types'
import { displayName, playtime } from '../lib/format'
import { Icon } from './Icon'

export function gameSessionStats(game: Game, now = Date.now()) {
  const sessions = game.sessions.filter(s => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start).sort((a, b) => b.start - a.start)
  const recorded = sessions.reduce((n, s) => n + (s.end - s.start) / 1000, 0)
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d.getTime() })
  const activity = days.map(start => {
    const next = new Date(start); next.setDate(next.getDate() + 1)
    return sessions.reduce((n, s) => n + Math.max(0, Math.min(s.end, next.getTime()) - Math.max(s.start, start)) / 1000, 0)
  })
  return { sessions, recorded, average: sessions.length ? recorded / sessions.length : 0, longest: sessions.reduce((n, s) => Math.max(n, (s.end - s.start) / 1000), 0), days, activity }
}

export function PadGameStats({ game, bodyRef, onClose }: { game: Game; bodyRef: Ref<HTMLDivElement>; onClose: () => void }) {
  const stats = useMemo(() => gameSessionStats(game), [game])
  const max = Math.max(1, ...stats.activity)
  const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
  return <section className="bp-game-stats" role="dialog" aria-label={`Statistiques de ${displayName(game)}`}>
    <header className="bp-options-heading"><button className="bp-back" aria-label="Retour aux statistiques" onClick={onClose}><Icon name="back" size={24} /></button><div><span className="label-up">Statistiques du jeu</span><h1>{displayName(game)}</h1></div></header>
    <div className="bp-game-stats-body" ref={bodyRef}>
      <div className="bp-stat-cards">
        <div><span className="label-up">Temps total</span><b>{playtime(game.playtimeSec)}</b></div>
        <div><span className="label-up">Sessions enregistrées</span><b>{stats.sessions.length}</b></div>
        <div><span className="label-up">Session moyenne</span><b>{stats.sessions.length ? playtime(Math.round(stats.average)) : '—'}</b></div>
        <div><span className="label-up">Plus longue session</span><b>{stats.sessions.length ? playtime(Math.round(stats.longest)) : '—'}</b></div>
      </div>
      {stats.sessions.length ? <>
        <h2>Activité des 14 derniers jours</h2>
        <div className="bp-stat-chart">{stats.activity.map((sec, i) => <div key={stats.days[i]}><span className="bar" style={{ ['--p' as string]: sec / max }} title={`${date.format(stats.days[i])} : ${playtime(Math.round(sec))}`} /><small>{weekday.format(stats.days[i]).replace('.', '')}</small></div>)}</div>
        <div className="bp-game-stats-dates"><span>Première session enregistrée <b>{date.format(stats.sessions.at(-1)!.start)}</b></span><span>Dernière session <b>{date.format(stats.sessions[0].start)}</b></span></div>
        <h2>Dernières sessions</h2>
        <div className="bp-session-list">{stats.sessions.slice(0, 8).map((s, index) => <div key={`${s.start}:${index}`}><span>{date.format(s.start)} · {new Date(s.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span><b>{playtime(Math.round((s.end - s.start) / 1000))}</b></div>)}</div>
      </> : <p className="bp-help">Aucune session enregistrée par AppJeux pour ce jeu. Le temps total peut inclure le compteur Steam.</p>}
    </div>
  </section>
}
