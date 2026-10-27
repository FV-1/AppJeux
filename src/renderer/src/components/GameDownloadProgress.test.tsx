// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { useApp } from '../lib/app'
import { DownloadHeroButton } from './Downloads'
import { GameDownloadProgress } from './GameDownloadProgress'

afterEach(cleanup)
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn() })
const task = (patch: Partial<DownloadTask> = {}): DownloadTask => ({ id: 'task', sourceId: 'demo:0', title: 'Demo', name: 'technical-name.nsp', path: 'C:\\Switch\\technical-name.nsp', received: 25, total: 100, speed: 10, status: 'downloading', ...patch })
function RouteProbe() { return <span data-testid="route">{useApp().route.page}</span> }

describe('Download progress on a game fiche', () => {
  it('appears immediately after starting, supports pause/resume/cancel, and keeps the fiche open', async () => {
    let tasks: DownloadTask[] = []
    const api = fakeApi({
      downloadSources: async () => [{ id: 'demo:0', title: 'Demo', name: 'technical-name.nsp', bytes: 100, direct: true }],
      downloadList: async () => tasks,
      downloadStart: async () => { tasks = [task()] },
      downloadAction: async (_id: string, action: string) => { tasks = tasks.map(t => ({ ...t, status: action === 'pause' ? 'paused' : action === 'resume' ? 'downloading' : 'cancelled' })) }
    })
    renderWithApp(<><DownloadHeroButton title="Demo" /><GameDownloadProgress title="Demo" /><RouteProbe /></>, appState())
    expect(screen.queryByRole('progressbar')).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Télécharger' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }))
    const progress = await screen.findByRole('progressbar', { name: 'Téléchargement de Demo' })
    expect(progress.getAttribute('value')).toBe('25')
    expect(screen.queryByText('technical-name.nsp')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Voir le téléchargement' }))
    expect(screen.getByTestId('route').textContent).toBe('home')
    fireEvent.click(screen.getByRole('button', { name: 'Mettre en pause' }))
    await screen.findByText('En pause')
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre le téléchargement' }))
    await screen.findByRole('button', { name: 'Mettre en pause' })
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter le téléchargement' }))
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
    expect(api.downloadAction.mock.calls.map(call => call[1])).toEqual(['pause', 'resume', 'cancel'])
  })
  it('does not show a stale transfer after a newer successful attempt or the PC transfer on a Switch fiche', async () => {
    fakeApi({ downloadList: async () => [task({ id: 'new', status: 'completed', importStatus: 'added' }), task({ id: 'old' })] })
    renderWithApp(<GameDownloadProgress title="Demo" />, appState())
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('progressbar')).toBeNull()
    cleanup()
    fakeApi({ downloadList: async () => [task()] })
    renderWithApp(<GameDownloadProgress title="Demo · Nintendo Switch" />, appState())
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
  it('keeps meaningful errors and a link to the full details', async () => {
    fakeApi({ downloadList: async () => [task({ status: 'error', error: 'Connexion interrompue' })] })
    renderWithApp(<><GameDownloadProgress title="Demo" /><RouteProbe /></>, appState())
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Connexion interrompue')
    fireEvent.click(screen.getByRole('button', { name: 'Détails du téléchargement' }))
    expect(screen.getByTestId('route').textContent).toBe('downloads')
  })
})
