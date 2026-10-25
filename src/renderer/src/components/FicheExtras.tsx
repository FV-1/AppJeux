// Compléments de la Fiche : durée pour finir (IGDB) et notes personnelles.
import { useEffect, useRef, useState } from 'react'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { playtime } from '../lib/format'
import { remaining } from '../lib/finish'

/** `progress` : barre d'avancement sous les durées (inutile quand la bannière l'affiche déjà). */
export function TimeToBeatCard({ game: g, progress = true }: { game: Game; progress?: boolean }) {
  const { state, run, go } = useApp()
  const [busy, setBusy] = useState(false)
  const hasKey = !!(state.settings.igdbClientId && state.settings.igdbClientSecret)
  useEffect(() => {
    if (!hasKey || g.ttbCheckedAt) return
    setBusy(true)
    void window.api.gameTimeToBeat(g.id).finally(() => setBusy(false))
  }, [g.id, hasKey, g.ttbCheckedAt])

  const t = g.timeToBeat
  const total = t?.normally ?? t?.hastily
  const left = remaining(g)
  const rows: [string, number | undefined][] = [
    ['En ligne droite', t?.hastily],
    ['Normalement', t?.normally],
    ['À 100 %', t?.completely]
  ]
  return (
    <div className="item ttb">
      <span className="label-up">Durée pour finir</span>
      {!hasKey ? (
        <span className="muted" style={{ fontSize: 13 }}>
          Ajoute ta clé IGDB dans{' '}
          <button className="link" onClick={() => go({ page: 'settings', section: 'cles' })}>
            Paramètres
          </button>{' '}
          pour voir les durées moyennes.
        </span>
      ) : busy && !t ? (
        <span className="muted">Recherche sur IGDB…</span>
      ) : !t ? (
        <span className="muted" style={{ fontSize: 13 }}>
          IGDB ne connaît pas encore de durée pour ce jeu.
        </span>
      ) : (
        <>
          <div className="ttb-rows">
            {rows
              .filter(([, v]) => v)
              .map(([label, v]) => (
                <span key={label}>
                  <small>{label}</small>
                  <b>{playtime(v!)}</b>
                </span>
              ))}
          </div>
          {progress && total && !g.finished && (
            <>
              <div className="bar" title={`${playtime(g.playtimeSec)} sur ≈ ${playtime(total)}`}>
                <i style={{ width: `${Math.min(100, (g.playtimeSec / total) * 100)}%` }} />
              </div>
              <small className="muted">
                {!g.playtimeSec
                  ? `Compte ≈ ${playtime(total)} pour le finir`
                  : left && left > 1800
                    ? `Tu en es à ${playtime(g.playtimeSec)} · encore ≈ ${playtime(left)}`
                    : 'Tu as atteint la durée moyenne'}
              </small>
            </>
          )}
        </>
      )}
      <button
        className={'btn btn-sm' + (g.finished ? ' btn-primary' : '')}
        style={{ alignSelf: 'flex-start', marginTop: 4 }}
        onClick={() => run(window.api.updateGame(g.id, { finished: !g.finished }), g.finished ? 'Remis dans « À finir »' : 'Marqué comme terminé')}
      >
        {g.finished ? '✓ Terminé' : 'Marquer comme terminé'}
      </button>
    </div>
  )
}

/** Bloc-notes du jeu, enregistré automatiquement. */
export function NotesCard({ game: g }: { game: Game }) {
  const [text, setText] = useState(g.notes ?? '')
  const [saved, setSaved] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    setText(g.notes ?? '')
    setSaved(true)
  }, [g.id])
  const save = (value: string) => {
    clearTimeout(timer.current)
    void window.api.updateGame(g.id, { notes: value }).then(() => setSaved(true))
  }
  return (
    <div className="card notes">
      <div className="row between">
        <span className="label-up">Mes notes</span>
        <small className="dim">{saved ? 'Enregistré' : 'Modification…'}</small>
      </div>
      <textarea
        className="input notes-area"
        placeholder="Progression, codes, mods installés, réglages…"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setSaved(false)
          clearTimeout(timer.current)
          const v = e.target.value
          timer.current = setTimeout(() => save(v), 800)
        }}
        onBlur={(e) => !saved && save(e.target.value)}
      />
    </div>
  )
}
