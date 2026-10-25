// Gestion de l'espace disque : où sont les gros jeux, et lesquels ne servent plus.
import { useMemo, useState } from 'react'
import { PLATFORM_NAMES, type Game } from '@shared/types'
import { useApp } from '../lib/app'
import { ago, displayName, playtime, size } from '../lib/format'
import { Cover } from '../components/common'
import { useHardware } from '../components/FicheParts'
import { Icon } from '../components/Icon'
import { visual } from '../lib/visual'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { confirmAction } from '../components/Dialog'

const SIX_MONTHS = 182 * 86_400_000
type Filter = 'all' | 'idle' | 'never'

const driveOf = (g: Game) => g.folder.slice(0, 2).toUpperCase()
const idle = (g: Game) => !g.lastPlayedAt || Date.now() - g.lastPlayedAt > SIX_MONTHS

export function Storage() {
  const { state, go, run, toast } = useApp()
  const hw = useHardware(true)
  const [filter, setFilter] = useState<Filter>('idle')
  const games = state.games.filter((g) => !g.missing)
  const total = games.reduce((n, g) => n + (g.sizeBytes ?? 0), 0)
  const idleGames = games.filter(idle)
  const idleBytes = idleGames.reduce((n, g) => n + (g.sizeBytes ?? 0), 0)
  const list = useMemo(
    () =>
      games
        .filter((g) => (filter === 'all' ? true : filter === 'never' ? !g.playtimeSec : idle(g)))
        .sort((a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0)),
    [games, filter]
  )
  const max = Math.max(1, ...games.map((g) => g.sizeBytes ?? 0))

  const uninstall = async (g: Game) => {
    if (!(await confirmAction({ ...uninstallPrompt(g), confirm: 'Désinstaller', tone: 'danger' }))) return
    const r = await run(uninstallGame(g))
    if (r) toast(r.text, r.error)
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Espace disque</h1>
          <div className="sub">
            {games.length} jeux installés · {size(total)}
          </div>
        </div>
      </div>

      {hw && (
        <div className="disk-cards">
          {hw.disks.map((d) => {
            const mine = games.filter((g) => driveOf(g) === d.mount.toUpperCase()).reduce((n, g) => n + (g.sizeBytes ?? 0), 0) / 1e9
            const used = d.totalGb - d.freeGb
            return (
              <div key={d.mount} className="card disk-card">
                <div className="row between">
                  <b>
                    Disque {d.mount}
                    {d.ssd === true ? ' · SSD' : d.ssd === false ? ' · HDD' : ''}
                  </b>
                  <span className={d.freeGb < d.totalGb * 0.1 ? 'bad-text' : 'muted'}>{d.freeGb} Go libres</span>
                </div>
                <div className="disk-bar" title={`Jeux : ${Math.round(mine)} Go · Autres fichiers : ${Math.round(used - mine)} Go`}>
                  <i className="games" style={{ width: `${(Math.min(mine, used) / d.totalGb) * 100}%` }} />
                  <i className="other" style={{ width: `${(Math.max(0, used - mine) / d.totalGb) * 100}%` }} />
                </div>
                <div className="row" style={{ gap: 16, fontSize: 12.5 }}>
                  <span className="legend-dot games">Jeux {Math.round(mine)} Go</span>
                  <span className="legend-dot other">Autres {Math.round(Math.max(0, used - mine))} Go</span>
                  <span className="dim">sur {d.totalGb} Go</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {idleGames.length > 0 && (
        <div className="card storage-tip">
          <Icon name="folder" />
          <span>
            <b>
              {size(idleBytes)} dans {idleGames.length} jeu{idleGames.length > 1 ? 'x' : ''}
            </b>{' '}
            jamais lancé{idleGames.length > 1 ? 's' : ''} ou pas lancé{idleGames.length > 1 ? 's' : ''} depuis 6 mois. Tu peux les désinstaller et les retrouver plus tard.
          </span>
        </div>
      )}

      <div className="row wrap" role="group" aria-label="Filtres" style={{ gap: 8 }}>
        {(
          [
            ['idle', 'Pas lancés depuis 6 mois'],
            ['never', 'Jamais lancés'],
            ['all', 'Tous']
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <button key={k} className={'chip' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {list.length ? (
        <div className="storage-list">
          {list.map((g) => (
            <div key={g.id} className="storage-row">
              <button className="storage-game" onClick={() => go({ page: 'game', id: g.id })}>
                <Cover src={visual(g, 'cover')} title={displayName(g)} />
                <span>
                  <b>{displayName(g)}</b>
                  <small className="muted">
                    {g.lastPlayedAt ? `Dernière session ${ago(g.lastPlayedAt).toLowerCase()}` : 'Jamais lancé'} · {g.playtimeSec ? playtime(g.playtimeSec) : 'aucun temps de jeu'} ·{' '}
                    {g.platform ? PLATFORM_NAMES[g.platform] : 'Hors plateforme'} · {driveOf(g)}
                  </small>
                </span>
              </button>
              <div className="storage-size">
                <b>{size(g.sizeBytes)}</b>
                <span className="bar">
                  <i style={{ width: `${((g.sizeBytes ?? 0) / max) * 100}%` }} />
                </span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-sm" onClick={() => run(window.api.openFolder(g.folder))}>
                  <Icon name="folder" size={15} /> Dossier
                </button>
                <button className="btn btn-sm btn-danger" onClick={() => void uninstall(g)}>
                  <Icon name="trash" size={15} /> Désinstaller
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">
          <strong>Aucun jeu dans cette catégorie</strong>
        </div>
      )}
    </div>
  )
}
