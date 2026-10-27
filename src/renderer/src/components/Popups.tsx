// Popups d'événements (fin de partie, téléchargement fini, nouveaux jeux, mise à jour…), communs au mode bureau
// et au mode manette. Bureau : cartes empilées en haut à droite, sans bloquer l'interface. Mode manette : une
// carte à la fois, en taille TV, pilotée à la manette (A action principale, X seconde action, B fermer).
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PopupEvent } from '@shared/types'
import { useApp } from '../lib/app'
import { displayName, playtime } from '../lib/format'
import { keyToAction, useGamepad, usePadStyle, type PadAction } from '../lib/gamepad'
import { useAppVisible } from '../lib/visibility'
import { visual } from '../lib/visual'
import { Cover } from './common'
import { Icon, type IconName } from './Icon'
import { PadBtn } from './PadExtras'

type Tone = 'ok' | 'info' | 'warn' | 'error'

interface Action {
  label: string
  run: () => void
  /** Page du mode bureau : sans objet en mode manette. */
  desktopOnly?: boolean
}

interface Item {
  id: number
  tone: Tone
  kicker: string
  title: string
  text?: string
  gameId?: string
  icon: IconName
  actions: Action[]
}

type Incoming = PopupEvent | { kind: 'session-end'; gameId: string; sec: number }

const TONE_ICON: Record<Tone, IconName> = { ok: 'check', info: 'inbox', warn: 'warn', error: 'warn' }
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`
let nextId = 1

export function PopupHost() {
  const { state, go, run, bigPicture } = useApp()
  const [items, setItems] = useState<Item[]>([])
  // Le popup est construit à l'arrivée de l'événement : l'état utilisé (nom, temps de jeu) est celui du moment.
  const latest = useRef(state)
  latest.current = state

  const close = useCallback((id: number) => setItems((list) => list.filter((x) => x.id !== id)), [])

  const build = useCallback(
    (e: Incoming): Omit<Item, 'id'> | null => {
      const game = 'gameId' in e ? latest.current.games.find((g) => g.id === e.gameId) : undefined
      const name = game ? displayName(game) : 'title' in e ? e.title : ''
      const launch = () => game && void run(window.api.launch(game.id), latest.current.settings.minimizeToTray ? undefined : `${name} est lancé`)
      const fiche = () => game && go({ page: 'game', id: game.id })
      const downloads = () => go({ page: 'downloads' })
      switch (e.kind) {
        case 'session-end':
          if (!game) return null
          return {
            tone: 'ok', icon: 'check', gameId: game.id, kicker: 'Partie terminée', title: name,
            text: `${playtime(e.sec)} de jeu · ${playtime(game.playtimeSec)} au total`,
            actions: [{ label: 'Rejouer', run: launch }, { label: 'Voir la Fiche', run: fiche, desktopOnly: true }]
          }
        case 'game-not-started':
          if (!game) return null
          return {
            tone: 'warn', icon: 'warn', gameId: game.id, kicker: 'Le jeu ne semble pas avoir démarré', title: name,
            text: game.emulation
              ? 'L’émulateur n’a pas affiché le jeu (fermé avant, ou message d’erreur dans sa fenêtre). Aucun temps de jeu compté.'
              : 'Aucun temps de jeu compté. S’il tourne quand même, indique son processus dans ses Réglages.',
            actions: [{ label: 'Réessayer', run: launch }, { label: 'Réglages du jeu', run: fiche, desktopOnly: true }]
          }
        case 'download-ready':
          return {
            tone: 'ok', icon: 'check', gameId: game?.id, kicker: 'Prêt à jouer', title: name,
            text: 'Téléchargé, extrait et ajouté à ta bibliothèque.',
            actions: game ? [{ label: 'Jouer', run: launch }, { label: 'Voir la Fiche', run: fiche, desktopOnly: true }] : []
          }
        case 'download-done':
          return {
            tone: 'info', icon: 'download', kicker: 'Téléchargement terminé', title: name, text: e.text,
            actions: [{ label: 'Voir les téléchargements', run: downloads, desktopOnly: true }]
          }
        case 'download-failed':
          return {
            tone: 'error', icon: 'warn', kicker: 'Téléchargement interrompu', title: name, text: e.text,
            actions: [{ label: 'Voir les téléchargements', run: downloads, desktopOnly: true }]
          }
        case 'import-failed':
          return {
            tone: 'error', icon: 'warn', kicker: 'Extraction impossible', title: name, text: e.text,
            actions: [{ label: 'Voir les téléchargements', run: downloads, desktopOnly: true }]
          }
        case 'scan': {
          const parts = [
            e.added ? `${e.added} jeu${e.added > 1 ? 'x ajoutés' : ' ajouté'} depuis tes Plateformes` : '',
            e.candidates ? `${plural(e.candidates, 'dossier')} à valider` : ''
          ].filter(Boolean)
          return {
            tone: 'info', icon: 'inbox', kicker: 'Nouveaux jeux trouvés', title: parts[0], text: parts[1],
            actions: [
              ...(e.candidates ? [{ label: 'Valider', run: () => go({ page: 'validate' }), desktopOnly: true }] : []),
              ...(e.added ? [{ label: 'Bibliothèque', run: () => go({ page: 'library' }), desktopOnly: true }] : [])
            ]
          }
        }
        case 'emu-scan':
          return {
            tone: 'info', icon: 'inbox', kicker: 'Jeux émulés',
            title: e.added ? `${e.added} jeu${e.added > 1 ? 'x ajoutés' : ' ajouté'} à ta bibliothèque` : `${plural(e.relinked, 'jeu')} retrouvé${e.relinked > 1 ? 's' : ''}`,
            text: e.added && e.relinked ? `${plural(e.relinked, 'jeu')} déplacé${e.relinked > 1 ? 's' : ''} retrouvé${e.relinked > 1 ? 's' : ''}` : undefined,
            actions: [{ label: 'Bibliothèque', run: () => go({ page: 'library' }), desktopOnly: true }]
          }
        case 'update':
          return {
            tone: 'info', icon: 'refresh', kicker: 'Mise à jour disponible', title: `AppJeux ${e.version}`,
            text: latest.current.update.available?.notes || 'Une nouvelle version est prête à être installée.',
            actions: [{ label: 'Installer et redémarrer', run: () => void run(window.api.installUpdate()) }]
          }
        case 'library-restored':
          return {
            tone: 'error', icon: 'warn', kicker: 'Bibliothèque récupérée', title: `Copie du ${new Date(e.date).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: e.date.length > 10 ? '2-digit' : undefined, minute: e.date.length > 10 ? '2-digit' : undefined })}`,
            text: 'Le fichier de la bibliothèque était illisible : la dernière copie de secours a été reprise. Il est gardé à part (.corrompu).',
            actions: []
          }
      }
    },
    [go, run]
  )

  useEffect(() => {
    const push = (e: Incoming) => {
      const item = build(e)
      if (!item) return
      // Même jeu ou même téléchargement : le nouveau popup remplace l'ancien plutôt que de s'empiler.
      setItems((list) => [...list.filter((x) => !(x.kicker === item.kicker && x.title === item.title)), { ...item, id: nextId++ }].slice(-4))
    }
    const offSession = window.api.onSessionEnded((e) => push({ kind: 'session-end', ...e }))
    const offPopup = window.api.onPopup(push)
    return () => {
      offSession()
      offPopup()
    }
  }, [build])

  if (!items.length) return null
  if (bigPicture) {
    const current = items[0]
    return createPortal(<PadPopup key={current.id} item={current} onClose={() => close(current.id)} />, document.body)
  }
  return createPortal(
    <div className="popups" role="region" aria-label="Notifications">
      {items.map((it) => (
        <DesktopPopup key={it.id} item={it} onClose={() => close(it.id)} />
      ))}
    </div>,
    document.body
  )
}

/** Fermeture automatique, en pause tant que la souris est dessus ou que la fenêtre est cachée (partie en cours). */
function useAutoClose(onClose: () => void, ms: number, paused: boolean) {
  const left = useRef(ms)
  const visible = useAppVisible()
  useEffect(() => {
    if (paused || !visible) return
    const start = Date.now()
    const t = setTimeout(onClose, left.current)
    return () => {
      clearTimeout(t)
      left.current -= Date.now() - start
    }
  }, [paused, visible, onClose])
}

function Visual({ item }: { item: Item }) {
  const { game } = useApp()
  const g = item.gameId ? game(item.gameId) : undefined
  if (g) return <Cover src={visual(g, 'cover')} title={displayName(g)} className="popup-cover" />
  return (
    <span className="popup-icon">
      <Icon name={item.icon ?? TONE_ICON[item.tone]} size={20} />
    </span>
  )
}

function DesktopPopup({ item, onClose }: { item: Item; onClose: () => void }) {
  const [hover, setHover] = useState(false)
  useAutoClose(onClose, item.tone === 'error' ? 15_000 : 10_000, hover)
  const act = (a: Action) => () => {
    onClose()
    a.run()
  }
  return (
    <div className={'popup fade-in ' + item.tone} role={item.tone === 'error' ? 'alert' : 'status'} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <Visual item={item} />
      <div className="popup-body">
        <span className="popup-kicker">{item.kicker}</span>
        <b className="popup-title">{item.title}</b>
        {item.text && <span className="popup-text">{item.text}</span>}
        {item.actions.length > 0 && (
          <div className="popup-actions">
            {item.actions.map((a, i) => (
              <button key={a.label} className={'btn btn-sm' + (i === 0 ? ' btn-primary' : '')} onClick={act(a)}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="popup-close" aria-label="Fermer" onClick={onClose}>
        <Icon name="x" size={15} />
      </button>
    </div>
  )
}

function PadPopup({ item, onClose }: { item: Item; onClose: () => void }) {
  const { state } = useApp()
  const style = usePadStyle(state.settings.padGlyphs)
  const actions = item.actions.filter((a) => !a.desktopOnly).slice(0, 2)
  useAutoClose(onClose, 12_000, false)
  const handle = useCallback(
    (a: PadAction) => {
      const pick = a === 'a' ? actions[0] : a === 'x' ? actions[1] : undefined
      if (pick) {
        onClose()
        pick.run()
      } else if (a === 'b' || a === 'a') onClose()
    },
    [actions, onClose]
  )
  // Manette prise le temps du popup : A, X et B ne partent pas au mode manette derrière.
  useGamepad(handle, true, true)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // Une fenêtre de question est ouverte par-dessus : elle garde le clavier.
      if (document.querySelector('.dialog-overlay')) return
      const a = keyToAction(e)
      if (!a) return
      e.preventDefault()
      e.stopPropagation()
      handle(a)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [handle])
  return (
    <div className={'popup tv fade-in ' + item.tone} role={item.tone === 'error' ? 'alert' : 'status'}>
      <Visual item={item} />
      <div className="popup-body">
        <span className="popup-kicker">{item.kicker}</span>
        <b className="popup-title">{item.title}</b>
        {item.text && <span className="popup-text">{item.text}</span>}
        <span className="popup-keys">
          {actions[0] && (
            <span>
              <PadBtn k="a" label="A" style={style} /> {actions[0].label}
            </span>
          )}
          {actions[1] && (
            <span>
              <PadBtn k="x" label="X" style={style} /> {actions[1].label}
            </span>
          )}
          <span>
            <PadBtn k="b" label="B" style={style} /> Fermer
          </span>
        </span>
      </div>
    </div>
  )
}
