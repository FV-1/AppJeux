// Mode manette : onglet Options (réglages de la manette, des sons et de l'affichage).
import type { Ref } from 'react'
import type { Settings } from '@shared/types'
import { PAD_SCALES } from '@shared/zoom'
import { dualSenseLink, testTriggers } from '../lib/dualsense'
import { haptic, padInfo, rumble, RUMBLE_LEVELS, rumbleLevelName } from '../lib/gamepad'
import { cycle, nudge } from '../lib/padNav'
import { sfx, SOUND_THEMES } from '../lib/sfx'
import { PAD_THEMES, themePatch } from '../lib/ps5Home'
import { deviceText } from './ControllerCompat'
import { Icon } from './Icon'
import type { PanelItem } from './PadViews'

const GLYPH_NAMES: ['auto' | 'xbox' | 'ps', string][] = [
  ['auto', 'Automatique'],
  ['xbox', 'Xbox'],
  ['ps', 'PlayStation']
]
const SAVER_DELAYS = [0, 2, 5, 10, 20]
const DEADZONES = [0.15, 0.25, 0.35, 0.5, 0.65, 0.8]

export const PAD_OPTION_SECTIONS = [
  { id: 'controller', label: 'Manette', hint: 'Boutons, sticks et diagnostic', keys: ['glyphs', 'dz', 'test-pad', 'diag-manette'] },
  { id: 'feedback', label: 'Vibrations et DualSense', hint: 'Vibrations, gâchettes et lumière', keys: ['vib', 'vib-force', 'test-vib', 'light', 'trig', 'test-trig'] },
  { id: 'audio', label: 'Audio', hint: 'Sons de navigation', keys: ['sons', 'son-theme'] },
  { id: 'display', label: 'Affichage', hint: 'Thème, taille, vidéos et économiseur', keys: ['theme', 'taille', 'video', 'saver'] },
  { id: 'startup', label: 'Démarrage', hint: 'Windows et lancement des jeux', keys: ['startup', 'transition'] }
] as const
export type PadOptionSection = typeof PAD_OPTION_SECTIONS[number]['id']
export function optionMenu(options: PanelItem[], section: PadOptionSection | null, open: (id: PadOptionSection) => void): PanelItem[] {
  if (!section) return [...PAD_OPTION_SECTIONS.map(s => ({ key: s.id, label: s.label, hint: s.hint, run: () => open(s.id) })), ...options.filter(o => o.key === 'quitter')]
  const keys: readonly string[] = PAD_OPTION_SECTIONS.find(s => s.id === section)!.keys
  return keys.flatMap(key => options.filter(o => o.key === key))
}

/** Lignes de l'onglet Options ; ← → règlent les valeurs, A les change ou lance l'action. */
export function padOptions({ s, setting, toast, openTest, onExit }: {
  s: Settings
  setting: (patch: Partial<Settings>) => void
  toast: (text: string, error?: boolean) => void
  openTest: () => void
  onExit: () => void
}): PanelItem[] {
  return [
    { key: 'sons', label: 'Sons de navigation', checked: s.padSounds, run: () => setting({ padSounds: !s.padSounds }) },
    {
      key: 'son-theme',
      label: 'Son de navigation',
      value: SOUND_THEMES.find(([k]) => k === s.padSoundTheme)?.[1] ?? 'Doux',
      adjust: (step) => {
        const next = cycle(SOUND_THEMES.map(([k]) => k), s.padSoundTheme, step)
        setting({ padSoundTheme: next, padSounds: true })
        // Aperçu immédiat du nouveau son.
        sfx('select', true, next)
      },
      run: () => {
        const next = cycle(SOUND_THEMES.map(([k]) => k), s.padSoundTheme, 1)
        setting({ padSoundTheme: next, padSounds: true })
        sfx('select', true, next)
      }
    },
    { key: 'vib', label: 'Vibrations de la manette', checked: s.padRumble, run: () => setting({ padRumble: !s.padRumble }) },
    {
      key: 'vib-force',
      label: 'Intensité des vibrations',
      value: rumbleLevelName(s.padRumbleStrength),
      adjust: (step) => {
        const next = nudge(RUMBLE_LEVELS.map(([x]) => x), s.padRumbleStrength, step)
        setting({ padRumbleStrength: next, padRumble: true })
        // Aperçu immédiat au nouveau niveau.
        void haptic('select', next)
      },
      run: () => {
        const next = cycle(RUMBLE_LEVELS.map(([x]) => x), s.padRumbleStrength, 1)
        setting({ padRumbleStrength: next, padRumble: true })
        void haptic('select', next)
      }
    },
    {
      key: 'test-vib',
      label: 'Tester la vibration',
      run: () => {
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
    },
    {
      key: 'glyphs',
      label: 'Icônes des boutons',
      value: GLYPH_NAMES.find(([k]) => k === s.padGlyphs)?.[1] ?? 'Automatique',
      adjust: (step) => setting({ padGlyphs: cycle(GLYPH_NAMES.map(([k]) => k), s.padGlyphs, step) }),
      run: () => setting({ padGlyphs: cycle(GLYPH_NAMES.map(([k]) => k), s.padGlyphs, 1) })
    },
    { key: 'light', label: 'Barre lumineuse aux couleurs du jeu (DualSense)', checked: s.padLightbar, run: () => setting({ padLightbar: !s.padLightbar }) },
    { key: 'trig', label: 'Gâchette R2 adaptative au lancement (DualSense)', checked: s.padTriggers, run: () => setting({ padTriggers: !s.padTriggers }) },
    { key: 'test-trig', label: 'Tester les gâchettes adaptatives (DualSense)', run: () => void testTriggers(toast) },
    {
      key: 'diag-manette',
      label: 'Diagnostic de compatibilité manette',
      run: () => {
        toast('Diagnostic de la manette…')
        void window.api.controllerStatus(true).then((st) => {
          const ds4 = st.tools.ds4windows
          toast(`${deviceText(st)} · ${ds4.path ? `DS4Windows ${ds4.version ?? ''} ${ds4.running ? 'ouvert' : 'fermé'}` : 'DS4Windows introuvable'} · ViGEmBus ${st.tools.vigem ? 'actif' : 'inactif'}`)
          const hh = st.tools.hidhide
          if (st.tools.remappers.length) toast(`Autre remappeur ouvert : ${st.tools.remappers.join(', ')}`, true)
          if (hh.installed && (hh.cloaking === false || hh.dualSenseHidden === false))
            toast(hh.cloaking === false ? 'HidHide : masquage désactivé (risque de double entrée en mode Xbox)' : 'HidHide : ta DualSense actuelle n’est pas masquée', true)
        }, () => toast('Diagnostic impossible', true))
      }
    },
    {
      key: 'dz',
      label: 'Zone morte des sticks',
      value: `${Math.round(s.padDeadzone * 100)} %`,
      adjust: (step) => setting({ padDeadzone: nudge(DEADZONES, s.padDeadzone, step) }),
      run: () => setting({ padDeadzone: cycle(DEADZONES, nudge(DEADZONES, s.padDeadzone, 0), 1) })
    },
    { key: 'test-pad', label: 'Tester la manette (boutons, sticks, gâchettes)', run: openTest },
    {
      key: 'saver',
      label: 'Économiseur d’écran',
      value: s.padScreensaver ? `Après ${s.padScreensaver} min` : 'Désactivé',
      adjust: (step) => setting({ padScreensaver: nudge(SAVER_DELAYS, s.padScreensaver, step) }),
      run: () => setting({ padScreensaver: cycle(SAVER_DELAYS, nudge(SAVER_DELAYS, s.padScreensaver, 0), 1) })
    },
    { key: 'startup', label: 'Démarrer Windows en mode manette', checked: s.padStartup, run: () => setting({ padStartup: !s.padStartup }) },
    { key: 'transition', label: 'Animation de lancement des jeux', checked: s.launchTransition !== false, run: () => setting({ launchTransition: s.launchTransition === false }) },
    {
      key: 'theme',
      label: 'Thème du mode manette',
      hint: s.padTheme === 'ps5' ? 'Accueil, menu et sons de la PS5' : undefined,
      value: PAD_THEMES.find(([k]) => k === s.padTheme)?.[1] ?? 'AppJeux',
      adjust: (step) => {
        const next = cycle(PAD_THEMES.map(([k]) => k), s.padTheme ?? 'classique', step)
        setting(themePatch(next, s))
        if (next === 'ps5') sfx('select', s.padSounds, 'ps5')
      },
      run: () => {
        const next = cycle(PAD_THEMES.map(([k]) => k), s.padTheme ?? 'classique', 1)
        setting(themePatch(next, s))
        if (next === 'ps5') sfx('select', s.padSounds, 'ps5')
      }
    },
    { key: 'video', label: 'Bande-annonce en fond', checked: s.heroVideo, run: () => setting({ heroVideo: !s.heroVideo }) },
    {
      key: 'taille',
      label: 'Taille de l’interface',
      value: PAD_SCALES.find(([x]) => x === (s.padUiScale ?? 0))?.[1] ?? 'Automatique (TV)',
      adjust: (step) => setting({ padUiScale: cycle(PAD_SCALES.map(([x]) => x), s.padUiScale ?? 0, step) }),
      run: () => setting({ padUiScale: cycle(PAD_SCALES.map(([x]) => x), s.padUiScale ?? 0, 1) })
    },
    { key: 'quitter', label: 'Quitter le mode manette', run: onExit }
  ]
}

export function PadOptionsView({ options, index, listRef, section, onBack, onChoose }: { options: PanelItem[]; index: number; listRef: Ref<HTMLDivElement>; section: PadOptionSection | null; onBack: () => void; onChoose: (index: number) => void }) {
  return (
    <section className={'bp-options fade-in' + (!section ? ' bp-option-categories' : '')}>
      <div className="bp-options-heading">{section && <button className="bp-back" aria-label="Retour aux catégories" onClick={onBack}><Icon name="back" size={24} /></button>}<h1>{section ? PAD_OPTION_SECTIONS.find(s => s.id === section)?.label : 'Options'}</h1></div>
      <div className={'bp-options-list' + (!section ? ' categories' : '')} ref={listRef}>
        {options.map((o, i) => (
          <button key={o.key} className={'bp-option' + (i === index ? ' focus' : '')} aria-label={o.value ? `${o.label} : ${o.value}` : o.label} aria-description={o.hint} aria-pressed={o.checked} onClick={() => onChoose(i)}>
            <span className="bp-option-label">{o.label}{o.hint && <small>{o.hint}</small>}</span>
            {o.checked != null ? (
              <span className={'bp-switch' + (o.checked ? ' on' : '')} />
            ) : o.value != null ? (
              <span className="bp-stepper">
                <Icon name="back" size={18} />
                <b>{o.value}</b>
                <Icon name="forward" size={18} />
              </span>
            ) : (
              <Icon name="forward" size={20} />
            )}
          </button>
        ))}
      </div>
    </section>
  )
}
