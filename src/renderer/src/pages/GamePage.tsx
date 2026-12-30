import { formatReleaseDate } from '@shared/dates'
import { useEffect, useRef, useState } from 'react'
import { EmulationCard } from '../components/EmulationCard'
import { PLATFORM_NAMES, type AchievementsResult, type Game, type RequirementRow, type SecondaryAction, type Trailer, type VisualKind } from '@shared/types'
import { CollectionMenu } from '../components/CollectionMenu'
import { Description } from '../components/Description'
import { PlaytimeChart } from '../components/PlaytimeChart'
import { GameCards } from '../components/GameCards'
import { LEVEL_TEXT, RequirementsTable, usePcVerdict } from '../components/FicheParts'
import { HeroVideo, MediaSection } from '../components/Media'
import { SgdbPicker } from '../components/SgdbPicker'
import { useApp } from '../lib/app'
import { useAmbiance } from '../lib/ambiance'
import { ago, displayName, hue, playtime, size, sourceName } from '../lib/format'
import { Logo, MatchPicker, PlayButton } from '../components/common'
import { Icon, type IconName } from '../components/Icon'
import { Drawer } from '../components/Drawer'
import { ControllerCompatCard } from '../components/ControllerCompat'
import { NotesCard, TimeToBeatCard } from '../components/FicheExtras'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { finishTotal, remaining } from '../lib/finish'
import { removeWithUndo } from '../lib/remove'
import { RatingStars, StatusPicker } from '../components/GameStatus'
import { useDescription } from '../lib/description'
import { confirmAction } from '../components/Dialog'
import { normalizeGenres } from '@shared/genres'
import { GameDownloadProgress } from '../components/GameDownloadProgress'
import { GameSavesTab } from '../components/GameSaves'
import { GameAchievements } from '../components/GameAchievements'
import { Torch } from '../components/Torch'
import { ValorantMatches } from '../components/ValorantMatches'

/** Chemin Windows qui ne se coupe qu'après un « \ » quand il passe à la ligne. */
function PathText({ path }: { path: string }) {
  const parts = path.split(/(?<=[\\/])/)
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <wbr />}
        </span>
      ))}
    </>
  )
}

const VISUALS: [VisualKind, string][] = [
  ['cover', 'Jaquette'],
  ['hero', 'Bannière'],
  ['logo', 'Logo']
]

type Tab = 'pres' | 'med'
const TABS: [Tab, string][] = [
  ['pres', 'Présentation'],
  ['med', 'Médias']
]
/** Sections d'outils : une icône à droite des onglets, ouverte dans un panneau par-dessus la fiche. */
type Panel = 'cfg' | 'ach' | 'sav' | 'set'
const PANELS: [Panel, string, IconName][] = [
  ['cfg', 'Config requise', 'monitor'],
  ['ach', 'Succès', 'trophy'],
  ['sav', 'Sauvegardes', 'save'],
  ['set', 'Réglages', 'settings']
]

export function GamePage({ id }: { id: string }) {
  const { game, go, run } = useApp()
  const g = game(id)
  useAmbiance(g && !g.missing ? g.id : undefined)
  const [tab, setTab] = useState<Tab>('pres')
  const [panel, setPanel] = useState<Panel | null>(null)
  const [trailers, setTrailers] = useState<Trailer[] | null>(null)
  useEffect(() => {
    setTrailers(null)
    // Réponse arrivée après un changement de jeu : ignorée (sinon la bande-annonce de l'ancien jeu s'afficherait).
    let alive = true
    window.api.gameTrailers(id).then(
      (t) => alive && setTrailers(t),
      () => alive && setTrailers([])
    )
    return () => {
      alive = false
    }
  }, [id])
  useEffect(() => {
    setTab('pres')
    setPanel(null)
    setAch(null)
  }, [id])
  // Succès : l'icône n'apparaît que si le jeu peut les suivre ; relus quand le suivi change ou sur « Actualiser ».
  const [ach, setAch] = useState<AchievementsResult | null>(null)
  const [achRound, setAchRound] = useState(0)
  const forceAch = useRef(false)
  const tracked = g?.achievementsTracked
  useEffect(() => {
    let alive = true
    const force = forceAch.current
    forceAch.current = false
    window.api.gameAchievements(id, force).then(
      (r) => alive && setAch(r),
      () => alive && setAch({ source: null })
    )
    return () => {
      alive = false
    }
  }, [id, tracked, achRound])
  // Raccourci F : ajouter ou retirer des favoris (hors champ de saisie).
  const favorite = g?.favorite
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f' || e.ctrlKey || e.altKey || e.metaKey) return
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.overlay, .bp, .drawer-back')) return
      void run(window.api.updateGame(id, { favorite: !favorite }), favorite ? 'Retiré des favoris' : 'Ajouté aux favoris')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, favorite, run])
  if (!g)
    return (
      <div className="page">
        <div className="empty">
          <strong>Ce jeu n'est plus dans la bibliothèque</strong>
          <button className="btn" onClick={() => go({ page: 'library' })}>
            Retour à la bibliothèque
          </button>
        </div>
      </div>
    )
  const mediaCount = shotsOf(g).length + (trailers?.length ?? 0)
  return (
    <div className="fiche-page">
      <Torch game={g} />
      <Hero game={g} trailer={trailers?.[0]} />
      <div className="fiche-body">
        <GameDownloadProgress title={g.emulation ? `${displayName(g)} · Nintendo Switch` : displayName(g)} aliases={g.fiche?.title ? [g.emulation ? `${g.fiche.title} · Nintendo Switch` : g.fiche.title] : []} gameId={g.id} />
        <div className="fiche-nav">
          <div className="tabs" role="tablist" aria-label="Sections de la fiche">
            {TABS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
                {label}
                {k === 'med' && mediaCount > 0 && <small>{mediaCount}</small>}
              </button>
            ))}
          </div>
          <div className="fiche-tools">
            {PANELS.filter(([k]) => !(k === 'cfg' && g.emulation) && !(k === 'ach' && !ach?.source)).map(([k, label, icon]) => {
              const count = k === 'ach' && ach?.data ? `${ach.data.unlocked}${ach.data.total ? ` / ${ach.data.total}` : ''}` : ''
              return (
                <button key={k} className={'btn btn-icon fiche-tool' + (count ? ' has-count' : '') + (panel === k ? ' on' : '')} aria-label={count ? `${label} : ${count}` : label} title={label} aria-haspopup="dialog" aria-expanded={panel === k} onClick={() => setPanel(k)}>
                  <Icon name={icon} size={18} />
                  {count && <small>{count}</small>}
                </button>
              )
            })}
            {!g.missing && (
              <button className="btn btn-icon fiche-tool" aria-label={g.emulation ? 'Ouvrir le dossier du jeu' : "Ouvrir le dossier d'installation"} title={g.emulation ? 'Dossier du jeu' : "Dossier d'installation"} onClick={() => run(window.api.openFolder(g.folder))}>
                <Icon name="folder" size={18} />
              </button>
            )}
          </div>
        </div>
        <div className="fade-in" key={tab}>
          {tab === 'pres' && <Presentation game={g} />}
          {tab === 'med' && <Medias game={g} trailers={trailers} />}
        </div>
        {panel && (
          <Drawer title={PANELS.find(([k]) => k === panel)![1]} wide={panel === 'cfg'} onClose={() => setPanel(null)}>
            {panel === 'cfg' && <Config game={g} />}
            {panel === 'ach' && ach && (
              <GameAchievements
                game={g}
                result={ach}
                onRefresh={() => {
                  forceAch.current = true
                  setAchRound((n) => n + 1)
                }}
              />
            )}
            {panel === 'sav' && <GameSavesTab game={g} />}
            {panel === 'set' && <Reglages game={g} />}
          </Drawer>
        )}
      </div>
    </div>
  )
}

function Hero({ game: g, trailer }: { game: Game; trailer?: Trailer }) {
  const { state, go, back, previous, run, toast } = useApp()
  // Retour à la vue exacte d'où l'on vient (Collection, recherche, filtres) si c'était la Bibliothèque.
  const fromLibrary = previous?.page === 'library' ? previous : undefined
  const backLabel = (fromLibrary?.collectionId && state.collections.find((c) => c.id === fromLibrary.collectionId)?.name) || 'Bibliothèque'
  const [menu, setMenu] = useState(false)
  const hero = g.fiche?.hero ?? g.fiche?.cover
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  return (
    <section className="fiche-hero cine" aria-label={displayName(g)} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {hero && <img decoding="async" className="hero-img" src={hero} alt="" style={g.missing ? { filter: 'grayscale(1)' } : undefined} />}
      {!g.missing && !g.fiche?.animated?.hero && <HeroVideo trailer={trailer} />}
      <div className="fade" />
      <button className="btn hero-pill back" onClick={() => (fromLibrary ? back() : go({ page: 'library' }))}>
        <Icon name="back" size={16} /> {backLabel}
      </button>
      <div className="in">
        <div className="hero-main">
          <Logo game={g} />
          <HeroMeta game={g} />
          <div className="hero-launch">
            <PlayButton game={g} />
            <div className="hero-tools">
              {!g.missing && (
                <button
                  className="btn hero-tool"
                  aria-label="Actions secondaires"
                  title="Autres lancements"
                  aria-expanded={menu}
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenu(!menu)
                  }}
                >
                  <Icon name="chevron" size={19} className={menu ? 'flip' : ''} />
                </button>
              )}
              <button
                className={'btn hero-tool' + (g.favorite ? ' fav-on' : '')}
                aria-label={g.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                title={g.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                aria-pressed={g.favorite}
                onClick={() => run(window.api.updateGame(g.id, { favorite: !g.favorite }))}
              >
                <svg className="ic" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill={g.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                  <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
                </svg>
              </button>
              <CollectionMenu game={g} compact />
            </div>
            {menu && (
              <div className="menu" role="menu">
                {g.actions.map((a) => (
                  <button key={a.id} role="menuitem" onClick={() => run(window.api.launch(g.id, a.id), `${a.label} lancé`)}>
                    <b>{a.label}</b>
                    <span className="mono">
                      {a.exe} {a.args}
                    </span>
                  </button>
                ))}
                {g.actions.length > 0 && <hr />}
                <button role="menuitem" onClick={() => run(window.api.openFolder(g.folder))}>
                  <b>{g.emulation ? 'Ouvrir le dossier du jeu' : "Ouvrir le dossier d'installation"}</b>
                </button>
                {g.emulation && (
                  <button role="menuitem" onClick={() => go({ page: 'settings', section: 'emulation' })}>
                    <b>Configurer l’émulateur</b>
                  </button>
                )}
                {!g.missing && !g.emulation && (
                  <button
                    role="menuitem"
                    className="danger"
                    disabled={state.running?.gameId === g.id}
                    onClick={async () => {
                      setMenu(false)
                      if (!(await confirmAction({ ...uninstallPrompt(g), confirm: 'Désinstaller', tone: 'danger' }))) return
                      const r = await run(uninstallGame(g))
                      if (r) toast(r.text, r.error)
                    }}
                  >
                    <b>Désinstaller…</b>
                  </button>
                )}
              </div>
            )}
          </div>
          {g.missing ? (
            <span className="pill bad" style={{ alignSelf: 'flex-start' }}>
              {g.emulation ? 'Fichier du jeu introuvable' : "Dossier d'installation introuvable"}
            </span>
          ) : (
            <HeroLast game={g} />
          )}
        </div>
        <HeroProgress game={g} />
      </div>
    </section>
  )
}

/** Développeur, sortie et genres, sous le logo. */
function HeroMeta({ game: g }: { game: Game }) {
  const f = g.fiche
  const parts = [f?.developers[0], formatReleaseDate(f?.releaseDate), normalizeGenres(f?.genres).slice(0, 2).join(', ')].filter(Boolean)
  if (!parts.length) return null
  return (
    <div className="hero-meta">
      {parts.map((p, i) => (
        <span key={i} className="row" style={{ gap: 10 }}>
          {i > 0 && <span className="sep" aria-hidden="true" />}
          {p}
        </span>
      ))}
    </div>
  )
}

/** Sous les boutons : dernière session et Verdict de compatibilité, en simple texte ; en couleur seulement si le PC est en dessous du minimum. */
function HeroLast({ game: g }: { game: Game }) {
  const v = usePcVerdict(g.fiche?.requirements, { drive: g.folder, installed: true })
  const verdict = v && v.level !== 'unknown' ? LEVEL_TEXT[v.level] : undefined
  if (!g.lastPlayedAt && !verdict) return null
  return (
    <span className="hero-last">
      {g.lastPlayedAt && (
        <span>
          Dernière session <b>{ago(g.lastPlayedAt).toLowerCase()}</b> · {playtime(g.lastSessionSec ?? 0)}
        </span>
      )}
      {verdict && (
        <span className={'hero-verdict' + (v?.level === 'below' ? ' bad' : '')} title={verdict.label}>
          {v?.level === 'below' && `${verdict.icon} `}Ton PC : {verdict.short.toLowerCase()}
        </span>
      )}
    </span>
  )
}

/** Panneau de la bannière : Temps de jeu et avancement vers la durée moyenne, Plateforme et Poids. */
function HeroProgress({ game: g }: { game: Game }) {
  const total = finishTotal(g)
  const left = remaining(g)
  return (
    <aside className="hero-progress" aria-label="Progression">
      <span className="label-up">Temps de jeu</span>
      <div className="row" style={{ gap: 10, alignItems: 'baseline' }}>
        <span className="hero-big">{playtime(g.playtimeSec)}</span>
        {!!total && !!g.playtimeSec && <span className="muted" style={{ fontSize: 13 }}>sur ≈ {playtime(total)}</span>}
      </div>
      {/* Jeu Steam joué aussi hors AppJeux : le total vient de Steam. */}
      {g.steamPlaytimeSec != null && (
        <span className="muted" style={{ fontSize: 13 }}>
          {g.appPlaytimeSec != null
            ? `Relevé par Steam · ${playtime(g.appPlaytimeSec)} via AppJeux`
            : `Steam : ${playtime(g.steamPlaytimeSec)}`}
        </span>
      )}
      {!!total && (
        <>
          <div className="bar" title={`${playtime(g.playtimeSec)} sur ≈ ${playtime(total)}`}>
            <i style={{ width: `${g.finished ? 100 : Math.min(100, (g.playtimeSec / total) * 100)}%` }} />
          </div>
          <span className="hero-progress-text">
            {g.finished
              ? '✓ Terminé'
              : !g.playtimeSec
                ? `Compte ≈ ${playtime(total)} pour le finir`
                : left && left > 1800
                  ? `Encore ≈ ${playtime(left)} pour le finir`
                  : 'Durée moyenne atteinte'}
          </span>
        </>
      )}
      <hr />
      <StatusPicker game={g} compact />
      <RatingStars game={g} />
      <hr />
      <dl>
        <div>
          <dt>Plateforme</dt>
          <dd>{sourceName(g)}</dd>
        </div>
        {g.emulation?.version && (
          <div>
            <dt>Version</dt>
            <dd>{g.emulation.version}</dd>
          </div>
        )}
        <div>
          <dt>Poids</dt>
          <dd>{size(g.sizeBytes)}</dd>
        </div>
      </dl>
    </aside>
  )
}

/** Captures de la Fiche, la bannière en tête si elle n'y figure pas. */
function shotsOf(g: Game): string[] {
  const shots = [...(g.fiche?.screenshots ?? [])]
  if (g.fiche?.hero && !shots.includes(g.fiche.hero)) shots.unshift(g.fiche.hero)
  return shots
}

function Presentation({ game: g }: { game: Game }) {
  const f = g.fiche
  const [picker, setPicker] = useState(false)
  const { run } = useApp()
  const desc = useDescription(g)
  const tags = [...normalizeGenres(f?.genres), ...(f?.themes ?? [])]
  return (
    <div className="split">
      <div className="fiche-main">
        <Description
          summary={f?.summary}
          html={desc.html}
          text={desc.text}
          footnote={
            f?.descriptionSource === 'wikipedia' && f.descriptionUrl ? (
              <>
                Présentation tirée de{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), run(window.api.openExternal(f.descriptionUrl!)))}>
                  Wikipédia
                </a>{' '}
                (licence CC BY-SA)
              </>
            ) : undefined
          }
            empty={
            <>
              Aucune présentation pour ce jeu. Associe-lui une fiche ou écris la tienne dans Réglages.
              <br />
              <button className="btn btn-sm" style={{ marginTop: 14 }} onClick={() => setPicker(true)}>
                <Icon name="search" size={15} /> Chercher une fiche
              </button>
            </>
          }
        />
        {g.sessions.length > 0 && <PlaytimeChart sessions={g.sessions} />}
        {g.valorantMatches && <ValorantMatches matches={g.valorantMatches} />}
        <GameCards game={g} />
      </div>
      <aside className="fiche-aside">
        {(!!f?.developers.length || !!f?.publishers.length || f?.releaseDate || !!f?.modes?.length || tags.length > 0) && (
          <section className="card">
            <dl className="info-list">
              {!!f?.developers.length && (
                <>
                  <dt>Développeur</dt>
                  <dd>{f.developers.join(', ')}</dd>
                </>
              )}
              {!!f?.publishers.length && (
                <>
                  <dt>Éditeur</dt>
                  <dd>{f.publishers.join(', ')}</dd>
                </>
              )}
              {f?.releaseDate && (
                <>
                  <dt>Sortie</dt>
                  <dd>{formatReleaseDate(f.releaseDate)}</dd>
                </>
              )}
              {!!f?.modes?.length && (
                <>
                  <dt>Mode de jeu</dt>
                  <dd>{f.modes.join(' · ')}</dd>
                </>
              )}
            </dl>
            {tags.length > 0 && (
              <div className="row wrap" style={{ gap: 6 }}>
                {tags.map((x) => (
                  <span key={x} className="tag">
                    {x}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}
        <section className="card">
          <TimeToBeatCard game={g} progress={false} />
        </section>
        <NotesCard game={g} />
      </aside>
      {picker && (
        <MatchPicker
          title="Chercher une fiche"
          initial={displayName(g)}
          gameId={g.id}
          onClose={() => setPicker(false)}
          onPick={(m) => {
            setPicker(false)
            void run(window.api.rematch(g.id, m), 'Fiche associée')
          }}
        />
      )}
    </div>
  )
}

function Medias({ game: g, trailers }: { game: Game; trailers: Trailer[] | null }) {
  return <MediaSection trailers={trailers ?? []} shots={shotsOf(g)} loading={trailers === null} />
}

function Config({ game: g }: { game: Game }) {
  const req = g.fiche?.requirements
  if (!req)
    return (
      <div className="empty">
        <Icon name="warn" size={22} />
        <strong>Config requise non disponible</strong>
        <span>{g.fiche?.steamAppId ? "Steam ne la fournit pas pour ce jeu." : "Ce jeu n'est pas sur Steam."} Tu peux la saisir dans Réglages.</span>
      </div>
    )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <RequirementsTable req={req} drive={g.folder} installed />
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        Poids réel sur disque : <b style={{ color: 'var(--text)' }}>{size(g.sizeBytes)}</b>. Le jeu est déjà installé : l’espace disque n’est pas évalué.
      </p>
    </div>
  )
}

function rowsToText(rows: RequirementRow[] = []): string {
  return rows.map((r) => `${r.label} : ${r.value}`).join('\n')
}

function textToRows(text: string): RequirementRow[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':')
      return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: 'Note', value: l }
    })
}

function Reglages({ game: g }: { game: Game }) {
  const { state, run, go, toast } = useApp()
  const save = (patch: Parameters<typeof window.api.updateGame>[1]) => run(window.api.updateGame(g.id, patch))
  const [picker, setPicker] = useState(false)
  const [sgdb, setSgdb] = useState<VisualKind | null>(null)
  const [editingFiche, setEditingFiche] = useState(false)

  const updateAction = (id: string, patch: Partial<SecondaryAction>) =>
    save({ actions: g.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) })

  return (
    <div className="split" style={{ gap: 20 }}>
      {g.emulation ? (
        <EmulationCard game={g} />
      ) : (
      <div className="card" style={{ flex: '1 1 420px', minWidth: 0 }}>
        <h3 className="card-title">Lancement</h3>
        {g.platform && g.launchUri && (
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            « Jouer » passe par {PLATFORM_NAMES[g.platform]}. Les champs ci-dessous servent aux actions secondaires.
          </p>
        )}
        <label className="field">
          Exécutable principal
          <span className="field-row">
            <input className="input mono" defaultValue={g.exe} key={g.exe} onBlur={(e) => e.target.value !== g.exe && save({ exe: e.target.value })} />
            <button
              className="btn"
              onClick={async () => {
                const f = await run(window.api.pickFile('exe', g.folder))
                if (f) save({ exe: f.toLowerCase().startsWith(g.folder.toLowerCase() + '\\') ? f.slice(g.folder.length + 1) : f })
              }}
            >
              Parcourir
            </button>
          </span>
        </label>
        <label className="field">
          Arguments de lancement
          {/* key : le champ se remet à jour quand la valeur change ailleurs (champs non contrôlés). */}
          <input className="input mono" placeholder="ex. -skipintro" defaultValue={g.args} key={g.args} onBlur={(e) => e.target.value !== g.args && save({ args: e.target.value })} />
        </label>
        <label className="field">
          Dossier de travail
          <input className="input mono" placeholder="Par défaut : dossier de l'exécutable" defaultValue={g.cwd} key={g.cwd} onBlur={(e) => e.target.value !== g.cwd && save({ cwd: e.target.value })} />
        </label>
        <label className="check-row">
          <span>
            Lancer en administrateur
            <small>Windows te demandera une confirmation à chaque lancement.</small>
          </span>
          <input type="checkbox" className="toggle" checked={g.runAsAdmin} onChange={(e) => save({ runAsAdmin: e.target.checked })} />
        </label>
        <label className="field" style={{ paddingTop: 6 }}>
          Processus à surveiller (secours)
          <input
            className="input mono"
            placeholder="Détection automatique"
            defaultValue={g.watchProcess}
            key={g.watchProcess}
            onBlur={(e) => e.target.value !== g.watchProcess && save({ watchProcess: e.target.value })}
          />
        </label>
        <span className="dim" style={{ fontSize: 13 }}>
          Le temps de jeu est compté tant qu'un programme du dossier d'installation tourne. À remplir seulement si le jeu se lance depuis un autre dossier.
        </span>
      </div>
      )}

      <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
        {!g.emulation && (
        <section className="card">
          <div className="row between">
            <h3 className="card-title">Actions secondaires</h3>
            <button
              className="btn btn-sm"
              onClick={() => save({ actions: [...g.actions, { id: crypto.randomUUID(), label: 'Configurer', exe: g.exe, args: '' }] })}
            >
              <Icon name="plus" size={15} /> Ajouter
            </button>
          </div>
          {!g.actions.length && <span className="muted">Par exemple « Configurer » ou « Mode DX11 », avec leur propre exécutable et arguments.</span>}
          {g.actions.map((a) => (
            <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12, borderTop: '1px solid #1c202b' }}>
              <div className="field-row">
                <input className="input" aria-label="Nom de l'action" defaultValue={a.label} onBlur={(e) => updateAction(a.id, { label: e.target.value })} />
                <button className="btn btn-danger" aria-label="Supprimer l'action" onClick={() => save({ actions: g.actions.filter((x) => x.id !== a.id) })}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
              <div className="field-row">
                <input className="input mono" aria-label="Exécutable" defaultValue={a.exe} onBlur={(e) => updateAction(a.id, { exe: e.target.value })} />
                <input className="input mono" aria-label="Arguments" placeholder="Arguments" defaultValue={a.args} onBlur={(e) => updateAction(a.id, { args: e.target.value })} />
              </div>
            </div>
          ))}
        </section>
        )}

        {/* Jeu émulé : la manette se règle dans l'émulateur (pas de DS4Windows ni de Steam Input). */}
        {!g.emulation && <ControllerCompatCard game={g} />}

        <section className="card">
          <h3 className="card-title">Fiche et visuels</h3>
          <label className="field">
            Nom affiché
            {/* key : après un changement de Fiche, le champ montre le nouveau titre (sinon le simple passage dans
                le champ enregistrerait l'ancien comme nom personnalisé). */}
            <input className="input" defaultValue={displayName(g)} key={displayName(g)} onBlur={(e) => e.target.value !== displayName(g) && save({ customName: e.target.value || undefined })} />
          </label>
          <div className="visuals">
            {VISUALS.map(([kind, label]) => {
              const src = g.fiche?.[kind]
              return (
                <div key={kind} className={'visual k-' + kind}>
                  <button className="visual-preview" onClick={() => setSgdb(kind)} aria-label={`Choisir ${label.toLowerCase()} sur SteamGridDB`}>
                    {src ? <img decoding="async" src={src} alt="" /> : <span className="dim">Aucun</span>}
                  </button>
                  <span className="visual-label">{label}</span>
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn btn-sm grow" title="Choisir sur SteamGridDB" onClick={() => setSgdb(kind)}>
                      Choisir
                    </button>
                    <button
                      className="btn btn-sm"
                      aria-label={`${label} depuis un fichier`}
                      title="Depuis un fichier du PC"
                      onClick={async () => {
                        const f = await run(window.api.pickFile('image'))
                        if (f) await run(window.api.setCustomImage(g.id, kind, f), `${label} remplacé${kind === 'logo' ? '' : 'e'}`)
                      }}
                    >
                      <Icon name="folder" size={15} />
                    </button>
                  </span>
                </div>
              )
            })}
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn btn-sm" onClick={() => setPicker(true)}>
              Changer la fiche associée
            </button>
            <button className="btn btn-sm" onClick={() => setEditingFiche(!editingFiche)}>
              {editingFiche ? 'Fermer la saisie' : 'Saisir la fiche à la main'}
            </button>
          </div>
          {editingFiche && <ManualFiche game={g} />}
        </section>

        <section className="card">
          <div className="item">
            <span className="label-up">{g.emulation ? 'Fichier du jeu' : "Dossier d'installation"}</span>
            <span className="mono selectable path" style={{ color: g.missing ? 'var(--bad)' : undefined }}>
              <PathText path={g.emulation?.file ?? g.folder} />
            </span>
          </div>
          <div className="row between wrap">
            <span>
              <b>Poids</b> <span className="muted">{size(g.sizeBytes)}</span>
            </span>
            <span className="row wrap" style={{ gap: 8 }}>
              <button className="btn btn-sm" onClick={() => run(window.api.recomputeSize(g.id), 'Poids recalculé')}>
                <Icon name="refresh" size={15} /> Recalculer
              </button>
              <button className="btn btn-sm" onClick={() => run(window.api.relocateGame(g.id))}>
                {g.emulation ? 'Changer de fichier' : 'Déplacer le dossier'}
              </button>
              {!g.emulation && (
              <button
                className="btn btn-sm btn-danger"
                disabled={g.missing || state.running?.gameId === g.id}
                onClick={async () => {
                  if (!(await confirmAction({ ...uninstallPrompt(g), confirm: 'Désinstaller', tone: 'danger' }))) return
                  const r = await run(uninstallGame(g))
                  if (r) toast(r.text, r.error)
                }}
              >
                <Icon name="trash" size={15} /> Désinstaller…
              </button>
              )}
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  const detail = g.emulation ? 'Le fichier du jeu (NSP / XCI) n’est pas supprimé, et il ne sera plus réimporté par le scan.' : 'Les fichiers du jeu ne sont pas supprimés.'
                  if (!(await confirmAction({ title: 'Retirer de la bibliothèque', message: `Retirer « ${displayName(g)} » de la bibliothèque ?`, detail, confirm: 'Retirer', tone: 'danger' }))) return
                  if (await removeWithUndo([g.id], run, toast)) go({ page: 'library' })
                }}
              >
                Retirer de la bibliothèque
              </button>
            </span>
          </div>
        </section>
      </div>

      {sgdb && <SgdbPicker game={g} initialKind={sgdb} onClose={() => setSgdb(null)} />}
      {picker && (
        <MatchPicker
          title="Changer la fiche associée"
          initial={displayName(g)}
          gameId={g.id}
          onClose={() => setPicker(false)}
          onPick={(m) => {
            setPicker(false)
            void run(window.api.rematch(g.id, m), 'Fiche mise à jour')
          }}
        />
      )}
    </div>
  )
}

function ManualFiche({ game: g }: { game: Game }) {
  const { run } = useApp()
  const f = g.fiche
  const [summary, setSummary] = useState(f?.summary ?? '')
  const [genres, setGenres] = useState(f?.genres.join(', ') ?? '')
  const [dev, setDev] = useState(f?.developers.join(', ') ?? '')
  const [date, setDate] = useState(f?.releaseDate ?? '')
  const [min, setMin] = useState(rowsToText(f?.requirements?.minimum))
  const [rec, setRec] = useState(rowsToText(f?.requirements?.recommended))
  const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
  return (
    <form
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      onSubmit={(e) => {
        e.preventDefault()
        const minimum = textToRows(min)
        const recommended = textToRows(rec)
        void run(
          window.api.updateGame(g.id, {
            fiche: {
              summary,
              genres: list(genres),
              developers: list(dev),
              releaseDate: date || undefined,
              requirements: minimum.length || recommended.length ? { minimum, recommended } : undefined
            }
          }),
          'Fiche enregistrée'
        )
      }}
    >
      <label className="field">
        Présentation
        <textarea className="input" value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <div className="field-row">
        <label className="field grow">
          Genres (séparés par des virgules)
          <input className="input" value={genres} onChange={(e) => setGenres(e.target.value)} />
        </label>
        <label className="field grow">
          Développeur
          <input className="input" value={dev} onChange={(e) => setDev(e.target.value)} />
        </label>
        <label className="field" style={{ width: 130 }}>
          Sortie
          <input className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <div className="field-row">
        <label className="field grow">
          Config minimale (une ligne « Libellé : valeur »)
          <textarea className="input mono" placeholder={'Processeur : Intel Core i5\nMémoire vive : 8 Go'} value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label className="field grow">
          Config recommandée
          <textarea className="input mono" value={rec} onChange={(e) => setRec(e.target.value)} />
        </label>
      </div>
      <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
        Enregistrer la fiche
      </button>
    </form>
  )
}
