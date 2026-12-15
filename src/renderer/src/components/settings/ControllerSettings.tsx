// Paramètres : Controller (extrait de pages/Settings.tsx).
import { useState } from 'react'
import { type PadTheme, type Settings as S } from '@shared/types'
import { PAD_THEMES, themePatch } from '../../lib/ps5Home'
import { useApp } from '../../lib/app'
import { Select } from '../Select'
import { haptic, rumble, RUMBLE_LEVELS } from '../../lib/gamepad'
import { sfx, SOUND_THEMES } from '../../lib/sfx'
import { testTriggers } from '../../lib/dualsense'
import { PAD_SCALES } from '@shared/zoom'

export function Controller() {
  const { state, run, toast } = useApp()
  const s = state.settings
  const [testing, setTesting] = useState(false)
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Manette
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        Le mode manette s'ouvre avec le bouton manette de la barre de titre, ou ☰ sur la manette.
      </p>
      <h3 className="sub-sec">Vibrations et sons</h3>
      <label className="check-row">
        <span>
          Vibrations de la manette
          <small>Navigation, validation et lancement d'un jeu. Manettes Xbox, et PlayStation en USB.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.padRumble} onChange={(e) => run(window.api.updateSettings({ padRumble: e.target.checked }))} />
      </label>
      <div className="check-row" style={{ cursor: 'default', opacity: s.padRumble ? 1 : 0.5 }}>
        <span>Intensité des vibrations</span>
        <span className="row" style={{ gap: 10 }}>
          <Select
            ariaLabel="Intensité des vibrations"
            width={170}
            value={String(RUMBLE_LEVELS.find(([x]) => x === s.padRumbleStrength)?.[0] ?? 1)}
            onChange={(v) => {
              void run(window.api.updateSettings({ padRumbleStrength: Number(v) }))
              void haptic('select', Number(v))
            }}
            options={RUMBLE_LEVELS.map(([x, label]) => ({ value: String(x), label }))}
          />
          <button
            className="btn btn-sm"
            disabled={testing || !s.padRumble}
            onClick={async () => {
              setTesting(true)
              const ok = await rumble(700, Math.min(1, 0.5 * s.padRumbleStrength))
              setTesting(false)
              toast(ok ? 'Vibration envoyée' : 'Aucune manette compatible détectée (manette Xbox, ou PlayStation branchée en USB)', !ok)
            }}
          >
            Tester
          </button>
        </span>
      </div>
      <label className="check-row">
        Sons de navigation
        <input type="checkbox" className="toggle" checked={s.padSounds} onChange={(e) => run(window.api.updateSettings({ padSounds: e.target.checked }))} />
      </label>
      <div className="check-row" style={{ cursor: 'default', opacity: s.padSounds ? 1 : 0.5 }}>
        <span>
          Son de navigation
          <small>Timbre joué en se déplaçant et en validant dans le mode manette.</small>
        </span>
        <span className="row" style={{ gap: 10 }}>
          <Select
            ariaLabel="Son de navigation"
            width={170}
            value={s.padSoundTheme}
            onChange={(v) => {
              void run(window.api.updateSettings({ padSoundTheme: v, padSounds: true }))
              sfx('select', true, v)
            }}
            options={SOUND_THEMES.map(([value, label]) => ({ value, label }))}
          />
          <button className="btn btn-sm" onClick={() => sfx('move', true, s.padSoundTheme)}>
            Écouter
          </button>
        </span>
      </div>
      <h3 className="sub-sec">Icônes et lumière</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Icônes des boutons
          <small>Automatique : ✕ ○ □ △ avec une manette PlayStation, A B X Y sinon.</small>
        </span>
        <Select
          ariaLabel="Icônes des boutons"
          width={170}
          value={s.padGlyphs}
          onChange={(v) => run(window.api.updateSettings({ padGlyphs: v as S['padGlyphs'] }))}
          options={[
            { value: 'auto', label: 'Automatique' },
            { value: 'xbox', label: 'Xbox' },
            { value: 'ps', label: 'PlayStation' }
          ]}
        />
      </div>
      <label className="check-row">
        <span>
          Barre lumineuse aux couleurs du jeu
          <small>DualSense en USB : la lumière prend la couleur de la jaquette sélectionnée.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.padLightbar} onChange={(e) => run(window.api.updateSettings({ padLightbar: e.target.checked }))} />
      </label>
      <h3 className="sub-sec">Sticks et gâchettes</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Zone morte des sticks
          <small>À augmenter si la sélection bouge toute seule (stick qui dérive).</small>
        </span>
        <Select
          ariaLabel="Zone morte des sticks"
          width={170}
          value={String(s.padDeadzone)}
          onChange={(v) => run(window.api.updateSettings({ padDeadzone: Number(v) }))}
          options={[0.15, 0.25, 0.35, 0.5, 0.65, 0.8].map((x) => ({ value: String(x), label: `${Math.round(x * 100)} %` }))}
        />
      </div>
      <label className="check-row">
        <span>
          Gâchette R2 adaptative au lancement
          <small>DualSense en USB : la gâchette résiste pendant quelques secondes quand un jeu démarre.</small>
        </span>
        <span className="row" style={{ gap: 10 }}>
          <button className="btn btn-sm" onClick={(e) => (e.preventDefault(), void testTriggers(toast))}>
            Tester
          </button>
          <input type="checkbox" className="toggle" checked={s.padTriggers} onChange={(e) => run(window.api.updateSettings({ padTriggers: e.target.checked }))} />
        </span>
      </label>
      <h3 className="sub-sec">Mode manette</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Thème du mode manette
          <small>PS5 : rangée de tuiles carrées, image du jeu en plein écran, centre de contrôle en bas de l'écran et sons de console.</small>
        </span>
        <Select
          ariaLabel="Thème du mode manette"
          width={170}
          value={s.padTheme ?? 'classique'}
          onChange={(v) => {
            void run(window.api.updateSettings(themePatch(v as PadTheme, s)))
            if (v === 'ps5') sfx('select', s.padSounds, 'ps5')
          }}
          options={PAD_THEMES.map(([value, label]) => ({ value, label }))}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Taille de l'interface du mode manette
          <small>Automatique : l'écran est ramené à 1080 de haut, comme sur une télévision. 100 % : la résolution réelle de l'écran.</small>
        </span>
        <Select
          ariaLabel="Taille de l'interface du mode manette"
          width={230}
          value={String(s.padUiScale ?? 0)}
          onChange={(v) => run(window.api.updateSettings({ padUiScale: Number(v) }))}
          options={PAD_SCALES.map(([x, label]) => ({ value: String(x), label }))}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Économiseur d'écran du mode manette</span>
        <Select
          ariaLabel="Économiseur d'écran"
          width={170}
          value={String(s.padScreensaver)}
          onChange={(v) => run(window.api.updateSettings({ padScreensaver: Number(v) }))}
          options={[0, 2, 5, 10, 20].map((x) => ({ value: String(x), label: x ? `Après ${x} min` : 'Désactivé' }))}
        />
      </div>
      <label className="check-row">
        <span>
          Démarrer Windows en mode manette
          <small>AppJeux s'ouvre à l'ouverture de session, directement en plein écran manette, comme une console.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.padStartup} onChange={(e) => run(window.api.updateSettings({ padStartup: e.target.checked }))} />
      </label>
    </>
  )
}
