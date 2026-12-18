import { useState } from 'react'
import type { Candidate, MatchResult } from '@shared/types'
import { useApp } from '../lib/app'
import { size } from '../lib/format'
import { Cover, MatchPicker } from '../components/common'
import { Icon } from '../components/Icon'
import { Select } from '../components/Select'

const SURE = 90

export function Validate() {
  const { state, run } = useApp()
  const list = state.candidates
  const sure = list.filter((c) => c.match && c.confidence >= SURE)
  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <h1>À valider</h1>
          <div className="sub">
            {list.length
              ? `${list.length} jeu${list.length > 1 ? 'x' : ''} candidat${list.length > 1 ? 's' : ''} trouvé${list.length > 1 ? 's' : ''} dans tes dossiers de bibliothèque`
              : 'Aucun Jeu candidat en attente'}
          </div>
        </div>
        <div className="row wrap">
          <button
            className="btn"
            disabled={!sure.length}
            onClick={async () => {
              for (const c of sure) await run(window.api.acceptCandidate(c.id, c.exes[0], c.match))
            }}
          >
            <Icon name="check" size={16} /> Valider tous les « Sûr »{sure.length ? ` (${sure.length})` : ''}
          </button>
          <button className="btn" disabled={state.scanning} onClick={() => run(window.api.scan())}>
            <Icon name="refresh" size={16} className={state.scanning ? 'spin' : ''} />
            {state.scanning ? 'Scan en cours…' : 'Rescanner'}
          </button>
        </div>
      </div>

      {!state.settings.libraryFolders.length && (
        <div className="empty">
          <strong>Aucun Dossier de bibliothèque</strong>
          <span>Indique le dossier où sont installés tes jeux (par exemple D:\Jeux).</span>
          <button className="btn btn-primary" onClick={() => run(window.api.addLibraryFolder())}>
            <Icon name="folder" size={16} /> Ajouter un dossier
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {list.map((c) => (
          <CandidateCard key={c.id} c={c} />
        ))}
        {!list.length && state.settings.libraryFolders.length > 0 && (
          <div className="empty">
            <strong>Tout est à jour</strong>
            <span>Les candidats ignorés restent réactivables dans Paramètres.</span>
          </div>
        )}
      </div>
    </div>
  )
}

function CandidateCard({ c }: { c: Candidate }) {
  const { run, toast } = useApp()
  const [exe, setExe] = useState(c.exes[0])
  const [chosen, setChosen] = useState<MatchResult | undefined>(undefined)
  const [picker, setPicker] = useState(false)
  const [busy, setBusy] = useState(false)
  const match = chosen ?? c.match
  const pending = c.sizeBytes === undefined
  const conf = chosen ? 100 : c.confidence

  return (
    <article className="cand fade-in">
      <Cover src={match?.coverUrl} title={match?.title ?? '?'} />
      <div style={{ flex: '999 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="folder-line selectable">
          <Icon name="folder" size={14} /> {c.folder} · {size(c.sizeBytes)}
        </span>
        <span className="row wrap" style={{ gap: 10 }}>
          {pending && !match ? (
            <span className="muted">Recherche de la fiche pour « {c.cleanedName} »…</span>
          ) : match ? (
            <>
              <b style={{ fontSize: 16, fontWeight: 600 }}>{match.title}</b>
              {match.year && <span className="dim">{match.year}</span>}
              <span className={'pill ' + (conf >= SURE ? 'ok' : 'warn')}>
                {chosen ? 'Choisi' : conf >= SURE ? 'Sûr' : 'À confirmer'}
                {!chosen && ` · ${conf} %`}
              </span>
            </>
          ) : (
            <>
              <b style={{ fontSize: 16, fontWeight: 600 }}>{c.cleanedName}</b>
              <span className="pill bad">Aucune correspondance</span>
              {c.confidence === 0 && <span className="muted">Probablement pas un jeu</span>}
            </>
          )}
        </span>
        {!chosen && c.alternatives.length > 0 && (
          <span className="row wrap muted" style={{ gap: 6, fontSize: 13 }}>
            Autres résultats :
            {c.alternatives.map((a) => (
              <button key={a.source + a.id} className="tag" style={{ border: 0, color: '#e1e5ee' }} onClick={() => setChosen(a)}>
                {a.title}
                {a.year ? ` (${a.year})` : ''}
              </button>
            ))}
          </span>
        )}
        <div className="row wrap" style={{ gap: 10, fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>
          Exécutable principal
          <div style={{ flex: '1 1 260px', maxWidth: 460 }}>
            <Select
              mono
              ariaLabel="Exécutable principal"
              value={exe}
              onChange={setExe}
              options={c.exes.map((x, i) => ({ value: x, label: x, hint: i === 0 ? 'Deviné par AppJeux' : undefined }))}
            />
          </div>
        </div>
      </div>
      <div className="cand-actions">
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await run(window.api.acceptCandidate(c.id, exe, match), `${match?.title ?? c.cleanedName} ajouté à la bibliothèque`)
            setBusy(false)
          }}
        >
          {busy ? 'Ajout…' : match ? 'Valider' : 'Ajouter quand même'}
        </button>
        <button className="btn" onClick={() => setPicker(true)}>
          Autre correspondance
        </button>
        <button
          className="btn btn-danger"
          onClick={async () => {
            await run(window.api.ignoreCandidate(c.id))
            toast('Candidat ignoré — réactivable dans Paramètres')
          }}
        >
          Ignorer
        </button>
      </div>
      {picker && (
        <MatchPicker
          title="Choisir la fiche"
          initial={c.cleanedName}
          onClose={() => setPicker(false)}
          onPick={(m) => {
            setChosen(m)
            setPicker(false)
          }}
        />
      )}
    </article>
  )
}
