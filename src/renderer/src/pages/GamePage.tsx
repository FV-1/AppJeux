import { useEffect, useState } from 'react'
import { PLATFORM_NAMES, type Game, type RequirementRow, type SecondaryAction, type Trailer, type VisualKind } from '@shared/types'
import { CollectionMenu } from '../components/CollectionMenu'
import { Description } from '../components/Description'
import { PlaytimeChart } from '../components/PlaytimeChart'
import { RequirementsTable } from '../components/FicheParts'
import { HeroVideo, MediaSection } from '../components/Media'
import { SgdbPicker } from '../components/SgdbPicker'
import { useApp } from '../lib/app'
import { ago, displayName, hue, playtime, size } from '../lib/format'
import { Logo, MatchPicker, PlayButton } from '../components/common'
import { Icon } from '../components/Icon'
import { ControllerCompatCard } from '../components/ControllerCompat'
import { NotesCard, TimeToBeatCard } from '../components/FicheExtras'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { confirmAction } from '../components/Dialog'
import { normalizeGenres } from '@shared/genres'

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

type Tab = 'pres' | 'med' | 'cfg' | 'set'
const TABS: [Tab, string][] = [
  ['pres', 'Présentation'],
  ['med', 'Médias'],
  ['cfg', 'Config requise'],
  ['set', 'Réglages']
]

export function GamePage({ id }: { id: string }) {
  const { game, go } = useApp()
  const g = game(id)
  const [tab, setTab] = useState<Tab>('pres')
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
  useEffect(() => setTab('pres'), [id])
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
  return (
    <div>
      <Hero game={g} trailer={trailers?.[0]} />
      <div className="fiche-body">
        <div className="tabs" role="tablist" aria-label="Sections de la Fiche">
          {TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="fade-in" key={tab}>
          {tab === 'pres' && <Presentation game={g} />}
          {tab === 'med' && <Medias game={g} trailers={trailers} />}
          {tab === 'cfg' && <Config game={g} />}
          {tab === 'set' && <Reglages game={g} />}
        </div>
      </div>
    </div>
  )
}

function Hero({ game: g, trailer }: { game: Game; trailer?: Trailer }) {
  const { state, go, run, toast } = useApp()
  const [menu, setMenu] = useState(false)
  const hero = g.fiche?.hero ?? g.fiche?.cover
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  return (
    <section className="fiche-hero" aria-label={displayName(g)} style={{ ['--h' as string]: hue(displayName(g)) }}>
      {hero && <img className="hero-img" src={hero} alt="" style={g.missing ? { filter: 'grayscale(1)' } : undefined} />}
      {!g.missing && !g.fiche?.animated?.hero && <HeroVideo trailer={trailer} />}
      <div className="fade" />
      <button className="btn btn-ghost back" onClick={() => go({ page: 'library' })}>
        <Icon name="back" size={16} /> Bibliothèque
      </button>
      <div className="in">
        <Logo game={g} />
        <div className="row wrap" style={{ gap: 10, position: 'relative' }}>
          <PlayButton game={g} />
          {!g.missing && (
            <button
              className="btn btn-ghost btn-icon"
              style={{ height: 54, borderRadius: 13 }}
              aria-label="Actions secondaires"
              aria-expanded={menu}
              onClick={(e) => {
                e.stopPropagation()
                setMenu(!menu)
              }}
            >
              <Icon name="chevron" />
            </button>
          )}
          <button
            className="btn btn-ghost btn-icon"
            style={{ height: 54, borderRadius: 13, color: g.favorite ? 'var(--heart)' : undefined }}
            aria-label={g.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            aria-pressed={g.favorite}
            onClick={() => run(window.api.updateGame(g.id, { favorite: !g.favorite }))}
          >
            <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill={g.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
            </svg>
          </button>
          <CollectionMenu game={g} />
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
                <b>Ouvrir le Dossier d'installation</b>
              </button>
              {!g.missing && (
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
        <dl className="stats">
          {g.platform && (
            <div className="stat">
              <dt className="label-up">Plateforme</dt>
              <dd style={{ margin: 0 }}>
                <b>{PLATFORM_NAMES[g.platform]}</b>
              </dd>
            </div>
          )}
          <div className="stat">
            <dt className="label-up">Temps de jeu</dt>
            <dd style={{ margin: 0 }}>
              <b>{playtime(g.playtimeSec)}</b>
            </dd>
          </div>
          <div className="stat">
            <dt className="label-up">Dernière session</dt>
            <dd style={{ margin: 0 }}>
              <b>{g.lastPlayedAt ? `${ago(g.lastPlayedAt)} · ${playtime(g.lastSessionSec ?? 0)}` : '—'}</b>
            </dd>
          </div>
          <div className="stat">
            <dt className="label-up">Poids</dt>
            <dd style={{ margin: 0 }}>
              <b>{size(g.sizeBytes)}</b>
            </dd>
          </div>
          {g.missing && (
            <span className="pill bad" style={{ alignSelf: 'center' }}>
              Dossier d'installation introuvable
            </span>
          )}
        </dl>
      </div>
    </section>
  )
}

function Presentation({ game: g }: { game: Game }) {
  const f = g.fiche
  const [picker, setPicker] = useState(false)
  const { run } = useApp()
  const [html, setHtml] = useState<string | undefined>(f?.descriptionHtml)
  useEffect(() => {
    setHtml(g.fiche?.descriptionHtml)
    if (g.fiche?.descriptionHtml) return
    let alive = true
    void window.api.gameDescription(g.id).then((h) => alive && setHtml(h), () => undefined)
    return () => {
      alive = false
    }
  }, [g.id, g.fiche?.descriptionHtml])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
    <div className="split">
      <Description
        summary={f?.summary}
        html={html}
        text={f?.description}
        empty={
          <>
            Aucune présentation pour ce jeu. Associe-lui une Fiche ou écris la tienne dans Réglages.
            <br />
            <button className="btn btn-sm" style={{ marginTop: 14 }} onClick={() => setPicker(true)}>
              <Icon name="search" size={15} /> Chercher une Fiche
            </button>
          </>
        }
      />
      <aside className="card aside">
        {!!f?.developers.length && (
          <div className="item">
            <span className="label-up">Développeur</span>
            <b>{f.developers.join(', ')}</b>
          </div>
        )}
        {!!f?.publishers.length && (
          <div className="item">
            <span className="label-up">Éditeur</span>
            <b>{f.publishers.join(', ')}</b>
          </div>
        )}
        {f?.releaseDate && (
          <div className="item">
            <span className="label-up">Sortie</span>
            <b>{f.releaseDate}</b>
          </div>
        )}
        {(
          [
            ['Genres', normalizeGenres(f?.genres)],
            ['Mode de jeu', f?.modes],
            ['Thèmes', f?.themes]
          ] as const
        ).map(
          ([label, list]) =>
            !!list?.length && (
              <div key={label} className="item">
                <span className="label-up">{label}</span>
                <span className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                  {list.map((x) => (
                    <span key={x} className="tag">
                      {x}
                    </span>
                  ))}
                </span>
              </div>
            )
        )}
        <div className="aside-sep" />
        <TimeToBeatCard game={g} />
        <NotesCard game={g} />
      </aside>
      {picker && (
        <MatchPicker
          title="Chercher une Fiche"
          initial={displayName(g)}
          onClose={() => setPicker(false)}
          onPick={(m) => {
            setPicker(false)
            void run(window.api.rematch(g.id, m), 'Fiche associée')
          }}
        />
      )}
    </div>
    {g.sessions.length > 0 && <PlaytimeChart sessions={g.sessions} />}
    </div>
  )
}

function Medias({ game: g, trailers }: { game: Game; trailers: Trailer[] | null }) {
  const shots = [...(g.fiche?.screenshots ?? [])]
  if (g.fiche?.hero && !shots.includes(g.fiche.hero)) shots.unshift(g.fiche.hero)
  return <MediaSection trailers={trailers ?? []} shots={shots} loading={trailers === null} />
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
      <div className="card" style={{ flex: '1 1 420px', minWidth: 0 }}>
        <h3 className="card-title">Lancement</h3>
        {g.platform && g.launchUri && (
          <span className="pill" style={{ alignSelf: 'flex-start', background: 'var(--accent-soft)', color: 'var(--accent-text)', whiteSpace: 'normal' }}>
            « Jouer » passe par {PLATFORM_NAMES[g.platform]}. Les champs ci-dessous servent aux Actions secondaires.
          </span>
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
        <span className="dim" style={{ fontSize: 12.5 }}>
          Le Temps de jeu est compté tant qu'un programme du Dossier d'installation tourne. À remplir seulement si le jeu se lance depuis un autre dossier.
        </span>
      </div>

      <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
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

        <ControllerCompatCard game={g} />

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
                    {src ? <img src={src} alt="" /> : <span className="dim">Aucun</span>}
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
              Changer la Fiche associée
            </button>
            <button className="btn btn-sm" onClick={() => setEditingFiche(!editingFiche)}>
              {editingFiche ? 'Fermer la saisie' : 'Saisir la Fiche à la main'}
            </button>
          </div>
          {editingFiche && <ManualFiche game={g} />}
        </section>

        <section className="card">
          <div className="item">
            <span className="label-up">Dossier d'installation</span>
            <span className="mono selectable path" style={{ color: g.missing ? 'var(--bad)' : undefined }}>
              <PathText path={g.folder} />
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
                Déplacer le dossier
              </button>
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
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  if (!(await confirmAction({ title: 'Retirer de la bibliothèque', message: `Retirer « ${displayName(g)} » de la bibliothèque ?`, detail: 'Les fichiers du jeu ne sont pas supprimés.', confirm: 'Retirer', tone: 'danger' }))) return
                  await run(window.api.removeGame(g.id), 'Jeu retiré de la bibliothèque')
                  go({ page: 'library' })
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
          title="Changer la Fiche associée"
          initial={displayName(g)}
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
        Enregistrer la Fiche
      </button>
    </form>
  )
}
