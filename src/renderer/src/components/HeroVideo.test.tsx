// @vitest-environment jsdom
import { act, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { HeroVideo } from './Media'

const W = 32
const H = 18
const black = () => new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : 0))
const game = () => new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37) % 251))
let next = black()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({ drawImage: () => {}, getImageData: () => ({ data: next }) }) as unknown as CanvasRenderingContext2D
  )
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const playing = (v: HTMLVideoElement, duration: number) => {
  Object.defineProperty(v, 'paused', { configurable: true, get: () => false })
  Object.defineProperty(v, 'readyState', { configurable: true, get: () => 4 })
  Object.defineProperty(v, 'duration', { configurable: true, get: () => duration })
  fireEvent.loadedMetadata(v)
  fireEvent.playing(v)
}

describe('Vidéo de fond des bannières', () => {
  it('reste masquée pendant les logos et apparaît sur les images du jeu', () => {
    fakeApi()
    const { container } = renderWithApp(<HeroVideo trailer={{ name: 'Bande-annonce', thumb: '', hls: 'https://exemple.test/t.m3u8' }} />, appState({}, { heroVideo: true }))
    const v = container.querySelector('video')!
    playing(v, 64.8)
    // Le début (logos, classification d'âge) est sauté.
    expect(v.currentTime).toBeCloseTo(9.72)
    next = black()
    act(() => void vi.advanceTimersByTime(1000))
    expect(v.className).toBe('hero-video skip')
    next = game()
    act(() => void vi.advanceTimersByTime(250))
    expect(v.className).toBe('hero-video skip')
    act(() => void vi.advanceTimersByTime(250))
    expect(v.className).toBe('hero-video ready')
    // Carton au milieu de la bande-annonce (logo du studio) : effacée aussitôt.
    next = black()
    act(() => void vi.advanceTimersByTime(250))
    expect(v.className).toBe('hero-video skip')
  })

  it('repart au début du passage choisi au lieu de rejouer le carton final', () => {
    fakeApi()
    const { container } = renderWithApp(<HeroVideo trailer={{ name: 'Bande-annonce', thumb: '', hls: 'https://exemple.test/t.m3u8' }} />, appState({}, { heroVideo: true }))
    const v = container.querySelector('video')!
    playing(v, 100)
    v.currentTime = 76
    fireEvent.timeUpdate(v)
    expect(v.currentTime).toBe(15)
  })

  it('fait partir les boucles suivantes après un logo repéré au début du passage', () => {
    fakeApi()
    const { container } = renderWithApp(<HeroVideo trailer={{ name: 'Bande-annonce', thumb: '', hls: 'https://exemple.test/t.m3u8' }} />, appState({}, { heroVideo: true }))
    const v = container.querySelector('video')!
    playing(v, 64.8)
    v.currentTime = 13.5
    next = black()
    act(() => void vi.advanceTimersByTime(250))
    v.currentTime = 30
    act(() => void vi.advanceTimersByTime(250))
    v.currentTime = 49
    fireEvent.timeUpdate(v)
    expect(v.currentTime).toBe(14)
  })
})
