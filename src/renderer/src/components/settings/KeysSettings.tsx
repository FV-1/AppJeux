// Paramètres : Keys (extrait de pages/Settings.tsx).
import { useState, type ChangeEvent, type FocusEvent } from 'react'
import { useApp } from '../../lib/app'
import { ago } from '../../lib/format'
import { SECRET_MASK } from '@shared/secrets'
import { relay } from '@shared/relay'

/** Clé enregistrée : affichée masquée (le processus principal ne la renvoie pas) ; la saisie remplace le masque. */
const keyInput = (set: (v: string) => void) => ({
  onFocus: (e: FocusEvent<HTMLInputElement>) => e.target.select(),
  onChange: (e: ChangeEvent<HTMLInputElement>) => set(e.target.value === SECRET_MASK ? SECRET_MASK : e.target.value.replaceAll('•', '').trim())
})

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
        <h2 className="card-title">
          Clés API
        </h2>
      )}
      <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
        {relay.url
          ? 'Facultatives : sans clé, AppJeux passe par son relais pour IGDB, SteamGridDB et tes jeux Steam non installés. Une clé à toi passe avant le relais.'
          : 'Facultatives : sans clé, les fiches viennent de Steam. Ces clés gratuites ajoutent les jeux absents de Steam, de plus beaux visuels et tes jeux Steam non installés.'}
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
          <input className="input mono" type="password" value={secret} {...keyInput(setSecret)} />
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
        <input className="input mono" type="password" value={sgdb} {...keyInput(setSgdb)} />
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
          <input className="input mono" type="password" value={steamKey} {...keyInput(setSteamKey)} />
        </label>
        <label className="field grow">
          SteamID64 (facultatif)
          <input className="input mono" inputMode="numeric" placeholder="Compte de ce PC" value={steamId} onChange={(e) => setSteamId(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      {(steam.error || steam.at) && (
        <span className={steam.error ? 'muted bad-text' : 'muted'} role="status">
          {steam.error ?? `${steam.games.length} jeux Steam possédés, lus ${ago(steam.at!).toLowerCase()}`}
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
