// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { DiskCity } from './DiskCity'
import { appState, game, renderWithApp } from '../test/render'

const GB = 1024 ** 3

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

describe('DiskCity', () => {
  const games = [
    game('lethal', { fiche: { title: 'Lethal Company' }, sizeBytes: 1.7 * GB, playtimeSec: 15600, lastPlayedAt: Date.now() - 3_600_000 }),
    game('daysgone', { fiche: { title: 'Days Gone' }, sizeBytes: 59.8 * GB }),
    game('absent', { fiche: { title: 'Absent' }, sizeBytes: 5 * GB, missing: true })
  ]

  it('un immeuble par jeu installé, le plus haut choisi d’abord', () => {
    renderWithApp(<DiskCity />, appState({ games }))
    expect(screen.getByRole('button', { name: 'Days Gone, 59,8 Go' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Lethal Company, 1,7 Go' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Absent/ })).toBeNull()
    const panel = screen.getByRole('complementary', { name: 'Immeuble Days Gone' })
    expect(within(panel).getByText('30 étages')).toBeTruthy()
    expect(screen.getByText('1 sur 2')).toBeTruthy()
  })

  it('clic sur un immeuble : sa fiche dans le panneau', () => {
    renderWithApp(<DiskCity />, appState({ games }))
    fireEvent.click(screen.getByRole('button', { name: 'Lethal Company, 1,7 Go' }))
    const panel = screen.getByRole('complementary', { name: 'Immeuble Lethal Company' })
    expect(within(panel).getByText('4 h 20')).toBeTruthy()
    expect(within(panel).getByText(/Les lumières sont allumées/)).toBeTruthy()
  })

  it('zoome avec les boutons et la molette, puis revient à la ville entière', () => {
    const { container } = renderWithApp(<DiskCity />, appState({ games }))
    const view = container.querySelector<HTMLElement>('.city-view')!
    expect(view.style.transform).toContain('scale(1.000)')
    expect(screen.queryByRole('button', { name: 'Ville entière' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Zoomer' }))
    expect(view.style.transform).toContain('scale(1.600)')
    fireEvent.wheel(container.querySelector('.city-stage')!, { deltaY: -100 })
    expect(view.style.transform).toContain('scale(1.916)')
    fireEvent.click(screen.getByRole('button', { name: 'Ville entière' }))
    expect(view.style.transform).toContain('scale(1.000)')
  })

  it('rien sans jeu installé', () => {
    const { container } = renderWithApp(<DiskCity />, appState({ games: [] }))
    expect(container.querySelector('.city')).toBeNull()
  })
})
