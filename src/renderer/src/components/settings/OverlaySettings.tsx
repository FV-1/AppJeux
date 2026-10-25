// Paramètres : Overlay (extrait de pages/Settings.tsx).
import { useEffect, useState } from 'react'
import { OVERLAY_ITEMS, type FpsStatus, type OverlayItemKey, type OverlayItemSetting, type OverlayPosition, type Settings as S } from '@shared/types'
import { useApp } from '../../lib/app'
import { Select } from '../Select'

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
export function HotkeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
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

export function OverlayDisplay() {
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

export function OverlayFps() {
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

export function OverlayItems() {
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
