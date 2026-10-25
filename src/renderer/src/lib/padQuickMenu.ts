// Mode manette : menu rapide (☰, bouton PS ou Xbox) avec volume, sortie audio et alimentation.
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
  const [volume, setVolume] = useState<{ level: number; muted: boolean } | null>(null)
  const [outputs, setOutputs] = useState<{ id: string; name: string; isDefault: boolean }[]>([])
  useEffect(() => {
    if (!menu) return
    void window.api.volume('get').then(setVolume, () => undefined)
    void window.api.audioOutputs().then(setOutputs, () => undefined)
  }, [menu != null])
  /** Passe à la sortie audio suivante (ou précédente) et en fait la sortie par défaut de Windows. */
  const changeOutput = (step: number) => {
    if (outputs.length < 2) return
    const i = Math.max(0, outputs.findIndex((o) => o.isDefault))
    const next = outputs[(i + step + outputs.length) % outputs.length]
    setOutputs(outputs.map((o) => ({ ...o, isDefault: o.id === next.id })))
    void window.api.setAudioOutput(next.id).then(
      (ok) => {
        if (!ok) toast('Cette sortie audio n’a pas pu être choisie', true)
        void window.api.volume('get').then(setVolume, () => undefined)
      },
      () => toast('Cette sortie audio n’a pas pu être choisie', true)
    )
  }
  const changeVolume = (step: number) => {
    const level = Math.max(0, Math.min(100, Math.round(((volume?.level ?? 50) + step * 5) / 5) * 5))
    setVolume({ level, muted: false })
    void window.api.volume('set', level).then((v) => v && setVolume(v), () => undefined)
  }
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
      run: () => void window.api.volume('mute').then((v) => v && setVolume(v), () => undefined)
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
