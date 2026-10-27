// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { BigPicture } from './BigPicture'

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); Element.prototype.scrollBy = vi.fn(); vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const key = (value: string) => fireEvent.keyDown(window, { key: value })
const games = () => [
  game('doom', { customName: 'DOOM', playtimeSec: 7200, lastPlayedAt: Date.now(), sessions: [{ start: Date.now() - 3600_000, end: Date.now() }], fiche: { controller: 'full' } }),
  game('mario', { customName: 'Super Mario Odyssey', emulation: { system: 'switch', emulatorId: 'eden', file: 'C:\\Switch\\mario.nsp', format: 'nsp' } })
]
function open(tasks: DownloadTask[] = [], overrides: Record<string, unknown> = {}) {
  const api = fakeApi({ downloadList: async () => structuredClone(tasks), ...overrides })
  const state = appState({ games: games() }, { padSounds: false, padRumble: false, padScreensaver: 0, padLightbar: false, padTriggers: false, heroVideo: false, padGlyphs: 'xbox', padDeadzone: 0.5, padUiScale: 0 })
  const rendered = renderWithApp(<BigPicture onExit={vi.fn()} />, state)
  return { api, ...rendered }
}
const nav = () => within(screen.getByRole('navigation', { name: 'Onglets' }))
const task = (patch: Partial<DownloadTask> = {}): DownloadTask => ({ id: 'doom-transfer', sourceId: 'nx:doom-2016-switch-nsp:0', title: 'DOOM (2016) · Nintendo Switch', name: 'doom.nsp', path: 'C:\\Switch\\doom.nsp', received: 50, total: 100, speed: 0, status: 'cancelled', ...patch })

describe('Mode manette : menus, navigation et actions', () => {
  it('allège la navbar et donne accès à une rangée Switch sur l’accueil', () => {
    const { baseElement } = open()
    expect(nav().getByRole('button', { name: 'Options' }).textContent).toBe('')
    expect(nav().getByRole('button', { name: 'Téléchargements' }).querySelector('svg')).toBeTruthy()
    expect(nav().getByRole('button', { name: 'Statistiques' }).textContent).toBe('')
    key('ArrowDown')
    expect(baseElement.querySelector('.bp-row.on h2')?.textContent).toContain('Nintendo Switch')
    expect(baseElement.querySelector('.bp-spot')?.textContent).toContain('Super Mario Odyssey')
  })

  it('range les options par catégories et revient au bon endroit avec B', () => {
    const { baseElement } = open()
    fireEvent.click(nav().getByRole('button', { name: 'Options' }))
    expect(screen.queryByText('Zone morte des sticks')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Manette' }))
    expect(screen.getByText('Zone morte des sticks')).toBeTruthy()
    expect(screen.queryByText('Sons de navigation')).toBeNull()
    key('ArrowDown')
    key('Escape')
    expect(baseElement.querySelector('.bp-option.focus')?.textContent).toContain('Manette')
    fireEvent.click(screen.getByRole('button', { name: 'Manette' }))
    expect(baseElement.querySelector('.bp-option.focus')?.textContent).toContain('Zone morte')
    key('Escape')
    fireEvent.click(screen.getByRole('button', { name: 'Audio' }))
    expect(screen.getByText('Sons de navigation')).toBeTruthy()
    expect(screen.queryByText('Zone morte des sticks')).toBeNull()
    key('Escape')
    key('ArrowRight')
    key('Enter')
    expect(screen.getByText('Taille de l’interface')).toBeTruthy()
    key('Escape')
    key('ArrowUp')
    key('Enter')
    expect(screen.getByText('Vibrations de la manette')).toBeTruthy()
  })

  it('ouvre les statistiques du jeu avec X et A sans lancer le jeu ni changer ses favoris', () => {
    const { api } = open()
    fireEvent.click(nav().getByRole('button', { name: 'Statistiques' }))
    expect(screen.queryByText('Jouer')).toBeNull()
    key('f')
    expect(screen.getByRole('dialog', { name: 'Statistiques de DOOM' })).toBeTruthy()
    expect(screen.getByText('Session moyenne')).toBeTruthy()
    key('Escape')
    expect(screen.queryByRole('dialog')).toBeNull()
    key('Enter')
    expect(screen.getByRole('dialog', { name: 'Statistiques de DOOM' })).toBeTruthy()
    expect(api.launch).not.toHaveBeenCalled()
    expect(api.updateGame).not.toHaveBeenCalled()
  })

  it('relance DOOM arrêté avec A, et donne accès au nettoyage de l’historique avec Y', async () => {
    const { api } = open([task()])
    fireEvent.click(nav().getByRole('button', { name: 'Téléchargements' }))
    await screen.findByRole('button', { name: 'Relancer' })
    key('Enter')
    await waitFor(() => expect(api.downloadAction).toHaveBeenCalledWith('doom-transfer', 'restart'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Relancer' }).hasAttribute('disabled')).toBe(false))
    key('i')
    await waitFor(() => expect(api.downloadClearHistory).toHaveBeenCalledOnce())
  })

  it('applique pause, reprise et arrêt confirmé sans envoyer deux commandes pendant une attente', async () => {
    const tasks = [task({ status: 'downloading', speed: 10 })]
    let release!: () => void
    const { api } = open(tasks, { downloadAction: async (_id: string, command: string) => {
      if (command === 'pause') { await new Promise<void>(resolve => { release = resolve }); tasks[0].status = 'paused' }
      if (command === 'resume') tasks[0].status = 'downloading'
      if (command === 'cancel') tasks[0].status = 'cancelled'
    } })
    fireEvent.click(nav().getByRole('button', { name: 'Téléchargements' }))
    await screen.findByRole('button', { name: 'Pause' })
    key('Enter'); key('Enter')
    expect(api.downloadAction).toHaveBeenCalledOnce()
    release()
    await screen.findByRole('button', { name: 'Reprendre' })
    key('Enter')
    await screen.findByRole('button', { name: 'Pause' })
    key('f')
    expect(api.downloadAction).toHaveBeenCalledTimes(2)
    key('f')
    await screen.findByRole('button', { name: 'Relancer' })
    expect(api.downloadAction.mock.calls).toEqual([['doom-transfer', 'pause'], ['doom-transfer', 'resume'], ['doom-transfer', 'cancel']])
  })
})
