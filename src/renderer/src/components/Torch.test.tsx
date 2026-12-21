// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Game } from '@shared/types'
import { Torch } from './Torch'
import { appState, game, renderWithApp } from '../test/render'

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const alien = game('alien', { fiche: { title: 'Alien: Isolation', themes: ['Science-fiction', 'Horreur'] } })
const hollow = game('hk', { fiche: { title: 'Hollow Knight', themes: ['Fantastique'] } })
const show = (g: Game, horrorTorch?: boolean) =>
  renderWithApp(
    <div className="main">
      <Torch game={g} />
    </div>,
    appState({ games: [g] }, horrorTorch === undefined ? {} : { horrorTorch })
  )

describe('Torch', () => {
  it('plonge la fiche d’un jeu d’horreur dans le noir', () => {
    const { container } = show(alien)
    expect(container.querySelector('.torch-dark')).not.toBeNull()
    expect(screen.getByLabelText('Batterie de la lampe : 100 %')).toBeTruthy()
  })

  it('ne fait rien sur un autre jeu, ni quand le réglage est coupé', () => {
    expect(show(hollow).container.querySelector('.torch')).toBeNull()
    cleanup()
    expect(show(alien, false).container.querySelector('.torch')).toBeNull()
  })

  it('la batterie se vide, se recharge, et « Allumer la lumière » rend la fiche normale', () => {
    vi.useFakeTimers()
    const { container } = show(alien)
    act(() => void vi.advanceTimersByTime(9000))
    expect(screen.getByLabelText('Batterie de la lampe : 90 %')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(screen.getByLabelText('Batterie de la lampe : 100 %')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Allumer la lumière' }))
    expect(container.querySelector('.torch')).toBeNull()
  })
})
