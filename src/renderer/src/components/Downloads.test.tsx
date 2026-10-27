// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { useApp } from '../lib/app'
import { DownloadSize, DownloadHeroButton } from './Downloads'

afterEach(cleanup)
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn() })
function RouteProbe() { return <span data-testid="route">{useApp().route.page}</span> }
describe('Download fiche', () => {
  it('opens the central downloads page for an active transfer', async () => {
    fakeApi({ downloadSources: async () => [{ id: 'demo:0', title: 'Demo', name: 'game.nsp', bytes: 1, direct: true }], downloadList: async () => [{ id: 'task', sourceId: 'demo:0', title: 'Demo', name: 'game.nsp', path: 'game.nsp', received: 0, total: 1, speed: 0, status: 'downloading' }] })
    renderWithApp(<><DownloadHeroButton title="Demo" /><RouteProbe /></>, appState())
    fireEvent.click(await screen.findByRole('button', { name: 'Voir le téléchargement' }))
    expect(screen.getByTestId('route').textContent).toBe('downloads')
  })
  it('keeps the weight and a single primary download action without repeating the filename', async () => {
    const api = fakeApi({ downloadSources: async () => [{ id: 'nx:demo:0', title: 'Demo', name: 'technical-archive-name.nsp', bytes: 1024 ** 3, direct: true }] })
    const { container } = renderWithApp(<><DownloadHeroButton title="Demo" /><dl><DownloadSize title="Demo" /></dl></>, appState())
    await screen.findByText('Poids')
    expect(container.querySelector('.download-card')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Télécharger' })).toHaveLength(1)
    expect(screen.queryByText('technical-archive-name.nsp')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }))
    await waitFor(() => expect(api.downloadStart).toHaveBeenCalledWith('nx:demo:0'))
  })
  it('still allows selecting a file from the primary action when several sources exist', async () => {
    const api = fakeApi({ downloadSources: async () => [1, 2].map(i => ({ id: `demo:${i}`, title: 'Demo', name: `Part ${i}`, bytes: i * 1024 ** 3, direct: true })) })
    renderWithApp(<><DownloadHeroButton title="Demo" /><dl><DownloadSize title="Demo" /></dl></>, appState())
    await screen.findByText('Poids')
    expect(screen.queryByText('Part 1')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }))
    fireEvent.click(screen.getByRole('button', { name: /^Part 2/ }))
    await waitFor(() => expect(api.downloadStart).toHaveBeenCalledWith('demo:2'))
  })
})
