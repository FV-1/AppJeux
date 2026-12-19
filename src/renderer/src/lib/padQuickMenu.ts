// Mode manette : menu rapide (bouton PS ou Xbox, ☰ maintenu) avec volume, sortie audio et alimentation.
import { useEffect, useState } from 'react'
import type { Game } from '@shared/types'
import type { MenuItem } from '../components/PadExtras'
import { displayName } from './format'

export interface QuickMenuState {
  index: number
  sub: 'main' | 'power'
  /** Action à confirmer par un second appui (veille, redémarrage, fermeture du jeu). */
  confirm?: string
}

export interface AudioOutput {
  id: string
  name: string
  isDefault: boolean
}

export interface AudioControls {
  volume: { level: number; muted: boolean } | null
  outputs: AudioOutput[]
  /** Sortie suivante (ou précédente), qui devient la sortie par défaut de Windows. */
  changeOutput: (step: number) => void
  setOutput: (id: string) => void
  /** Volume de Windows, par pas de 5 %. */
  changeVolume: (step: number) => void
  toggleMute: () => void
}

/** Volume et sortie audio de Windows (centre de contrôle et Paramètres), relus quand `active` passe à vrai. */
export function useAudioControls(active: boolean, toast: (text: string, error?: boolean) => void): AudioControls {
  const [volume, setVolume] = useState<{ level: number; muted: boolean } | null>(null)
  const [outputs, setOutputs] = useState<AudioOutput[]>([])
  useEffect(() => {
    if (!active) return
    void window.api.volume('get').then(setVolume, () => undefined)
    void window.api.audioOutputs().then(setOutputs, () => undefined)
  }, [active])
  const setOutput = (id: string) => {
    setOutputs((list) => list.map((o) => ({ ...o, isDefault: o.id === id })))
    void window.api.setAudioOutput(id).then(
      (ok) => {
        if (!ok) toast('Cette sortie audio n’a pas pu être choisie', true)
        void window.api.volume('get').then(setVolume, () => undefined)
      },
      () => toast('Cette sortie audio n’a pas pu être choisie', true)
    )
  }
  const changeOutput = (step: number) => {
    if (outputs.length < 2) return
    const i = Math.max(0, outputs.findIndex((o) => o.isDefault))
    setOutput(outputs[(i + step + outputs.length) % outputs.length].id)
  }
  const changeVolume = (step: number) => {
    const level = Math.max(0, Math.min(100, Math.round(((volume?.level ?? 50) + step * 5) / 5) * 5))
    setVolume({ level, muted: false })
    void window.api.volume('set', level).then((v) => v && setVolume(v), () => undefined)
  }
  const toggleMute = () => void window.api.volume('mute').then((v) => v && setVolume(v), () => undefined)
  return { volume, outputs, changeOutput, setOutput, changeVolume, toggleMute }
}

export function usePadQuickMenu({ menu, setMenu, runningGame, run, toast, onExit, openLottery, openOptions }: {
  menu: QuickMenuState | null
  setMenu: (m: QuickMenuState | null | ((m: QuickMenuState | null) => QuickMenuState | null)) => void
  runningGame: Game | undefined
  run: <T>(p: Promise<T>, ok?: string) => Promise<T | undefined>
  toast: (text: string, error?: boolean) => void
  onExit: () => void
  openLottery: () => void
  openOptions: () => void
}): MenuItem[] {
  const { volume, outputs, changeOutput, changeVolume, toggleMute } = useAudioControls(menu != null, toast)
  const confirmOr = (key: string, action: () => void) => () => {
    if (menu?.confirm === key) action()
    else setMenu((m) => m && { ...m, confirm: key })
  }
  if (menu?.sub === 'power')
    return [
      {
        key: 'sleep',
        label: menu.confirm === 'sleep' ? 'Confirmer : mettre en veille' : 'Mettre en veille',
        run: confirmOr('sleep', () => {
          setMenu(null)
          void run(window.api.power('sleep'))
        })
      },
      {
        key: 'restart',
        label: menu.confirm === 'restart' ? 'Confirmer : redémarrer le PC' : 'Redémarrer',
        danger: true,
        run: confirmOr('restart', () => void run(window.api.power('restart')))
      },
      {
        key: 'shutdown',
        label: menu.confirm === 'shutdown' ? 'Confirmer : éteindre le PC' : 'Éteindre',
        danger: true,
        run: confirmOr('shutdown', () => void run(window.api.power('shutdown')))
      },
      { key: 'retour', label: 'Retour', run: () => setMenu({ index: powerIndex(runningGame), sub: 'main' }) }
    ]
  return [
    ...(runningGame
      ? [
          {
            key: 'back',
            label: 'Retour au jeu',
            run: () => {
              setMenu(null)
              void window.api.backToGame()
            }
          },
          {
            key: 'stop',
            label: menu?.confirm === 'stop' ? 'Confirmer : fermer le jeu' : 'Fermer le jeu',
            danger: true,
            run: confirmOr('stop', () => {
              setMenu(null)
              void run(window.api.stopGame(), `${displayName(runningGame)} a été fermé`)
            })
          }
        ]
      : [{ key: 'resume', label: 'Reprendre', run: () => setMenu(null) }]),
    {
      key: 'vol',
      label: 'Volume',
      value: volume ? (volume.muted ? 'Muet' : `${volume.level} %`) : '…',
      adjust: changeVolume,
      run: toggleMute
    },
    {
      key: 'sortie',
      label: 'Sortie audio',
      value: outputs.length ? (outputs.find((o) => o.isDefault)?.name ?? '—') : '…',
      adjust: changeOutput,
      run: () => changeOutput(1)
    },
    {
      key: 'lottery',
      label: 'Tirage au sort',
      run: () => {
        setMenu(null)
        openLottery()
      }
    },
    { key: 'power', label: 'Alimentation', run: () => setMenu({ index: 0, sub: 'power' }) },
    {
      key: 'opts',
      label: 'Options',
      run: () => {
        setMenu(null)
        openOptions()
      }
    },
    {
      key: 'overlay',
      label: 'Overlay des statistiques',
      run: () => {
        setMenu(null)
        void window.api.overlayToggle().then((on) => toast(on ? 'Overlay affiché' : 'Overlay masqué'))
      }
    },
    { key: 'exit', label: 'Quitter le mode manette', run: onExit }
  ]
}

/** Position de « Alimentation » dans le menu principal (deux lignes de plus pendant une partie). */
export const powerIndex = (runningGame: Game | undefined) => (runningGame ? 5 : 4)
