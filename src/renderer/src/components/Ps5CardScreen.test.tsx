// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeApi } from '../test/api'
import type { Game } from '@shared/types'
import type { Verdict } from '@shared/compat'
import type { LegendItem } from '../lib/padLegend'
import { Ps5CardScreen, STRIP_MS, verdictReason, type CollectionChoice, type Ps5CardCommand, type Ps5CardKind } from './Ps5CardScreen'

const game = (patch: Partial<Game> = {}): Game => ({ id: 'jeu', folder: 'C:\\Jeux\\Jeu', addedAt: 0, playtimeSec: 0, sessions: [], ...patch }) as unknown as Game

function screenOf(kind: Ps5CardKind, g: Game, collections: CollectionChoice[] = []) {
  const onLegend = vi.fn<(items: LegendItem[]) => void>()
  const props = { kind, game: g, serie: null, collections, onLegend, play: () => undefined }
  const r = render(<Ps5CardScreen {...props} command={null} />)
  let n = 0
  const press = (key: Ps5CardCommand['key']) => act(() => r.rerender(<Ps5CardScreen {...props} command={{ key, n: ++n }} />))
  const legend = () => onLegend.mock.calls.at(-1)?.[0].map(([, , label]) => label)
  return { ...r, press, legend }
}

afterEach(() => vi.useRealTimers())
/** Laisse arriver la liste des vidéos (promesses en chaîne). */
const flush = async () => {
  for (let k = 0; k < 5; k++) await act(async () => undefined)
}

/** Vidéos renvoyées pour les jeux (aucune par défaut). */
const trailers = vi.fn<(id: string) => Promise<unknown[]>>(async () => [])
beforeEach(() => void fakeApi({ gameTrailers: (id: string) => trailers(id) }))
HTMLMediaElement.prototype.play = vi.fn(async () => undefined)
HTMLMediaElement.prototype.pause = vi.fn()

describe('Écran de la carte Collections', () => {
  it('↓ puis A coche ou décoche la collection choisie, X la renomme ; la légende suit la ligne', () => {
    const faire = { key: 'a', label: 'A faire', checked: false, run: vi.fn(), alt: vi.fn() }
    const tester = { key: 'b', label: 'tester', checked: true, run: vi.fn(), alt: vi.fn() }
    const nouvelle = { key: 'nouvelle', label: '+ Nouvelle collection', run: vi.fn() }
    const { container, press, legend } = screenOf('collections', game(), [faire, tester, nouvelle])
    expect(container.textContent).toContain('Dans 1 collection')
    expect(legend()).toEqual(['Cocher', 'Renommer', 'Retour'])
    press('down')
    expect(legend()).toEqual(['Décocher', 'Renommer', 'Retour'])
    press('a')
    expect(tester.run).toHaveBeenCalledTimes(1)
    press('x')
    expect(tester.alt).toHaveBeenCalledTimes(1)
    press('down')
    expect(legend()).toEqual(['Créer', 'Retour'])
    expect(container.querySelector('.ps5-cv-row.focus')?.textContent).toBe('Nouvelle collection')
    // Une touche qui ne sert pas ici (LB) ne fait rien.
    press('lb')
    expect(container.querySelector('.ps5-cv-row.focus')?.textContent).toBe('Nouvelle collection')
  })
})

describe('Écran de la carte Captures', () => {
  it('← → changent de capture en boucle ; la bande de vignettes se cache après un moment', async () => {
    vi.useFakeTimers()
    const g = game({ fiche: { screenshots: ['1.jpg', '2.jpg', '3.jpg'], genres: [], developers: [], publishers: [] } as unknown as Game['fiche'] })
    const { container, press, legend } = screenOf('captures', g)
    // Rien ne s'affiche avant de savoir s'il y a des vidéos (elles passent devant les images).
    expect(container.querySelector('.ps5-cv-count')).toBeNull()
    await flush()
    expect(container.querySelector('.ps5-cv-count')?.textContent).toBe('1 / 3')
    expect(legend()).toEqual(['Image', 'Retour'])
    press('left')
    expect(container.querySelector('.ps5-cv-count')?.textContent).toBe('3 / 3')
    expect(container.querySelector('.ps5-cv-shot')?.getAttribute('src')).toBe('3.jpg')
    expect(container.querySelector('.ps5-cv-strip.hide')).toBeNull()
    act(() => vi.advanceTimersByTime(STRIP_MS + 10))
    expect(container.querySelector('.ps5-cv-strip.hide')).toBeTruthy()
    press('right')
    expect(container.querySelector('.ps5-cv-count')?.textContent).toBe('1 / 3')
    expect(container.querySelector('.ps5-cv-strip.hide')).toBeNull()
  })

  it('les vidéos du jeu passent avant les captures : A met en pause, LT RT avancent ou reculent', async () => {
    trailers.mockResolvedValueOnce([{ name: 'Bande-annonce', thumb: 't.jpg', hls: 'v.m3u8' }, { name: 'Sans flux', thumb: 'y.jpg', youtube: 'abc' }])
    const g = game({ id: 'avec-video', fiche: { screenshots: ['1.jpg', '2.jpg'], genres: [], developers: [], publishers: [] } as unknown as Game['fiche'] })
    const { container, press, legend } = screenOf('captures', g)
    await flush()
    expect(container.querySelector('.ps5-cv-count')?.textContent).toBe('Bande-annonce1 / 3')
    expect(container.querySelector('video.ps5-cv-video')?.getAttribute('poster')).toBe('t.jpg')
    expect(container.querySelectorAll('.ps5-cv-strip button.video')).toHaveLength(1)
    expect(legend()).toEqual(['Pause', '± 10 s', 'Média', 'Retour'])
    press('a')
    expect(legend()).toEqual(['Lecture', '± 10 s', 'Média', 'Retour'])
    press('right')
    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('.ps5-cv-shot')?.getAttribute('src')).toBe('1.jpg')
    expect(legend()).toEqual(['Image', 'Retour'])
  })
})

describe('Config requise : explication du verdict', () => {
  const check = (kind: Verdict['checks'][number]['kind'], level: Verdict['level'], rec?: string) => ({ kind, level, confidence: 'high' as const, have: '', min: 'x', rec })
  it('dit pourquoi le verdict s’arrête au minimum', () => {
    expect(verdictReason({ level: 'min', confidence: 'high', checks: [check('cpu', 'min')] }, false)).toBe('Au niveau du minimum, sans grande marge : processeur. Le jeu ne publie pas de config recommandée.')
    expect(verdictReason({ level: 'min', confidence: 'high', checks: [check('gpu', 'min', 'y'), check('cpu', 'rec', 'y')] }, true)).toBe('En dessous de la config recommandée : carte graphique.')
    expect(verdictReason({ level: 'below', confidence: 'high', checks: [check('ram', 'below')] }, true)).toBe('En dessous du minimum : mémoire vive.')
    expect(verdictReason({ level: 'rec', confidence: 'high', checks: [] }, true)).toBeUndefined()
  })
})
