import { useEffect, useRef, useState } from 'react'
import { useApp } from '../lib/app'
import { Icon } from './Icon'
import { hasSgdb } from '@shared/relay'

const COLORS: [string, string][] = [
  ['Rouge', '#e5383b'],
  ['Orange', '#f77f00'],
  ['Jaune', '#fcbf49'],
  ['Vert', '#38b000'],
  ['Cyan', '#00b4d8'],
  ['Bleu', '#3a86ff'],
  ['Violet', '#8338ec'],
  ['Rose', '#ff4d9d'],
  ['Noir', '#111111'],
  ['Blanc', '#f1f1f1']
]

/** Bouton « Teinte » : choisit pour toutes les jaquettes la version la plus proche d'une couleur. */
export function CoverThemePicker() {
  const { state, run, go } = useApp()
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState(state.settings.coverTheme ?? '#8338ec')
  const box = useRef<HTMLDivElement>(null)
  const theme = state.settings.coverTheme
  const progress = state.themeProgress
  const named = COLORS.find(([, c]) => c.toLowerCase() === theme?.toLowerCase())?.[0]

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const apply = (color: string | null) => run(window.api.setCoverTheme(color))

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className={'btn theme-btn' + (theme ? ' active' : '')} aria-expanded={open} onClick={() => setOpen(!open)} title="Teinte des jaquettes">
        {theme ? <span className="theme-dot" style={{ background: theme }} /> : <Icon name="image" size={17} />}
        {progress ? `${progress.done}/${progress.total}` : theme ? named ?? 'Teinte' : 'Teinte'}
      </button>
      {open && (
        <div className="theme-pop fade-in" role="dialog" aria-label="Teinte des jaquettes">
          <div className="row between">
            <b>Teinte des jaquettes</b>
            {theme && <span className="theme-dot" style={{ background: theme }} />}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
            Pour chaque jeu, AppJeux choisit parmi sa jaquette et celles de SteamGridDB la plus proche de la couleur. Sans
            meilleure alternative, la jaquette actuelle est gardée.
          </p>
          <div className="theme-grid" role="radiogroup" aria-label="Couleurs">
            {COLORS.map(([name, c]) => (
              <button
                key={c}
                role="radio"
                aria-checked={theme === c}
                aria-label={name}
                title={name}
                className={'theme-swatch' + (theme === c ? ' on' : '')}
                style={{ background: c }}
                disabled={!!progress && progress.color === c}
                onClick={() => apply(c)}
              />
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <label className="theme-custom" title="Choisir une couleur précise">
              <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Couleur personnalisée" />
            </label>
            <span className="mono grow" style={{ fontSize: 13 }}>
              {custom.toUpperCase()}
            </span>
            <button className="btn btn-sm" onClick={() => apply(custom)}>
              Appliquer
            </button>
          </div>
          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="muted" style={{ fontSize: 13 }}>
                Recherche des jaquettes… {progress.done} / {progress.total}
              </span>
              <div className="bar">
                <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%`, background: progress.color }} />
              </div>
            </div>
          )}
          {!hasSgdb(state.settings) && (
            <span className="dim" style={{ fontSize: 13 }}>
              Sans clé SteamGridDB, seules les jaquettes actuelles sont disponibles.{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), setOpen(false), go({ page: 'settings', section: 'cles' }))}>
                Ajouter la clé
              </a>
            </span>
          )}
          {theme && (
            <button className="btn btn-sm" style={{ alignSelf: 'stretch' }} onClick={() => apply(null)}>
              <Icon name="refresh" size={15} /> Rétablir les jaquettes d'origine
            </button>
          )}
        </div>
      )}
    </div>
  )
}
