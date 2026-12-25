// Fiche de VALORANT : dernières parties, puis bilan par carte et par agent (relevés dans les journaux du jeu).
import { useState } from 'react'
import type { ValorantMatch } from '@shared/types'
import { agentName, mapName, matchScore, modeName, tally, type MatchTally } from '@shared/valorant'
import { ago, playtime } from '../lib/format'

const SHOWN = 6
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`

export function ValorantMatches({ matches }: { matches: ValorantMatch[] }) {
  const [all, setAll] = useState(false)
  if (!matches.length) return null
  const recent = [...matches].reverse()
  const known = matches.filter((m) => m.won !== undefined)
  const won = known.filter((m) => m.won).length
  return (
    <section className="card valo" aria-labelledby="valo-title">
      <div className="row between wrap">
        <h3 id="valo-title" className="card-title">
          Tes parties
        </h3>
        <span className="muted valo-sum">
          {known.length ? `${plural(won, 'victoire')} sur ${plural(known.length, 'partie')}` : plural(matches.length, 'partie')}, depuis le{' '}
          {new Date(matches[0].start).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
        </span>
      </div>
      <ul className="valo-list">
        {(all ? recent : recent.slice(0, SHOWN)).map((m) => (
          <li key={m.id}>
            <b className={m.won === undefined ? 'dim' : m.won ? 'win' : 'loss'}>{m.won === undefined ? 'Terminée' : m.won ? 'Victoire' : 'Défaite'}</b>
            <span className="valo-score">{matchScore(m) ?? '—'}</span>
            <span>{mapName(m.map)}</span>
            <span className="muted">{m.agent ? agentName(m.agent) : '—'}</span>
            <span className="muted valo-when">
              {m.mode === 'Bomb' || m.mode === 'Skirmish' ? '' : `${modeName(m.mode)} · `}
              {playtime(Math.round((m.end - m.start) / 1000))} · {ago(m.end).toLowerCase()}
            </span>
          </li>
        ))}
      </ul>
      {recent.length > SHOWN && (
        <button className="link valo-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Réduire la liste' : `Voir les ${recent.length} parties`}
        </button>
      )}
      {known.length > 0 && (
        <div className="valo-tables">
          <Tally title="Par carte" rows={tally(matches, 'map')} name={mapName} />
          <Tally title="Par agent" rows={tally(matches, 'agent')} name={agentName} />
        </div>
      )}
    </section>
  )
}

function Tally({ title, rows, name }: { title: string; rows: MatchTally[]; name: (code: string) => string }) {
  if (!rows.length) return null
  return (
    <div>
      <h4>{title}</h4>
      <ul>
        {rows.slice(0, 6).map((r) => (
          <li key={r.code}>
            <span>{name(r.code)}</span>
            <span className="muted">
              {plural(r.won, 'victoire')} sur {r.played}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
