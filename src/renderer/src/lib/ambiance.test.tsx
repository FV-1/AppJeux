// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ambiance } from '../components/Ambiance'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { ambianceOpacity, useAmbiance, useAmbianceFocus, useAmbianceTarget, type Rgb } from './ambiance'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const BLUE: Rgb = [0, 151, 255] // Hollow Knight
const GREEN: Rgb = [99, 255, 0] // Alien: Isolation
const VIOLET: Rgb = [101, 0, 255] // Celeste

describe('ambianceOpacity', () => {
  it('rien sans couleur ou ambiance désactivée', () => {
    expect(ambianceOpacity(null, 'light')).toBe(0)
    expect(ambianceOpacity(BLUE, 'off')).toBe(0)
  })

  it('légère ≈ 16 % et marquée ≈ 30 % pour un bleu de clarté moyenne', () => {
    expect(ambianceOpacity(BLUE, 'light')).toBeGreaterThan(0.15)
    expect(ambianceOpacity(BLUE, 'light')).toBeLessThan(0.17)
    expect(ambianceOpacity(BLUE, 'strong')).toBeGreaterThan(0.29)
    expect(ambianceOpacity(BLUE, 'strong')).toBeLessThan(0.32)
  })

  it('atténue les couleurs claires et renforce les sombres, sans dépasser 60 %', () => {
    expect(ambianceOpacity(GREEN, 'light')).toBeLessThan(ambianceOpacity(BLUE, 'light'))
    expect(ambianceOpacity(VIOLET, 'light')).toBeGreaterThan(ambianceOpacity(BLUE, 'light'))
    expect(ambianceOpacity([0, 0, 40], 'strong')).toBeLessThanOrEqual(0.6)
  })
})

describe('useAmbiance', () => {
  it('suit le jeu de la page affichée et s’efface quand elle se ferme', () => {
    const page = renderHook(({ id }) => useAmbiance(id), { initialProps: { id: 'hk' as string | undefined } })
    const target = renderHook(() => useAmbianceTarget())
    expect(target.result.current).toBe('hk')
    page.rerender({ id: 'celeste' })
    expect(target.result.current).toBe('celeste')
    page.unmount()
    expect(target.result.current).toBeNull()
  })
})

describe('useAmbianceFocus', () => {
  function Page() {
    const focus = useAmbianceFocus('featured')
    return (
      <div data-testid="page" {...focus}>
        <button data-id="lethal">Lethal Company</button>
        <p>Texte</p>
      </div>
    )
  }

  it('passe au jeu survolé après un court arrêt et revient au jeu mis en avant', () => {
    vi.useFakeTimers()
    const target = renderHook(() => useAmbianceTarget())
    renderWithApp(<Page />, appState())
    expect(target.result.current).toBe('featured')
    fireEvent.pointerOver(screen.getByText('Lethal Company'))
    act(() => void vi.advanceTimersByTime(100))
    expect(target.result.current).toBe('featured')
    act(() => void vi.advanceTimersByTime(250))
    expect(target.result.current).toBe('lethal')
    fireEvent.pointerOver(screen.getByText('Texte'))
    act(() => void vi.advanceTimersByTime(900))
    expect(target.result.current).toBe('featured')
  })
})

describe('Ambiance', () => {
  function Show({ id }: { id: string }) {
    useAmbiance(id)
    return null
  }

  it('prend la couleur de la jaquette du jeu affiché', async () => {
    fakeApi({ coverColor: async () => BLUE })
    const g = game('hk', { fiche: { title: 'Hollow Knight', cover: 'appjeux://img/hk/jaquette.jpg' } })
    const { container } = renderWithApp(
      <>
        <Ambiance />
        <Show id="hk" />
      </>,
      appState({ games: [g] })
    )
    const layer = container.querySelector<HTMLElement>('.ambiance')!
    await waitFor(() => expect(layer.style.backgroundColor).toBe('rgb(0, 151, 255)'))
    expect(Number(layer.style.opacity)).toBeCloseTo(ambianceOpacity(BLUE, 'light'), 3)
  })

  it('reste invisible quand l’ambiance est désactivée', async () => {
    const coverColor = vi.fn(async () => BLUE)
    fakeApi({ coverColor })
    const g = game('hk2', { fiche: { title: 'Hollow Knight', cover: 'appjeux://img/hk2/jaquette.jpg' } })
    const { container } = renderWithApp(
      <>
        <Ambiance />
        <Show id="hk2" />
      </>,
      appState({ games: [g] }, { ambiance: 'off' })
    )
    await act(async () => undefined)
    expect(container.querySelector<HTMLElement>('.ambiance')!.style.opacity).toBe('0')
    expect(coverColor).not.toHaveBeenCalled()
  })
})
