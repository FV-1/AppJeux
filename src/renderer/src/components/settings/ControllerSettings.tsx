// Paramètres : Controller (extrait de pages/Settings.tsx).
import { useEffect, useState } from 'react'
import { type CompatStatus, type PadTheme, type Settings as S } from '@shared/types'
import { PAD_THEMES, themePatch } from '../../lib/ps5Home'
import { useApp } from '../../lib/app'
import { Select } from '../Select'
import { haptic, rumble, RUMBLE_LEVELS } from '../../lib/gamepad'
import { sfx, SOUND_THEMES } from '../../lib/sfx'
import { testTriggers } from '../../lib/dualsense'
import { PAD_SCALES } from '@shared/zoom'
import { ds4Name } from '../ControllerCompat'

export function Controller() {
  const { state, run, toast } = useApp()
  const s = state.settings
  const [testing, setTesting] = useState(false)
  return (
    <>
      <h2 className="card-title" style={{ marginBottom: 6 }}>
        Manette
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        Mode manette : bouton en haut à droite, ou ☰ sur la manette.
      </p>
      <h3 className="sub-sec">Vibrations et sons</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Vibrations
          <small>Manettes Xbox, et PlayStation en USB.</small>
        </span>
        <span className="row" style={{ gap: 10 }}>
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
          <Select
            ariaLabel="Vibrations"
            width={170}
            value={s.padRumble ? String(RUMBLE_LEVELS.find(([x]) => x === s.padRumbleStrength)?.[0] ?? 1) : 'off'}
            onChange={(v) => {
              if (v === 'off') return void run(window.api.updateSettings({ padRumble: false }))
              void run(window.api.updateSettings({ padRumble: true, padRumbleStrength: Number(v) }))
              void haptic('select', Number(v))
            }}
            options={[{ value: 'off', label: 'Désactivées' }, ...RUMBLE_LEVELS.map(([x, label]) => ({ value: String(x), label }))]}
          />
        </span>
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Sons de navigation</span>
        <Select
          ariaLabel="Sons de navigation"
          width={170}
          value={s.padSounds ? s.padSoundTheme : 'off'}
          onChange={(v) => {
            if (v === 'off') return void run(window.api.updateSettings({ padSounds: false }))
            void run(window.api.updateSettings({ padSoundTheme: v as S['padSoundTheme'], padSounds: true }))
            sfx('select', true, v as S['padSoundTheme'])
          }}
          options={[{ value: 'off', label: 'Désactivés' }, ...SOUND_THEMES.map(([value, label]) => ({ value: value as string, label }))]}
        />
      </div>
      <h3 className="sub-sec">Icônes et lumière</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Icônes des boutons
          <small>Automatique : selon la manette branchée.</small>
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
          <small>DualSense en USB.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.padLightbar} onChange={(e) => run(window.api.updateSettings({ padLightbar: e.target.checked }))} />
      </label>
      <h3 className="sub-sec">Sticks et gâchettes</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Zone morte des sticks
          <small>À augmenter si la sélection bouge toute seule.</small>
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
          <small>DualSense en USB : elle résiste quelques secondes.</small>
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
        <span>Thème</span>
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
          Taille de l'interface
          <small>Automatique : comme sur une télévision.</small>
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
        <span>Économiseur d'écran</span>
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
          <small>AppJeux s'ouvre en plein écran avec Windows, comme une console.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.padStartup} onChange={(e) => run(window.api.updateSettings({ padStartup: e.target.checked }))} />
      </label>
      <Ds4Windows chosen={s.ds4windowsPath} />
    </>
  )
}

/** DS4Windows utilisé pour traduire la DualSense en manette Xbox : celui trouvé, ou celui choisi à la main. */
function Ds4Windows({ chosen }: { chosen?: string }) {
  const { run } = useApp()
  const [status, setStatus] = useState<CompatStatus | null>(null)
  useEffect(() => {
    let alive = true
    void window.api.controllerStatus().then((st) => alive && setStatus(st), () => undefined)
    return () => {
      alive = false
    }
  }, [chosen])
  const ds4 = status?.tools.ds4windows
  // Pilote de la manette virtuelle : ViGEmBus pour le classique, USB/IP (VIIPER) pour Nexus.
  const backend = !status || !ds4?.path ? null : ds4.nexus ? (status.tools.usbip ? 'USB/IP prêt' : 'USB/IP absent : termine la configuration VIIPER de Nexus') : status.tools.vigem ? 'ViGEmBus actif' : 'ViGEmBus inactif'
  const choose = async (reset: boolean) => {
    const st = await run(window.api.controllerChooseDs4windows(reset))
    if (st) setStatus(st)
  }
  return (
    <>
      <h3 className="sub-sec">Traduction en manette Xbox</h3>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          {!status ? 'Recherche de DS4Windows…' : ds4?.path ? ds4Name(ds4) : 'DS4Windows introuvable'}
          <small className="mono" style={{ overflowWrap: 'anywhere' }}>
            {ds4?.path ?? (chosen ? `Choisi : ${chosen} (fichier absent ou qui n'est pas DS4Windows)` : 'Cherché dans Program Files, AppData et les programmes ouverts')}
          </small>
          {backend && <small>{backend}</small>}
        </span>
        <span className="row" style={{ gap: 8, flex: 'none' }}>
          {chosen && (
            <button className="btn btn-sm" onClick={() => void choose(true)}>
              Recherche automatique
            </button>
          )}
          <button className="btn btn-sm" onClick={() => void choose(false)}>
            Choisir…
          </button>
        </span>
      </div>
    </>
  )
}
