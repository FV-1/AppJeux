// Mode manette : Paramètres façon PS5 (catégories, puis rubriques à gauche et réglages à droite).
import { useLayoutEffect, useRef, useState } from 'react'
import type { Settings, UpdateStatus } from '@shared/types'
import { PAD_SCALES } from '@shared/zoom'
import { dualSenseLink, testTriggers } from '../lib/dualsense'
import { haptic, padInfo, rumble, RUMBLE_LEVELS } from '../lib/gamepad'
import { nudge } from '../lib/padNav'
import { sfx, SOUND_THEMES } from '../lib/sfx'
import { PAD_THEMES, themePatch } from '../lib/ps5Home'
import { ago } from '../lib/format'
import type { PadSetting, SettingCategory, SettingChoices, SettingsPos } from '../lib/padSettings'
import type { AudioControls } from '../lib/padQuickMenu'
import { deviceText, ds4Name } from './ControllerCompat'
import { Icon } from './Icon'

const GLYPH_NAMES: ['auto' | 'xbox' | 'ps', string][] = [
  ['auto', 'Automatique'],
  ['xbox', 'Xbox'],
  ['ps', 'PlayStation']
]
const SAVER_DELAYS = [0, 2, 5, 10, 20]
const DEADZONES = [0.15, 0.25, 0.35, 0.5, 0.65, 0.8]

/** Liste de choix d'après des paires [valeur, nom] ; la valeur actuelle est la plus proche pour les nombres. */
function pick<T>(pairs: [T, string][], current: T, choose: (value: T) => void, preview?: (value: T) => void): SettingChoices {
  const values = pairs.map(([v]) => v)
  const near = typeof current === 'number' ? nudge(values as number[], current, 0) : current
  return {
    labels: pairs.map(([, label]) => label),
    index: values.indexOf(near as T),
    choose: (i) => choose(values[i]),
    preview: preview && ((i) => preview(values[i]))
  }
}

/** Les Paramètres du mode manette, rangés comme sur la console. */
export function padSettings({ s, update, running, audio, setting, toast, openTest, onExit }: {
  s: Settings
  /** Sortie audio et volume de Windows, comme dans le centre de contrôle. */
  audio: AudioControls
  update: UpdateStatus
  running: boolean
  setting: (patch: Partial<Settings>) => void
  toast: (text: string, error?: boolean) => void
  openTest: () => void
  onExit: () => void
}): SettingCategory[] {
  const toggle = (key: string, label: string, checked: boolean, patch: Partial<Settings>, hint?: string): PadSetting => ({ key, label, hint, checked, run: () => setting(patch) })

  const testVibration = () => {
    const info = padInfo()
    toast('Test de la vibration…')
    void rumble(800, Math.min(1, 0.5 * s.padRumbleStrength)).then(async (ok) => {
      if (ok) return toast(`Vibration envoyée${info ? ` : ${info.id}` : ''}`)
      if (!info) return toast('Aucune manette détectée par Windows', true)
      if (/054c/i.test(info.id)) {
        const link = await dualSenseLink()
        return toast(
          link === 'bluetooth'
            ? 'Ta manette PlayStation est en Bluetooth : branche-la en USB pour la vibration. En Bluetooth, l’activer bloquerait ses boutons dans Windows.'
            : 'Ta manette PlayStation n’a pas répondu. Débranche-la et rebranche-la en USB, puis réessaie.',
          true
        )
      }
      toast(
        /xinput|xbox|045e/i.test(info.id)
          ? `Ta manette Xbox n'a pas répondu (${info.id}). Débranche-la et rebranche-la, puis réessaie.`
          : `Ta manette (${info.id}) n'accepte pas les vibrations ici : seules les manettes Xbox et PlayStation (en USB) sont prises en charge.`,
        true
      )
    })
  }

  const diagnostic = () => {
    toast('Diagnostic de la manette…')
    void window.api.controllerStatus(true).then((st) => {
      const ds4 = st.tools.ds4windows
      toast(`${deviceText(st)} · ${ds4.path ? `${ds4Name(ds4)} ${ds4.running ? 'ouvert' : 'fermé'}` : 'DS4Windows introuvable'} · ${ds4.nexus ? `USB/IP ${st.tools.usbip ? 'présent' : 'absent'}` : `ViGEmBus ${st.tools.vigem ? 'actif' : 'inactif'}`}`)
      const hh = st.tools.hidhide
      if (st.tools.remappers.length) toast(`Autre remappeur ouvert : ${st.tools.remappers.join(', ')}`, true)
      if (hh.installed && (hh.cloaking === false || hh.dualSenseHidden === false))
        toast(hh.cloaking === false ? 'HidHide : masquage désactivé (risque de double entrée en mode Xbox)' : 'HidHide : ta DualSense actuelle n’est pas masquée', true)
    }, () => toast('Diagnostic impossible', true))
  }

  const checkUpdates = () => {
    toast('Recherche d’une mise à jour…')
    void window.api.checkUpdates().then(
      (u) => (u.error ? toast(u.error, true) : toast(u.available ? `AppJeux ${u.available.version} est disponible` : 'AppJeux est à jour')),
      () => toast('Recherche impossible', true)
    )
  }

  const installUpdate = () => {
    if (running) return toast('Attends la fin de la session de jeu pour installer la mise à jour', true)
    toast('Installation de la mise à jour…')
    void window.api.installUpdate().catch(() => toast('Installation impossible', true))
  }

  return [
    {
      id: 'controller',
      label: 'Manettes',
      icon: 'gamepad',
      sections: [
        {
          id: 'general',
          label: 'Général',
          rows: [
            { key: 'glyphs', label: 'Icônes des boutons', hint: 'Les touches affichées à l’écran : A, B… ou croix, rond…', choices: pick(GLYPH_NAMES, s.padGlyphs, (padGlyphs) => setting({ padGlyphs })) },
            { key: 'dz', label: 'Zone morte des sticks', hint: 'Petits mouvements du stick ignorés autour du centre', choices: pick(DEADZONES.map((x) => [x, `${Math.round(x * 100)} %`] as [number, string]), s.padDeadzone, (padDeadzone) => setting({ padDeadzone })) }
          ]
        },
        {
          id: 'vibration',
          label: 'Vibrations',
          rows: [
            toggle('vib', 'Vibrations de la manette', s.padRumble, { padRumble: !s.padRumble }),
            {
              key: 'vib-force',
              label: 'Intensité des vibrations',
              // Chaque niveau se ressent en passant dessus.
              choices: pick(RUMBLE_LEVELS, s.padRumbleStrength, (padRumbleStrength) => setting({ padRumbleStrength, padRumble: true }), (level) => void haptic('select', level))
            },
            { key: 'test-vib', label: 'Tester la vibration', run: testVibration }
          ]
        },
        {
          id: 'dualsense',
          label: 'DualSense',
          rows: [
            toggle('light', 'Barre lumineuse aux couleurs du jeu', s.padLightbar, { padLightbar: !s.padLightbar }),
            toggle('trig', 'Gâchette R2 adaptative au lancement', s.padTriggers, { padTriggers: !s.padTriggers }, 'R2 résiste puis se relâche quand un jeu démarre'),
            { key: 'test-trig', label: 'Tester les gâchettes adaptatives', run: () => void testTriggers(toast) }
          ]
        },
        {
          id: 'diag',
          label: 'Test et diagnostic',
          rows: [
            { key: 'test-pad', label: 'Tester la manette', hint: 'Boutons, sticks et gâchettes', run: openTest },
            { key: 'diag-manette', label: 'Diagnostic de compatibilité', hint: 'DS4Windows, ViGEmBus, HidHide et autres remappeurs', run: diagnostic }
          ]
        }
      ]
    },
    {
      id: 'sound',
      label: 'Son',
      icon: 'volume',
      sections: [
        {
          id: 'output',
          label: 'Sortie audio',
          rows: [
            audio.outputs.length
              ? {
                  key: 'sortie',
                  label: 'Périphérique de sortie',
                  hint: 'Sortie par défaut de Windows : le son des jeux et d’AppJeux',
                  choices: { labels: audio.outputs.map((o) => o.name), index: audio.outputs.findIndex((o) => o.isDefault), choose: (i) => audio.setOutput(audio.outputs[i].id) }
                }
              : { key: 'sortie', label: 'Périphérique de sortie', value: '…' },
            {
              key: 'volume',
              label: 'Volume',
              slider: {
                value: audio.volume ? (audio.volume.muted ? 0 : audio.volume.level) : 0,
                text: !audio.volume ? '…' : audio.volume.muted ? 'Muet' : `${audio.volume.level} %`,
                adjust: audio.changeVolume
              },
              action: audio.volume?.muted ? 'Rétablir le son' : 'Couper le son',
              run: audio.toggleMute
            }
          ]
        },
        {
          id: 'navigation',
          label: 'Sons de navigation',
          rows: [
            toggle('sons', 'Sons de navigation', s.padSounds, { padSounds: !s.padSounds }),
            {
              key: 'son-theme',
              label: 'Style des sons',
              // Chaque style s'entend en passant dessus.
              choices: pick(SOUND_THEMES, s.padSoundTheme, (padSoundTheme) => setting({ padSoundTheme, padSounds: true }), (theme) => sfx('select', true, theme))
            }
          ]
        }
      ]
    },
    {
      id: 'display',
      label: 'Écran et vidéo',
      icon: 'monitor',
      sections: [
        {
          id: 'appearance',
          label: 'Apparence',
          rows: [
            {
              key: 'theme',
              label: 'Thème du mode manette',
              hint: s.padTheme === 'ps5' ? 'Accueil, menus et sons de la PS5' : 'L’interface d’AppJeux',
              choices: pick(PAD_THEMES, s.padTheme ?? 'classique', (next) => {
                setting(themePatch(next, s))
                if (next === 'ps5') sfx('select', s.padSounds, 'ps5')
              })
            },
            { key: 'taille', label: 'Taille de l’interface', choices: pick(PAD_SCALES, s.padUiScale ?? 0, (padUiScale) => setting({ padUiScale })) }
          ]
        },
        {
          id: 'video',
          label: 'Vidéo',
          rows: [
            toggle('video', 'Bande-annonce en fond', s.heroVideo, { heroVideo: !s.heroVideo }),
            toggle('transition', 'Animation de lancement des jeux', s.launchTransition !== false, { launchTransition: s.launchTransition === false })
          ]
        },
        {
          id: 'saver',
          label: 'Économiseur d’écran',
          rows: [
            { key: 'saver', label: 'Économiseur d’écran', hint: 'Les images de tes jeux et l’heure, quand personne ne touche à la manette', choices: pick(SAVER_DELAYS.map((m) => [m, m ? `Après ${m} min` : 'Désactivé'] as [number, string]), s.padScreensaver, (padScreensaver) => setting({ padScreensaver })) }
          ]
        }
      ]
    },
    {
      id: 'system',
      label: 'Système',
      icon: 'power',
      sections: [
        {
          id: 'software',
          label: 'Logiciel système',
          rows: [
            {
              key: 'version',
              label: 'Version d’AppJeux',
              value: update.current,
              hint: update.available ? `La version ${update.available.version} est disponible` : update.checkedAt ? `À jour · vérifiée ${ago(update.checkedAt).toLowerCase()}` : undefined
            },
            { key: 'check-update', label: 'Rechercher une mise à jour', run: checkUpdates },
            ...(update.available ? [{ key: 'install-update', label: `Installer la version ${update.available.version} et redémarrer`, run: installUpdate }] : [])
          ]
        },
        {
          id: 'startup',
          label: 'Démarrage',
          rows: [toggle('startup', 'Démarrer Windows en mode manette', s.padStartup, { padStartup: !s.padStartup })]
        }
      ]
    },
    { id: 'exit', label: 'Quitter le mode manette', icon: 'exit', sections: [], run: onExit }
  ]
}

/** Valeur affichée à droite d'une ligne. */
function rowValue(r: PadSetting): string | undefined {
  if (r.choices) return r.choices.labels[r.choices.index]
  if (r.slider) return r.slider.text
  return r.value
}

/** Écran des Paramètres ; un clic choisit et valide comme la manette (`press`). */
export function PadSettingsView({ cats, pos, onPos }: { cats: SettingCategory[]; pos: SettingsPos; onPos: (next: SettingsPos, press: boolean) => void }) {
  const right = useRef<HTMLDivElement>(null)
  const [popTop, setPopTop] = useState(0)
  const cat = cats[pos.cat]
  const rows = (pos.open && cat?.sections[pos.section]?.rows) || []
  const row = pos.pane === 'right' ? rows[pos.row] : undefined
  const choosing = pos.choice != null && row?.choices

  // Liste de choix sous la ligne choisie, ou au-dessus si elle déborderait en bas.
  useLayoutEffect(() => {
    const box = right.current
    const line = box?.querySelector('.bp-set-row.focus')
    const pop = box?.querySelector('.bp-set-choices')
    if (!box || !line || !pop) return
    const b = box.getBoundingClientRect()
    const l = line.getBoundingClientRect()
    const h = pop.getBoundingClientRect().height
    const below = l.bottom - b.top + 8
    setPopTop(below + h <= b.height ? below : Math.max(0, l.top - b.top - h - 8))
  }, [choosing, pos.row, pos.section, pos.cat])

  if (!pos.open || !cat)
    return (
      <section className="bp-settings fade-in">
        <h1 className="bp-settings-title">Paramètres</h1>
        <div className="bp-settings-cats">
          {cats.map((c, i) => (
            <button key={c.id} className={'bp-set-cat' + (c.run ? ' exit' : '') + (i === pos.cat ? ' focus' : '')} onClick={() => onPos({ ...pos, cat: i }, true)}>
              <Icon name={c.icon} size={30} />
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      </section>
    )

  return (
    <section className="bp-settings open fade-in">
      <div className="bp-settings-left">
        <h1 className="bp-settings-title">
          <button className="bp-back" aria-label="Retour aux Paramètres" onClick={() => onPos({ ...pos, open: false, pane: 'left', choice: null, last: { ...pos.last, [cat.id]: [pos.section, pos.row] } }, false)}>
            <Icon name="back" size={24} />
          </button>
          <Icon name={cat.icon} size={34} />
          {cat.label}
        </h1>
        <div className="bp-settings-sections" role="tablist" aria-label={cat.label}>
          {cat.sections.map((sec, j) => (
            <button
              key={sec.id}
              role="tab"
              aria-selected={j === pos.section}
              className={'bp-set-section' + (j === pos.section ? (pos.pane === 'left' ? ' focus' : ' on') : '')}
              onClick={() => onPos({ ...pos, section: j, pane: 'left', row: 0, choice: null }, false)}
            >
              {sec.label}
            </button>
          ))}
        </div>
      </div>
      <div className="bp-settings-right" ref={right}>
        <div className="bp-settings-rows">
          {rows.map((r, k) => {
            const value = rowValue(r)
            const info = r.checked == null && !r.choices && !r.run && !r.slider
            return (
              <button
                key={r.key}
                className={'bp-set-row' + (pos.pane === 'right' && k === pos.row ? ' focus' : '') + (info ? ' info' : '')}
                aria-label={value ? `${r.label} : ${value}` : r.label}
                aria-description={r.hint}
                aria-pressed={r.checked}
                aria-haspopup={r.choices ? 'listbox' : undefined}
                onClick={() => onPos({ ...pos, pane: 'right', row: k, choice: null }, !info)}
              >
                <span className="bp-set-label">
                  {r.label}
                  {r.hint && <small>{r.hint}</small>}
                </span>
                {r.checked != null ? (
                  <span className={'bp-switch' + (r.checked ? ' on' : '')} />
                ) : r.slider ? (
                  <span className="bp-set-slider">
                    <span className="bp-set-meter">
                      <i style={{ width: `${r.slider.value}%` }} />
                    </span>
                    <span className="bp-set-value">{r.slider.text}</span>
                  </span>
                ) : (
                  value != null && <span className="bp-set-value">{value}</span>
                )}
              </button>
            )
          })}
        </div>
        {choosing && (
          <div className="bp-set-choices fade-in" role="listbox" aria-label={row.label} style={{ top: popTop }}>
            {row.choices!.labels.map((label, i) => (
              <button key={i} role="option" aria-selected={i === row.choices!.index} className={'bp-set-choice' + (i === pos.choice ? ' focus' : '')} onClick={() => onPos({ ...pos, choice: i }, true)}>
                <span className={'bp-radio' + (i === row.choices!.index ? ' on' : '')} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
