// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DialogHost } from '../components/Dialog'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { Storage } from './Storage'

const GB = 1024 ** 3
afterEach(cleanup)

const games = [
  game('gta', { fiche: { title: 'GTA V' }, sizeBytes: 95 * GB }),
  game('fifa', { fiche: { title: 'FIFA 23' }, sizeBytes: 46 * GB }),
  game('kart', { fiche: { title: 'Mario Kart 8' }, sizeBytes: 7 * GB, lastPlayedAt: Date.now() - 86_400_000, emulation: { system: 'switch' } as never })
]
const show = () => renderWithApp(<><DialogHost /><Storage /></>, appState({ games }))
const tile = (name: RegExp) => screen.getByRole('button', { name })

describe('Espace disque', () => {
  it('une case par jeu, filtrée selon qu’il a été lancé', () => {
    fakeApi()
    show()
    expect(tile(/^GTA V, 95,0 Go, jamais lancé/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Déjà joués' }))
    expect(screen.queryByRole('button', { name: /^GTA V/ })).toBeNull()
    expect(tile(/^Mario Kart 8/)).toBeTruthy()
  })

  it('plusieurs jeux : total à récupérer, une confirmation, puis un désinstalleur à la fois', async () => {
    const api = fakeApi({ uninstallGame: async () => 'uninstaller' })
    show()
    fireEvent.click(tile(/^GTA V/))
    fireEvent.click(tile(/^FIFA 23/))
    expect(screen.getByText('2 jeux choisis, 141,0 Go à récupérer')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Désinstaller' }))
    expect(api.uninstallGame).not.toHaveBeenCalled()
    const buttons = await screen.findAllByRole('button', { name: 'Désinstaller' })
    fireEvent.click(buttons.find((b) => b.closest('[role="dialog"], [role="alertdialog"]'))!)
    const next = await screen.findByRole('button', { name: 'Désinstaller le suivant' })
    expect(api.uninstallGame.mock.calls).toEqual([['gta']])
    fireEvent.click(next)
    await waitFor(() => expect(api.uninstallGame.mock.calls).toEqual([['gta'], ['fifa']]))
  })

  it('un jeu émulé ne propose pas de désinstallation', () => {
    fakeApi()
    show()
    fireEvent.click(tile(/^Mario Kart 8/))
    expect(screen.getByText('1 jeu émulé à supprimer à la main')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Désinstaller' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dossier' })).toBeTruthy()
  })
})
