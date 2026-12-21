// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { GameSavesInfo } from '@shared/types'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { DialogHost } from './Dialog'
import { GameSavesTab, shortPath } from './GameSaves'

afterEach(cleanup)

const info = (): GameSavesInfo => ({
  roots: [
    { path: 'C:\\Users\\Moi\\AppData\\LocalLow\\Team Cherry\\Hollow Knight', kind: 'folder', how: 'unity', files: 6, bytes: 1_700_000 },
    { path: 'HKCU\\Software\\Team Cherry\\Hollow Knight', kind: 'registry', how: 'unity', files: 1, bytes: 10_240 }
  ],
  ignored: [{ path: 'C:\\Users\\Public\\Documents\\Steam\\CODEX\\367520', kind: 'folder', how: 'crack' }],
  versions: [{ id: '2026-12-21 21-08-54', at: Date.UTC(2026, 11, 21, 20, 8), reason: 'session', files: 7, bytes: 1_710_240 }]
})

describe('shortPath', () => {
  it('retire le dossier du compte Windows et AppData', () => {
    expect(shortPath('C:\\Users\\Moi\\AppData\\LocalLow\\Team Cherry\\Hollow Knight')).toBe('LocalLow\\Team Cherry\\Hollow Knight')
    expect(shortPath('C:\\Users\\Moi\\Documents\\My Games\\Outlast')).toBe('Documents\\My Games\\Outlast')
    expect(shortPath('C:\\Users\\Public\\Documents\\OnlineFix\\648800')).toBe('Public\\Documents\\OnlineFix\\648800')
    expect(shortPath('D:\\STG Games\\Celeste\\Saves')).toBe('D:\\STG Games\\Celeste\\Saves')
  })
})

describe('Onglet Sauvegardes', () => {
  it('liste les emplacements et les copies, retire un emplacement, restaure après confirmation', async () => {
    const api = fakeApi({ gameSaves: async () => info(), gameSavesRestore: async () => ({ files: 7 }) })
    const g = game('hk', { fiche: { title: 'Hollow Knight' } })
    renderWithApp(
      <>
        <GameSavesTab game={g} />
        <DialogHost />
      </>,
      appState({ games: [g] })
    )
    expect(await screen.findByText('Registre de Windows · 10 Ko')).toBeTruthy()
    expect(screen.getByTitle('C:\\Users\\Moi\\AppData\\LocalLow\\Team Cherry\\Hollow Knight').textContent).toContain('Unity · 6 fichiers, 1,6 Mo')
    expect(screen.getByText('Retiré : pas sauvegardé')).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Ne plus sauvegarder cet emplacement' })[0])
    await waitFor(() => expect(api.updateGame).toHaveBeenCalledWith('hk', { saveIgnored: ['C:\\Users\\Moi\\AppData\\LocalLow\\Team Cherry\\Hollow Knight'] }))
    fireEvent.click(screen.getByRole('button', { name: /Remettre/ }))
    await waitFor(() => expect(api.updateGame).toHaveBeenCalledWith('hk', { saveIgnored: [] }))

    fireEvent.click(screen.getByRole('button', { name: 'Restaurer' }))
    // Fenêtre de confirmation : son bouton « Restaurer » est le dernier.
    await screen.findByText('Restaurer cette sauvegarde ?')
    expect(api.gameSavesRestore).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Restaurer' }).at(-1)!)
    await waitFor(() => expect(api.gameSavesRestore).toHaveBeenCalledWith('hk', '2026-12-21 21-08-54'))
  })

  it('jeu sans sauvegarde : le dit et propose d’ajouter un dossier', async () => {
    fakeApi({ gameSaves: async () => ({ roots: [], ignored: [], versions: [] }) })
    renderWithApp(<GameSavesTab game={game('valo')} />, appState())
    expect(await screen.findByText(/Aucune sauvegarde trouvée sur ce PC/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Ajouter un dossier/ })).toBeTruthy()
    expect((screen.getByRole('button', { name: /Sauvegarder/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})
