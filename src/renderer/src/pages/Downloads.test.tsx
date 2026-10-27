// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { DownloadsPage } from './Downloads'

afterEach(cleanup)

const task = (id: string, patch: Partial<DownloadTask>): DownloadTask => ({ id, sourceId: id + ':0', title: id, name: id + '.rar', path: '', received: 0, total: 0, speed: 0, status: 'completed', ...patch })

describe('Page Téléchargements', () => {
  it('compte les transferts en cours avec leur débit, et filtre par onglet', async () => {
    fakeApi({
      downloadList: async () => [
        task('Abzu', { status: 'downloading', received: 512 * 1024 ** 2, total: 1024 ** 3, speed: 2 * 1024 ** 2 }),
        task('Celeste', { status: 'completed', importStatus: 'added', gameId: 'celeste' })
      ],
      downloadSources: async () => []
    })
    renderWithApp(<DownloadsPage />, appState({}, { downloadFolder: 'D:\Jeux' }))
    expect(await screen.findByText('Abzu')).toBeTruthy()
    expect(screen.getByText(/^1 en cours · 2(,0)? Mo\/s$/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Terminés' }))
    expect(screen.queryByText('Abzu')).toBeNull()
    expect(screen.getByText('Celeste')).toBeTruthy()
  })

  it('propose de relancer un transfert en erreur', async () => {
    const api = fakeApi({ downloadList: async () => [task('Hades', { status: 'error', error: 'Quota MEGA dépassé' })], downloadSources: async () => [] })
    renderWithApp(<DownloadsPage />, appState({}, { downloadFolder: 'D:\Jeux' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Relancer' }))
    expect(api.downloadAction).toHaveBeenCalledWith('Hades', 'restart')
  })
})
