// Paramètres : Platform (extrait de pages/Settings.tsx).
import { PLATFORM_NAMES, type Platform } from '@shared/types'
import { useApp } from '../../lib/app'

export function Platforms() {
  const { state, run } = useApp()
  const s = state.settings
  const count = (p: Platform) => state.games.filter((g) => g.platform === p).length
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Plateformes
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Leurs jeux installés sont ajoutés à chaque scan.
      </p>
      {(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => (
        <label key={p} className="check-row">
          <span>
            {PLATFORM_NAMES[p]}
            {count(p) > 0 && <small>{`${count(p)} jeu${count(p) > 1 ? 'x' : ''}`}</small>}
          </span>
          <input
            type="checkbox"
            className="toggle"
            checked={s.importPlatforms[p]}
            onChange={(e) => run(window.api.updateSettings({ importPlatforms: { ...s.importPlatforms, [p]: e.target.checked } }))}
          />
        </label>
      ))}
    </>
  )
}
