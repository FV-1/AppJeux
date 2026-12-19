// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { DownloadsPage } from './Downloads'

afterEach(cleanup)

const task = (id: string, patch: Partial<DownloadTask>): DownloadTask => ({ id, sourceId: id + ':0', title: id, name: id + '.rar', path: '', received: 0, total: 0, speed: 0, status: 'completed', ...patch })

describe('Page Téléchargements', () => {
  it('met en avant le transfert en cours, puis range les autres dans À suivre et Terminés', async () => {
    const api = fakeApi({
      downloadList: async () => [
        task('Abzu', { status: 'downloading', received: 512 * 1024 ** 2, total: 1024 ** 3, speed: 2 * 1024 ** 2 }),
        task('Outlast', { status: 'paused', received: 1, total: 4 }),
        task('Celeste', { status: 'completed', importStatus: 'added', gameId: 'celeste' })
      ],
      downloadSources: async () => []
    })
    renderWithApp(<DownloadsPage />, appState({}, { downloadFolder: 'D:\\Jeux' }))
    const featured = await screen.findByRole('region', { name: 'Transfert en cours' })
    expect(within(featured).getByRole('button', { name: 'Abzu' })).toBeTruthy()
    expect(within(featured).getByRole('progressbar', { name: 'Téléchargement de Abzu' }).getAttribute('value')).toBe('50')
    expect(within(featured).getByText('50 %')).toBeTruthy()
    expect(screen.getByText('1 en cours · 1 à suivre · 1 terminé')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'À suivre 1' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Terminés 1' })).toBeTruthy()
    expect(screen.getByText(/Ajouté à ta bibliothèque/)).toBeTruthy()
    fireEvent.click(within(featured).getByRole('button', { name: 'Pause' }))
    expect(api.downloadAction).toHaveBeenCalledWith('Abzu', 'pause')
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }))
    expect(api.downloadAction).toHaveBeenCalledWith('Outlast', 'resume')
  })

  it('propose de relancer un transfert en erreur et garde la suppression dans le menu', async () => {
    const api = fakeApi({ downloadList: async () => [task('Hades', { status: 'error', error: 'Quota MEGA dépassé' })], downloadSources: async () => [] })
    renderWithApp(<DownloadsPage />, appState({}, { downloadFolder: 'D:\\Jeux' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Interrompu : Quota MEGA dépassé')
    fireEvent.click(screen.getByRole('button', { name: 'Relancer' }))
    expect(api.downloadAction).toHaveBeenCalledWith('Hades', 'restart')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Relancer' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Autres actions : Hades' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    expect(api.downloadAction).toHaveBeenCalledWith('Hades', 'remove')
  })

  it('affiche les emplacements sur une ligne, même sans transfert', async () => {
    fakeApi({ downloadList: async () => [], downloadSources: async () => [] })
    renderWithApp(<DownloadsPage />, appState({}, { downloadFolder: 'D:\\Jeux' }))
    expect(await screen.findByText('Aucun téléchargement')).toBeTruthy()
    const places = screen.getByRole('region', { name: 'Emplacements' })
    expect(within(places).getByText('D:\\Jeux')).toBeTruthy()
    expect(within(places).getByText('À choisir au premier téléchargement Switch')).toBeTruthy()
  })
})
