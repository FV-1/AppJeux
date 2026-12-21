import { useEffect, useRef, useState } from 'react'
import type { Settings as S } from '@shared/types'
import { useApp } from '../lib/app'
import { ago } from '../lib/format'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'
import { CoverThemePicker } from '../components/CoverTheme'
import { DownloadFolder } from '../components/Downloads'
import { VirusTotalSettings } from '../components/VirusTotal'
import { Controller } from '../components/settings/ControllerSettings'
import { OverlayDisplay, OverlayFps, OverlayItems } from '../components/settings/OverlaySettings'
import { Platforms } from '../components/settings/PlatformSettings'
import { EmulationFolders, EmulationOptions, Emulators } from '../components/settings/EmulationSettings'
import { Updates } from '../components/settings/UpdatesSettings'
import { Keys } from '../components/settings/KeysSettings'
import { BackupSettings, PlaytimeSettings } from '../components/settings/PlaytimeBackup'
import { SavesSettings } from '../components/GameSaves'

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
  ['emulation', 'Émulation', 'gamepad', 'Émulateurs (Eden), dossiers de jeux Nintendo Switch et lancement'],
  ['telechargements', 'Téléchargements', 'download', 'Dossier des jeux téléchargés et vérification VirusTotal'],
  ['apparence', 'Apparence', 'image', 'Couleurs, jaquettes et taille de l’interface'],
  ['manette', 'Manette', 'gamepad', 'Vibrations, sons, sticks et mode manette'],
  ['overlay', 'Overlay', 'list', 'Statistiques et FPS par-dessus le jeu, façon RivaTuner'],
  ['cles', 'Clés API', 'external', 'IGDB, SteamGridDB et Steam pour des fiches plus complètes'],
  ['general', 'Général', 'sliders', 'Démarrage, temps de jeu, cartes à collectionner, sauvegardes, mises à jour et diagnostic']
] as const
type Tab = (typeof TABS)[number][0]

/** Ancienne section (liens depuis le reste de l'appli) → onglet qui la contient. */
const SECTION_TAB: Record<string, Tab> = {
  dossiers: 'bibliotheque', plateformes: 'bibliotheque', ignores: 'bibliotheque',
  emulation: 'emulation', emulateurs: 'emulation',
  telechargements: 'telechargements', virustotal: 'telechargements',
  apparence: 'apparence', manette: 'manette', cles: 'cles',
  comportement: 'general', tempsdejeu: 'general', cartes: 'general', sauvegardes: 'general', parties: 'general', overlay: 'overlay', fps: 'overlay', maj: 'general', developpeur: 'general'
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
      <div className="page-head">
        <h1>Paramètres</h1>
      </div>
      <div className="settings">
        <nav className="settings-nav" aria-label="Sections des paramètres">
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
            <h2 className="card-title">
              Dossiers de bibliothèque
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Chaque sous-dossier est proposé comme un jeu à valider.
            </p>
            <div>
              {s.libraryFolders.map((f) => {
                const count = state.games.filter((g) => !g.emulation && g.folder.toLowerCase().startsWith(f.path.toLowerCase().replace(/\\?$/, '\\'))).length
                return (
                  <div key={f.path} className="folder-row">
                    <span className="folder-ico">
                      <Icon name="folder" />
                    </span>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span className="mono selectable">{f.path}</span>
                      <span className="dim" style={{ fontSize: 13 }}>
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
            <h2 className="card-title" style={{ marginBottom: 10 }}>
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
                    // Fichier de jeu émulé retiré : il revient au prochain Scan des jeux émulés.
                    if (/\.(nsp|xci)$/i.test(p)) void run(window.api.emuScan())
                    else void run(window.api.scan())
                  }}
                >
                  Réactiver
                </button>
              </div>
            ))}
          </section>

          {/* ---------- Émulation ---------- */}
          <section className="card" data-tab="emulation" ref={(e) => void (refs.current.emulation = e)} style={{ gap: 0 }}>
            <Emulators />
          </section>
          <section className="card" data-tab="emulation" style={{ gap: 0 }}>
            <EmulationFolders />
          </section>
          <section className="card" data-tab="emulation" style={{ gap: 0 }}>
            <EmulationOptions />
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
            <h2 className="card-title" style={{ marginBottom: 6 }}>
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
            <div className="check-row" style={{ cursor: 'default' }}>
              <span>
                Ambiance aux couleurs du jeu
                <small>Le fond de l'Accueil et des fiches prend la couleur de la jaquette, comme sur PS5.</small>
              </span>
              <Select
                ariaLabel="Ambiance aux couleurs du jeu"
                width={180}
                value={s.ambiance ?? 'light'}
                onChange={(v) => set({ ambiance: v })}
                options={[
                  { value: 'off', label: 'Désactivée' },
                  { value: 'light', label: 'Légère' },
                  { value: 'strong', label: 'Marquée' }
                ]}
              />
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
            <label className="check-row">
              <span>
                Mode lampe torche sur les jeux d'horreur
                <small>La fiche d'un jeu d'horreur est dans le noir : ta souris est la lampe. « Allumer la lumière » l'éclaire jusqu'à la prochaine visite.</small>
              </span>
              <input type="checkbox" className="toggle" checked={s.horrorTorch !== false} onChange={(e) => set({ horrorTorch: e.target.checked })} />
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
            <h2 className="card-title" style={{ marginBottom: 6 }}>
              Comportement
            </h2>
            {(
              [
                ['autoStart', 'Démarrer avec Windows'],
                ['scanOnStart', 'Scanner les dossiers de bibliothèque au démarrage'],
                ['minimizeToTray', "Réduire AppJeux au lancement d'un jeu"],
                ['launchTransition', 'Animation plein écran au lancement des jeux'],
                ['restoreAfterSession', 'Réafficher AppJeux à la fin de la partie']
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="check-row">
                {label}
                <input type="checkbox" className="toggle" checked={s[k]} onChange={(e) => set({ [k]: e.target.checked })} />
              </label>
            ))}
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.tempsdejeu = e)} style={{ gap: 0 }}>
            <PlaytimeSettings />
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.cartes = e)} style={{ gap: 0 }}>
            <h2 className="card-title" style={{ marginBottom: 6 }}>
              Cartes à collectionner
            </h2>
            <label className="check-row">
              <span>
                Cartes à collectionner
                <small>Un booster par heure de jeu, un par jour, et pour chaque jeu ajouté ou terminé. Désactivées, l'onglet disparaît mais ta collection est gardée.</small>
              </span>
              <input type="checkbox" className="toggle" checked={s.cardsEnabled !== false} onChange={(e) => set({ cardsEnabled: e.target.checked })} />
            </label>
            <label className="check-row">
              <span>
                Sons de l'ouverture des boosters
                <small>Déchirure, retournement et révélation selon la rareté. La manette vibre aussi en mode manette, si ses vibrations sont activées.</small>
              </span>
              <input type="checkbox" className="toggle" checked={s.cardsSounds !== false} onChange={(e) => set({ cardsSounds: e.target.checked })} />
            </label>
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.sauvegardes = e)} style={{ gap: 0 }}>
            <BackupSettings />
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.parties = e)} style={{ gap: 0 }}>
            <SavesSettings />
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.maj = e)}>
            <Updates />
          </section>

          <section className="card" data-tab="general" ref={(e) => void (refs.current.developpeur = e)} style={{ gap: 0 }}>
            <h2 className="card-title" style={{ marginBottom: 6 }}>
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
