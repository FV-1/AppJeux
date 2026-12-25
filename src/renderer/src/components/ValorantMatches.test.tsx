// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ValorantMatch } from '@shared/types'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { StatusQuestion } from './StatusQuestion'
import { ValorantMatches } from './ValorantMatches'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const T = Date.UTC(2026, 11, 1)
const m = (i: number, o: Partial<ValorantMatch> = {}): ValorantMatch => ({ id: String(i), start: T + i * 3600_000, end: T + i * 3600_000 + 1800_000, map: 'Jam', mode: 'Bomb', agent: 'Cashew', won: i % 2 === 0, rounds: 20, ...o })

describe('Parties de VALORANT sur la fiche', () => {
  it('donne le bilan, les six dernières parties, puis toutes', () => {
    fakeApi()
    const { baseElement } = renderWithApp(<ValorantMatches matches={Array.from({ length: 8 }, (_, i) => m(i))} />, appState({}))
    expect(screen.getByText(/4 victoires sur 8 parties/)).toBeTruthy()
    const rows = () => baseElement.querySelectorAll('.valo-list li')
    expect(rows().length).toBe(6)
    expect(rows()[0].textContent).toContain('Défaite7 – 13LotusTejo')
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 8 parties' }))
    expect(rows().length).toBe(8)
  })
})

describe('« Terminé ou en pause ? » sur l’Accueil', () => {
  it('enregistre la réponse, ou reporte la question', () => {
    const updateGame = vi.fn(async () => undefined)
    fakeApi({ updateGame })
    const g = game('hades', { customName: 'Hades', playtimeSec: 7200, lastPlayedAt: Date.now() - 45 * 86_400_000 })
    renderWithApp(<StatusQuestion games={[g]} />, appState({ games: [g] }))
    fireEvent.click(screen.getByRole('button', { name: 'En pause' }))
    expect(updateGame).toHaveBeenLastCalledWith('hades', { status: 'paused' })
    fireEvent.click(screen.getByRole('button', { name: 'J’y joue encore' }))
    expect(updateGame).toHaveBeenLastCalledWith('hades', { statusAskedAt: expect.any(Number) })
  })
})
