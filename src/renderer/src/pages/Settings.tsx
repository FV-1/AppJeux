import { useEffect, useRef, useState } from 'react'
import { OVERLAY_ITEMS, PLATFORM_NAMES, type FpsStatus, type OverlayItemKey, type OverlayItemSetting, type OverlayPosition, type Platform, type Settings as S } from '@shared/types'
import { useApp } from '../lib/app'
import { ago } from '../lib/format'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { CoverThemePicker } from '../components/CoverTheme'
import { DownloadFolder } from '../components/Downloads'
import { VirusTotalSettings } from '../components/VirusTotal'
import { haptic, rumble, RUMBLE_LEVELS } from '../lib/gamepad'
import { sfx, SOUND_THEMES } from '../lib/sfx'
import { testTriggers } from '../lib/dualsense'
import { PAD_SCALES } from '@shared/zoom'

const ACCENTS = [
  ['Violet', '#6B4EFF'],
  ['Bleu', '#2563EB'],
  ['Cyan', '#0E7490'],
  ['Vert', '#15803D'],
  ['Orange', '#C2410C'],
  ['Rose', '#BE185D']
]

/** Onglets des Paramètres : un seul est affiché à la fois (la recherche, elle, parcourt tout). */
const TABS = [
  ['bibliotheque', 'Bibliothèque', 'grid', 'Dossiers scannés, Plateformes et dossiers ignorés'],
  ['telechargements', 'Téléchargements', 'download', 'Dossier des jeux téléchargés et vérification VirusTotal'],
  ['apparence', 'Apparence', 'image', 'Couleurs, jaquettes et taille de l’interface'],
  ['manette', 'Manette', 'gamepad', 'Vibrations, sons, sticks et mode manette'],
  ['overlay', 'Overlay', 'list', 'Statistiques et FPS par-dessus le jeu, façon RivaTuner'],
  ['cles', 'Clés API', 'external', 'IGDB, SteamGridDB et Steam pour des Fiches plus complètes'],
  ['general', 'Général', 'sliders', 'Démarrage, mises à jour et outils de diagnostic']
] as const
type Tab = (typeof TABS)[number][0]

/** Ancienne section (liens depuis le reste de l'appli) → onglet qui la contient. */
const SECTION_TAB: Record<string, Tab> = {
  dossiers: 'bibliotheque', plateformes: 'bibliotheque', ignores: 'bibliotheque',
  telechargements: 'telechargements', virustotal: 'telechargements',
  apparence: 'apparence', manette: 'manette', cles: 'cles',
  comportement: 'general', overlay: 'overlay', fps: 'overlay', maj: 'general', developpeur: 'general'
}

export function Settings({ section }: { section?: string }) {
  const { state, run, go } = useApp()
  const s = state.settings
  const set = (patch: Partial<S>) => run(window.api.updateSettings(patch))
  const [tab, setTab] = useState<Tab>((section && SECTION_TAB[section]) || 'bibliotheque')
  const refs = useRef<Record<string, HTMLElement | null>>({})
  const body = useRef<HTMLDivElement>(null)
  const [find, setFind] = useState('')
  const [none, setNone] = useState(false)

  // Hors recherche : seulement les sections de l'onglet choisi. Recherche : n'affiche, dans tous les onglets,
  // que les réglages dont le texte contient les mots tapés (sans tenir compte des accents) ; une section dont
  // le titre correspond reste entière.
  useEffect(() => {
    const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const words = norm(find).split(/\s+/).filter(Boolean)
    const hit = (el: Element) => words.every((w) => norm(el.textContent ?? '').includes(w))
    // Attribut plutôt que style.display : vider style.display effacerait aussi le display posé en ligne par les
    // composants (ex. le flex des Clés API), et hidden perdrait contre les classes .row, .card…
    const show = (el: HTMLElement, on: boolean) => void el.toggleAttribute('data-masque', !on)
    let any = false
    for (const sec of Array.from(body.current?.querySelectorAll(':scope > section') ?? [])) {
      const kids = Array.from(sec.children) as HTMLElement[]
      if (!words.length) {
        const mine = (sec as HTMLElement).dataset.tab === tab
        for (const k of kids) show(k, true)
        show(sec as HTMLElement, mine)
        any ||= mine
        continue
      }
      const title = sec.querySelector('h2')
      const whole = !!title && hit(title)
      let shown = 0
      let heading: HTMLElement | null = null
      for (const k of kids) {
        if (k.tagName === 'H2') {
          show(k, true)
          continue
        }
        if (k.tagName === 'H3') {
          heading = k
          show(k, whole)
          continue
        }
        const ok = whole || hit(k)
        show(k, ok)
        if (ok) {
          shown++
          if (heading) show(heading, true)
        }
      }
      show(sec as HTMLElement, whole || shown > 0)
      if (whole || shown) any = true
    }
    setNone(!any)
  }, [find, state, tab])

  // Lien vers une section précise (ex. « Configurer VirusTotal ») : son onglet, puis la section.
  useEffect(() => {
    if (!section) return
    setTab(SECTION_TAB[section] ?? 'bibliotheque')
    requestAnimationFrame(() => refs.current[section]?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [section])

  const open = (id: Tab) => {
    setTab(id)
    setFind('')
    document.querySelector('.main')?.scrollTo({ top: 0 })
  }
  const info = TABS.find(([id]) => id === tab)!

  return (
    <div className="page page-narrow">
      <div className="settings">
        <nav className="settings-nav" aria-label="Sections des paramètres">
          <h1 style={{ margin: '0 0 16px 12px', fontFamily: 'var(--display)', fontSize: 28, letterSpacing: -0.8 }}>Paramètres</h1>
          {TABS.map(([id, label, icon]) => (
            <button key={id} className={tab === id && !find ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => open(id)}>
              <Icon name={icon} size={17} /> {label}
            </button>
          ))}
        </nav>

        <div ref={body} style={{ flex: '999 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <label className="settings-find">
            <Icon name="search" size={17} />
            <input aria-label="Rechercher un réglage" placeholder="Rechercher un réglage (vibration, IGDB, démarrage…)" value={find} onChange={(e) => setFind(e.target.value)} />
            {find && (
              <button className="btn btn-sm btn-icon" aria-label="Effacer" onClick={() => setFind('')}>
                <Icon name="x" size={14} />
              </button>
            )}
          </label>
          <p className="muted" style={{ margin: '-6px 0 0 4px', fontSize: 13 }}>
            {find ? 'Résultats dans tous les onglets' : info[3]}
          </p>
          {none && <p className="muted">Aucun réglage ne correspond à « {find} ».</p>}

          {/* ---------- Bibliothèque ---------- */}
          <section className="card" data-tab="bibliotheque" ref={(e) => void (refs.current.dossiers = e)}>
            <h2 className="sec" style={{ fontSize: 18 }}>
              Dossiers de bibliothèque
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Chaque sous-dossier est proposé comme un jeu à valider.
            </p>
            <div>
              {s.libraryFolders.map((f) => {
                const count = state.games.filter((g) => g.folder.toLowerCase().startsWith(f.path.toLowerCase().replace(/\\?$/, '\\'))).length
                return (
                  <div key={f.path} className="folder-row">
                    <span className="folder-ico">
                      <Icon name="folder" />
                    </span>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="mono selectable">{f.path}</span>
                      <span className="dim" style={{ fontSize: 12.5, color: '#8b93a7' }}>
                        {count} jeu{count > 1 ? 'x' : ''} · {f.lastScanAt ? `scanné ${ago(f.lastScanAt).toLowerCase()}` : 'jamais scanné'}
                      </span>
                    </span>
                    <button className="btn btn-sm btn-danger" onClick={() => run(window.api.removeLibraryFolder(f.path))}>
                      Retirer
                    </button>
                  </div>
                )
              })}
              {!s.libraryFolders.length && <p className="muted">Aucun dossier pour le moment.</p>}
            </div>
            <div className="row wrap">
              <button className="btn btn-primary" onClick={() => run(window.api.addLibraryFolder())}>
                <Icon name="plus" size={16} /> Ajouter un dossier
              </button>
              <button className="btn" disabled={state.scanning || !s.libraryFolders.length} onClick={() => run(window.api.scan())}>
                <Icon name="refresh" size={16} className={state.scanning ? 'spin' : ''} /> {state.scanning ? 'Scan en cours…' : 'Rescanner'}
              </button>
              <button className="btn" onClick={() => run(window.api.addGameManually())}>
                Ajouter un jeu manuellement
              </button>
            </div>
            <details className="settings-more">
              <summary>En savoir plus</summary>
              <p>Les jeux rangés un niveau plus bas (ex. D:\Jeux\Ubisoft\…) demandent d'ajouter ce sous-dossier lui-même.</p>
            </details>
          </section>

          <section className="card" data-tab="bibliotheque" ref={(e) => void (refs.current.plateformes = e)} style={{ gap: 0 }}>
            <Platforms />
          </section>

          <section className="card" data-tab="bibliotheque" ref={(e) => void (refs.current.ignores = e)} style={{ gap: 0 }}>
            <h2 className="sec" style={{ fontSize: 18, marginBottom: 10 }}>
              Dossiers ignorés
            </h2>
            {!s.ignored.length && <p className="muted" style={{ margin: 0 }}>Aucun dossier ignoré.</p>}
            {s.ignored.map((p) => (
              <div key={p} className="folder-row">
                <span className="mono grow selectable" style={{ wordBreak: 'break-all' }}>
                  {p}
                </span>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await run(window.api.unignore(p))
                    void run(window.api.scan())
                  }}
                >
                  Réactiver
                </button>
              </div>
            ))}
          </section>

          {/* ---------- Téléchargements ---------- */}
          <section data-tab="telechargements" ref={(e) => void (refs.current.telechargements = e)}>
            <h2 className="sr-only">Téléchargements</h2>
            <DownloadFolder />
          </section>
          <section className="card" data-tab="telechargements" ref={(e) => void (refs.current.virustotal = e)}>
            <VirusTotalSettings />
          </section>

          {/* ---------- Apparence ---------- */}
          <section className="card" data-tab="apparence" ref={(e) => void (refs.current.apparence = e)} style={{ gap: 0 }}>
            <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
              Apparence
            </h2>
            <h3 className="sub-sec">Couleurs et jaquettes</h3>
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>Couleur d'accent</span>
              <div className="row" role="radiogroup" aria-label="Couleur d'accent" style={{ gap: 10 }}>
                {ACCENTS.map(([name, c]) => (
                  <button
                    key={c}
                    role="radio"
                    aria-checked={s.accent === c}
                    aria-label={name}
                    title={name}
                    className={'swatch' + (s.accent === c ? ' on' : '')}
                    style={{ background: c }}
                    onClick={() => set({ accent: c })}
                  />
                ))}
              </div>
            </div>
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>Taille des jaquettes</span>
              <Select
                ariaLabel="Taille des jaquettes"
                width={180}
                value={s.coverSize}
                onChange={(v) => set({ coverSize: v })}
                options={[
                  { value: 'small', label: 'Petite' },
                  { value: 'medium', label: 'Moyenne' },
                  { value: 'large', label: 'Grande' }
                ]}
              />
            </div>
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>
                Teinte des jaquettes
                <small>Pour chaque jeu, la jaquette la plus proche d'une couleur.</small>
              </span>
              <CoverThemePicker />
            </div>
            <h3 className="sub-sec">Affichage</h3>
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>
                Taille de l'interface
                <small>Automatique : plus grande sur un écran 4K ou une télévision.</small>
              </span>
              <Select
                ariaLabel="Taille de l'interface"
                width={180}
                value={String(s.uiScale ?? 0)}
                onChange={(v) => set({ uiScale: Number(v) })}
                options={[
                  { value: '0', label: 'Automatique' },
                  { value: '0.9', label: '90 %' },
                  { value: '1', label: '100 %' },
                  { value: '1.1', label: '110 %' },
                  { value: '1.25', label: '125 %' },
                  { value: '1.5', label: '150 %' },
                  { value: '1.75', label: '175 %' },
                  { value: '2', label: '200 %' }
                ]}
              />
            </div>
            <label className="check-row">
              <span>
                Bande-annonce en fond des pages de jeu
                <small>Vidéo muette derrière la bannière, quand Steam en fournit une.</small>
              </span>
              <input type="checkbox" className="toggle" checked={s.heroVideo} onChange={(e) => set({ heroVideo: e.target.checked })} />
            </label>
          </section>

          {/* ---------- Manette ---------- */}
          <section className="card" data-tab="manette" ref={(e) => void (refs.current.manette = e)} style={{ gap: 0 }}>
            <Controller />
          </section>

          {/* ---------- Overlay ---------- */}
          <section className="card" data-tab="overlay" ref={(e) => void (refs.current.overlay = e)} style={{ gap: 0 }}>
            <OverlayDisplay />
          </section>
          <section className="card" data-tab="overlay" ref={(e) => void (refs.current.fps = e)} style={{ gap: 0 }}>
            <OverlayFps />
          </section>
          <section className="card" data-tab="overlay" style={{ gap: 0 }}>
            <OverlayItems />
          </section>

          {/* ---------- Clés API ---------- */}
          <section className="card" data-tab="cles" ref={(e) => void (refs.current.cles = e)}>
            <Keys />
          </section>

          {/* ---------- Général ---------- */}
          <section className="card" data-tab="general" ref={(e) => void (refs.current.comportement = e)} style={{ gap: 0 }}>
            <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
              Comportement
            </h2>
            {(
              [
                ['autoStart', 'Démarrer avec Windows'],
                ['scanOnStart', 'Scanner les dossiers de bibliothèque au démarrage'],
                ['minimizeToTray', "Réduire AppJeux au lancement d'un jeu"],
                ['restoreAfterSession', 'Réafficher AppJeux à la fin de la partie']
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="check-row">
                {label}
                <input type="checkbox" className="toggle" checked={s[k]} onChange={(e) => set({ [k]: e.target.checked })} />
              </label>
            ))}
          </section>


          <section className="card" data-tab="general" ref={(e) => void (refs.current.maj = e)}>
            <Updates />
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.developpeur = e)} style={{ gap: 0 }}>
            <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
              Développeur
            </h2>
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>
                Outils de diagnostic
                <small>Données, requêtes, images, réseau et journal de l'application.</small>
              </span>
              <button className="btn btn-sm" onClick={() => go({ page: 'debug' })}>
                <Icon name="bug" size={15} /> Ouvrir
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function Controller() {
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

/** Touche du clavier → nom attendu par Electron dans un raccourci (null : touche refusée seule). */
function acceleratorKey(e: { key: string; code: string }): string | null {
  if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) return e.key
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3)
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5)
  if (/^Numpad\d$/.test(e.code)) return 'num' + e.code.slice(6)
  const named: Record<string, string> = { Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete', Pause: 'Pause', ScrollLock: 'Scrolllock' }
  return named[e.key] ?? null
}

/** Champ qui enregistre un raccourci : on appuie sur la combinaison, Retour arrière le supprime. */
function HotkeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false)
  const [hint, setHint] = useState('')
  return (
    <button
      type="button"
      className={'btn btn-sm hotkey' + (recording ? ' recording' : '')}
      onClick={() => {
        setRecording(true)
        setHint('')
      }}
      onBlur={() => setRecording(false)}
      onKeyDown={(e) => {
        if (!recording) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape') return setRecording(false)
        if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
          onChange('')
          return setRecording(false)
        }
        const key = acceleratorKey(e)
        if (!key) return
        const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean) as string[]
        // Une lettre seule bloquerait la frappe dans tous les programmes : modificateur exigé, sauf touches F.
        if (!mods.length && !/^F\d+$/.test(key)) return setHint('Ajoute Ctrl, Alt ou Maj')
        onChange([...mods, key].join('+'))
        setRecording(false)
      }}
      aria-label="Raccourci de l'overlay"
    >
      {recording ? hint || 'Appuie sur la combinaison…' : value ? value.replace('Shift', 'Maj') : 'Aucun'}
    </button>
  )
}

function OverlayDisplay() {
  const { state, run, toast } = useApp()
  const s = state.settings
  const set = (patch: Partial<S>) => run(window.api.updateSettings(patch))
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Affichage
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        Statistiques en direct par-dessus le jeu, sans prendre le clavier ni la souris.
      </p>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          Raccourci
          <small>Affiche ou masque l'overlay, même pendant une partie. Retour arrière : aucun raccourci.</small>
        </span>
        <span className="row" style={{ gap: 10 }}>
          <HotkeyInput value={s.overlayHotkey} onChange={(v) => set({ overlayHotkey: v })} />
          <button className="btn btn-sm" onClick={async () => toast((await run(window.api.overlayToggle())) ? 'Overlay affiché' : 'Overlay masqué')}>
            Afficher / masquer
          </button>
        </span>
      </div>
      <label className="check-row">
        <span>
          Afficher au lancement d'un jeu
          <small>Masqué à la fin de la partie.</small>
        </span>
        <input type="checkbox" className="toggle" checked={s.overlayAutoShow} onChange={(e) => set({ overlayAutoShow: e.target.checked })} />
      </label>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Disposition</span>
        <Select
          ariaLabel="Disposition de l'overlay"
          width={220}
          value={s.overlayLayout}
          onChange={(v) => set({ overlayLayout: v as S['overlayLayout'] })}
          options={[
            { value: 'panel', label: 'Panneau', hint: 'Une ligne par élément, avec graphiques' },
            { value: 'line', label: 'Ligne', hint: 'Valeurs à la suite, sans graphiques' }
          ]}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Position</span>
        <Select
          ariaLabel="Position de l'overlay"
          width={220}
          value={s.overlayPosition}
          onChange={(v) => set({ overlayPosition: v as OverlayPosition })}
          options={[
            { value: 'top-left', label: 'En haut à gauche' },
            { value: 'top-right', label: 'En haut à droite' },
            { value: 'bottom-left', label: 'En bas à gauche' },
            { value: 'bottom-right', label: 'En bas à droite' }
          ]}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Taille</span>
        <Select
          ariaLabel="Taille de l'overlay"
          width={220}
          value={String(s.overlayScale)}
          onChange={(v) => set({ overlayScale: Number(v) })}
          options={[0.8, 0.9, 1, 1.15, 1.3, 1.45, 1.6].map((x) => ({ value: String(x), label: `${Math.round(x * 100)} %` }))}
        />
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>Opacité du fond</span>
        <Select
          ariaLabel="Opacité du fond de l'overlay"
          width={220}
          value={String(s.overlayOpacity)}
          onChange={(v) => set({ overlayOpacity: Number(v) })}
          options={[
            { value: '0', label: 'Transparent' },
            { value: '0.35', label: 'Léger' },
            { value: '0.55', label: 'Moyen' },
            { value: '0.74', label: 'Fort' },
            { value: '0.92', label: 'Presque opaque' }
          ]}
        />
      </div>
      <details className="settings-more" style={{ marginTop: 12 }}>
        <summary>Limites et performances</summary>
        <p>Mesures des compteurs de Windows (comme le Gestionnaire des tâches), une fois par seconde, uniquement quand l'overlay est affiché : environ 0,1 % du processeur.</p>
        <p>L'overlay passe devant les jeux en fenêtré et en plein écran fenêtré (sans bordure), pas devant le plein écran exclusif. Les températures ne sont pas disponibles : Windows ne les fournit pas sans outil du fabricant.</p>
      </details>
    </>
  )
}

function OverlayFps() {
  const { run, toast } = useApp()
  const [status, setStatus] = useState<FpsStatus | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void window.api.fpsStatus().then(setStatus, () => undefined)
  }, [])
  const act = async (call: () => Promise<FpsStatus>, done: string) => {
    setBusy(true)
    const r = await run(call())
    setBusy(false)
    if (r) {
      setStatus(r)
      toast(r.pendingLogon ? 'Compte autorisé : déconnecte-toi de Windows puis reconnecte-toi pour terminer.' : done)
    }
  }
  const ready = status?.installed && status.allowed
  return (
    <>
      <div className="row between">
        <h2 className="sec" style={{ fontSize: 18 }}>
          Mesure des FPS
        </h2>
        {status && (ready ? <span className="pill ok">Active</span> : <span className="pill" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>{status.pendingLogon ? 'Reconnexion à Windows nécessaire' : 'À activer'}</span>)}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        FPS, temps d'image, minimum, maximum, moyenne, 1 % et 0,1 % low, mesurés par PresentMon, l'outil open source d'Intel.
      </p>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          1. Télécharger PresentMon
          <small>Version officielle {status?.installed ? 'installée' : '(1 Mo), vérifiée par son empreinte'}.</small>
        </span>
        <button className="btn btn-sm" disabled={busy || !!status?.installed} onClick={() => act(() => window.api.fpsInstall(), 'PresentMon téléchargé')}>
          {status?.installed ? 'Installé' : 'Télécharger'}
        </button>
      </div>
      <div className="check-row" style={{ cursor: 'default' }}>
        <span>
          2. Autoriser la mesure
          <small>
            {status?.allowed
              ? 'Ta session Windows peut lire les événements d’affichage.'
              : status?.pendingLogon
                ? 'Déconnecte-toi de Windows puis reconnecte-toi pour terminer.'
                : 'Ajoute ton compte au groupe Windows « Utilisateurs du journal de performances » (une seule fois).'}
          </small>
        </span>
        <button className="btn btn-sm" disabled={busy || !!status?.allowed || !!status?.pendingLogon} onClick={() => act(() => window.api.fpsAllow(), 'Mesure des FPS autorisée')}>
          {status?.allowed ? 'Autorisé' : 'Autoriser'}
        </button>
      </div>
      <details className="settings-more" style={{ marginTop: 12 }}>
        <summary>Comment ça marche</summary>
        <p>PresentMon lit les événements d'affichage de Windows (ETW) : rien n'est injecté dans le jeu, sans risque pour les anti-triche. Il ne tourne que pendant une partie, quand l'overlay est affiché avec au moins un élément de FPS.</p>
        <p>Windows réserve ces événements aux administrateurs et au groupe « Utilisateurs du journal de performances » : AppJeux t'y ajoute après une demande d'autorisation de Windows, plutôt que de tourner en administrateur.</p>
        <p>Minimum, maximum et moyenne : FPS de chaque seconde depuis l'affichage de l'overlay. 1 % et 0,1 % low : FPS des 1 % et 0,1 % d'images les plus lentes.</p>
      </details>
    </>
  )
}

function OverlayItems() {
  const { state, run } = useApp()
  const items = state.settings.overlayItems
  const set = (key: OverlayItemKey, patch: Partial<OverlayItemSetting>) =>
    run(window.api.updateSettings({ overlayItems: { ...items, [key]: { ...items[key], ...patch } } }))
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Éléments affichés
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        Choisis ce que montre l'overlay, et pour les valeurs suivies dans le temps : un nombre ou un graphique.
      </p>
      {OVERLAY_ITEMS.map(([key, label, graphable]) => (
        <div key={key} className="check-row" style={{ cursor: 'default' }}>
          <span>{label}</span>
          <span className="row" style={{ gap: 12 }}>
            {graphable && (
              <div className="view-switch" role="radiogroup" aria-label={`Forme : ${label}`} style={{ height: 36, opacity: items[key].show ? 1 : 0.45 }}>
                {(
                  [
                    ['text', 'Nombre'],
                    ['graph', 'Graphique']
                  ] as const
                ).map(([mode, name]) => (
                  <button
                    key={mode}
                    role="radio"
                    aria-checked={items[key].mode === mode}
                    className={items[key].mode === mode ? 'on' : ''}
                    style={{ width: 'auto', padding: '0 12px', fontSize: 13, fontWeight: 700 }}
                    disabled={!items[key].show}
                    onClick={() => set(key, { mode })}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            <input type="checkbox" className="toggle" aria-label={`Afficher : ${label}`} checked={items[key].show} onChange={(e) => set(key, { show: e.target.checked })} />
          </span>
        </div>
      ))}
    </>
  )
}

function Platforms() {
  const { state, run, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const s = state.settings
  const count = (p: Platform) => state.games.filter((g) => g.platform === p).length
  return (
    <>
      <h2 className="sec" style={{ fontSize: 18, marginBottom: 6 }}>
        Plateformes
      </h2>
      <p className="muted" style={{ margin: '0 0 4px' }}>
        Jeux installés ajoutés automatiquement à chaque Scan.
      </p>
      {(Object.keys(PLATFORM_NAMES) as Platform[]).map((p) => (
        <label key={p} className="check-row">
          <span>
            {PLATFORM_NAMES[p]}
            <small>{count(p) ? `${count(p)} jeu${count(p) > 1 ? 'x' : ''} importé${count(p) > 1 ? 's' : ''}` : 'Aucun jeu importé'}</small>
          </span>
          <input
            type="checkbox"
            className="toggle"
            checked={s.importPlatforms[p]}
            onChange={(e) => run(window.api.updateSettings({ importPlatforms: { ...s.importPlatforms, [p]: e.target.checked } }))}
          />
        </label>
      ))}
      <div className="row wrap" style={{ paddingTop: 12 }}>
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            const n = await run(window.api.importPlatforms())
            setBusy(false)
            if (n != null) toast(n ? `${n} jeu${n > 1 ? 'x' : ''} importé${n > 1 ? 's' : ''}` : 'Aucun nouveau jeu trouvé')
          }}
        >
          <Icon name="refresh" size={16} className={busy ? 'spin' : ''} /> {busy ? 'Import en cours…' : 'Importer maintenant'}
        </button>
      </div>
      <details className="settings-more" style={{ marginTop: 12 }}>
        <summary>En savoir plus</summary>
        <p>Ces jeux se lancent par leur Plateforme et leur Temps de jeu est compté comme pour les autres. Un jeu retiré de la Bibliothèque n'est plus réimporté : il se réactive dans « Dossiers ignorés ».</p>
      </details>
    </>
  )
}

function Updates() {
  const { state, run } = useApp()
  const u = state.update
  const [folder, setFolder] = useState('')
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    void window.api.updatesFolder().then(setFolder)
  }, [state.settings.updatesFolder])

  return (
    <>
      <div className="row between wrap">
        <h2 className="sec" style={{ fontSize: 18 }}>
          Mises à jour
        </h2>
        {u.available ? <span className="pill ok">Version {u.available.version} disponible</span> : <span className="pill" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>À jour</span>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Version installée : <b style={{ color: 'var(--text)' }}>{u.current}</b>
        {u.checkedAt ? ` · vérifiée ${ago(u.checkedAt).toLowerCase()}` : ''}
      </p>
      {u.error && <span className="pill bad">{u.error}</span>}
      {u.available?.notes && (
        <p style={{ margin: 0, whiteSpace: 'pre-line', color: 'var(--soft)' }}>
          <b>Nouveautés :</b> {u.available.notes}
        </p>
      )}
      <div className="row wrap">
        <button
          className="btn"
          disabled={checking}
          onClick={async () => {
            setChecking(true)
            const s = await run(window.api.checkUpdates())
            setChecking(false)
            if (s && !s.available && !s.error) void run(Promise.resolve(), 'AppJeux est à jour')
          }}
        >
          <Icon name="refresh" size={16} className={checking ? 'spin' : ''} /> Vérifier maintenant
        </button>
        {u.available && (
          <button className="btn btn-primary" disabled={!!state.running} onClick={() => run(window.api.installUpdate())}>
            Installer la version {u.available.version} et redémarrer
          </button>
        )}
      </div>
      <details className="settings-more">
        <summary>Options avancées</summary>
        <p>AppJeux vérifie au démarrage puis toutes les 6 heures.</p>
        <label className="field">
          Dossier de publication des mises à jour
          <span className="field-row">
            <input
              className="input mono"
              defaultValue={state.settings.updatesFolder}
              placeholder={folder}
              onBlur={(e) => e.target.value !== state.settings.updatesFolder && run(window.api.updateSettings({ updatesFolder: e.target.value.trim() }))}
            />
            <button className="btn" onClick={() => run(window.api.openFolder(folder))}>
              Ouvrir
            </button>
          </span>
        </label>
      </details>
    </>
  )
}

export function Keys({ compact = false }: { compact?: boolean }) {
  const { state, run } = useApp()
  const s = state.settings
  const [id, setId] = useState(s.igdbClientId)
  const [secret, setSecret] = useState(s.igdbClientSecret)
  const [sgdb, setSgdb] = useState(s.steamGridDbKey)
  const [steamKey, setSteamKey] = useState(s.steamApiKey)
  const [steamId, setSteamId] = useState(s.steamId)
  const [status, setStatus] = useState<{ igdb: boolean | null; steamGridDb: boolean | null; steam: boolean | null } | null>(null)
  const steam = state.steam
  const [busy, setBusy] = useState(false)

  const pill = (v: boolean | null | undefined) =>
    v == null ? <span className="pill" style={{ background: 'var(--panel3)', color: 'var(--muted)' }}>Non renseignée</span> : v ? <span className="pill ok">Connecté</span> : <span className="pill bad">Refusée</span>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!compact && (
        <h2 className="sec" style={{ fontSize: 18 }}>
          Clés API
        </h2>
      )}
      <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
        Facultatives : sans clé, les Fiches viennent de Steam. Ces clés gratuites ajoutent les jeux absents de Steam, de plus beaux visuels et tes jeux Steam non installés.
      </p>
      <div className="key-block">
      <div className="row between">
        <b>IGDB</b>
        <small className="muted grow">Jeux absents de Steam et durées pour finir</small>
        {pill(status?.igdb)}
      </div>
      <details className="settings-more">
        <summary>Comment obtenir les identifiants IGDB</summary>
        <ol style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            Crée une application sur{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), run(window.api.openExternal('https://dev.twitch.tv/console/apps')))}>
              dev.twitch.tv/console/apps
            </a>{' '}
            (catégorie « Application Integration », URL de redirection : http://localhost).
          </li>
          <li>Copie son Client ID, puis génère un Client Secret.</li>
        </ol>
      </details>
      <div className="field-row">
        <label className="field grow">
          Client ID
          <input className="input mono" value={id} onChange={(e) => setId(e.target.value.trim())} />
        </label>
        <label className="field grow">
          Client Secret
          <input className="input mono" type="password" value={secret} onChange={(e) => setSecret(e.target.value.trim())} />
        </label>
      </div>
      </div>
      <div className="key-block">
      <div className="row between">
        <b>SteamGridDB</b>
        <small className="muted grow">Jaquettes, bannières et logos</small>
        {pill(status?.steamGridDb)}
      </div>
      <details className="settings-more">
        <summary>Comment obtenir la clé SteamGridDB</summary>
        <p>
          Connecte-toi sur{' '}
          <a href="#" onClick={(e) => (e.preventDefault(), run(window.api.openExternal('https://www.steamgriddb.com/profile/preferences/api')))}>
            steamgriddb.com › Préférences › API
          </a>{' '}
          et génère une clé.
        </p>
      </details>
      <label className="field">
        Clé API
        <input className="input mono" value={sgdb} onChange={(e) => setSgdb(e.target.value.trim())} />
      </label>
      </div>
      <div className="key-block">
      <div className="row between">
        <b>Steam</b>
        <small className="muted grow">Tous tes jeux, même non installés</small>
        {pill(status?.steam ?? (steam.error ? false : steam.at ? true : undefined))}
      </div>
      <details className="settings-more">
        <summary>Comment obtenir la clé Steam</summary>
        <p>
          Connecte-toi sur{' '}
          <a href="#" onClick={(e) => (e.preventDefault(), run(window.api.openExternal('https://steamcommunity.com/dev/apikey')))}>
            steamcommunity.com/dev/apikey
          </a>{' '}
          (nom de domaine : localhost) et copie la clé. Le compte connecté au client Steam de ce PC est utilisé, sauf si tu indiques un autre SteamID64.
        </p>
      </details>
      <div className="field-row">
        <label className="field grow">
          Clé Steam Web API
          <input className="input mono" type="password" value={steamKey} onChange={(e) => setSteamKey(e.target.value.trim())} />
        </label>
        <label className="field grow">
          SteamID64 (facultatif)
          <input className="input mono" inputMode="numeric" placeholder="Compte de ce PC" value={steamId} onChange={(e) => setSteamId(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      {(steam.error || steam.at) && (
        <span className={steam.error ? 'muted bad-text' : 'muted'} role="status">
          {steam.error ?? `${steam.games.length} jeux Steam possédés, lus ${ago(steam.at!)}`}
        </span>
      )}
      </div>
      <div className="row wrap">
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await run(window.api.updateSettings({ igdbClientId: id, igdbClientSecret: secret, steamGridDbKey: sgdb, steamApiKey: steamKey, steamId }))
            setStatus((await run(window.api.testKeys())) ?? null)
            setBusy(false)
          }}
        >
          {busy ? 'Vérification…' : 'Enregistrer et tester'}
        </button>
      </div>
    </div>
  )
}
