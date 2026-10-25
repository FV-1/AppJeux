// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SECRET_MASK } from '@shared/secrets'
import { appState, fakeApi, renderWithApp } from '../../test/render'
import { Keys } from './KeysSettings'

afterEach(cleanup)

const saved = appState({}, { igdbClientId: 'id-public', igdbClientSecret: SECRET_MASK, steamGridDbKey: SECRET_MASK, steamApiKey: '', steamId: '' })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et tester' }))

describe('Paramètres › Clés API', () => {
  it('renvoie le masque tel quel pour une clé non retouchée (le processus principal la garde)', async () => {
    const api = fakeApi({ testKeys: async () => ({ igdb: true, steamGridDb: true, steam: null }) })
    renderWithApp(<Keys />, saved)
    save()
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalled())
    expect(api.updateSettings.mock.calls[0][0]).toMatchObject({ igdbClientId: 'id-public', igdbClientSecret: SECRET_MASK, steamGridDbKey: SECRET_MASK, steamApiKey: '' })
    expect(await screen.findAllByText('Connecté')).toHaveLength(2)
  })

  it('remplace le masque par la clé saisie, sans garder ses points', async () => {
    const api = fakeApi({ testKeys: async () => ({ igdb: true, steamGridDb: false, steam: null }) })
    renderWithApp(<Keys />, saved)
    const field = screen.getByLabelText('Clé API')
    expect(field).toHaveProperty('type', 'password')
    fireEvent.change(field, { target: { value: SECRET_MASK + 'nouvelle-cle' } })
    save()
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalled())
    expect(api.updateSettings.mock.calls[0][0].steamGridDbKey).toBe('nouvelle-cle')
    expect(await screen.findByText('Refusée')).toBeTruthy()
  })
})
