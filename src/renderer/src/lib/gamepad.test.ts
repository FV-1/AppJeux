// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./visibility', () => ({ useAppVisible: () => true }))
vi.mock('./dualsense', () => ({ dualSensePulse: vi.fn(), dualSenseRumble: vi.fn(), onDualSenseStatus: () => () => undefined }))
import { glyph, HOLD_MENU_MS, keyToAction, useGamepad, type PadAction } from './gamepad'

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
const START = 9
beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'manette', buttons, axes: [0, 0, 0, 0] }] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const b of buttons) b.pressed = false
})

describe('AppJeux visible mais pas au premier plan (jeu en cours)', () => {
  it('ignore la manette, puis attend le relâchement des boutons au retour', () => {
    const got: PadAction[] = []
    renderHook(() => useGamepad((a) => got.push(a)))
    const focus = vi.mocked(document.hasFocus)
    focus.mockReturnValue(false)
    buttons[13].pressed = true
    buttons[START].pressed = true
    vi.advanceTimersByTime(HOLD_MENU_MS + 400)
    expect(got).toEqual([])
    focus.mockReturnValue(true)
    vi.advanceTimersByTime(HOLD_MENU_MS + 400)
    expect(got).toEqual([])
    buttons[13].pressed = false
    buttons[START].pressed = false
    vi.advanceTimersByTime(50)
    expect(got).toEqual([])
    buttons[13].pressed = true
    vi.advanceTimersByTime(50)
    expect(got).toEqual(['down'])
  })

  it('☰ enfoncé au moment où le jeu passe devant n’ouvre rien', () => {
    const got: PadAction[] = []
    renderHook(() => useGamepad((a) => got.push(a)))
    buttons[START].pressed = true
    vi.advanceTimersByTime(100)
    vi.mocked(document.hasFocus).mockReturnValue(false)
    vi.advanceTimersByTime(50)
    buttons[START].pressed = false
    vi.advanceTimersByTime(50)
    vi.mocked(document.hasFocus).mockReturnValue(true)
    vi.advanceTimersByTime(50)
    expect(got).toEqual([])
  })
})

describe('☰ de la manette', () => {
  it('appui court : « start » au relâchement ; maintenu : « menu », sans « start » au relâchement', () => {
    const got: PadAction[] = []
    renderHook(() => useGamepad((a) => got.push(a)))
    buttons[START].pressed = true
    vi.advanceTimersByTime(100)
    expect(got).toEqual([])
    buttons[START].pressed = false
    vi.advanceTimersByTime(50)
    expect(got).toEqual(['start'])
    buttons[START].pressed = true
    vi.advanceTimersByTime(HOLD_MENU_MS + 100)
    expect(got).toEqual(['start', 'menu'])
    buttons[START].pressed = false
    vi.advanceTimersByTime(50)
    expect(got).toEqual(['start', 'menu'])
  })

  it('au clavier : M (ou Origine) ouvre le menu rapide, F10 fait ☰', () => {
    expect(keyToAction(new KeyboardEvent('keydown', { key: 'm' }))).toBe('menu')
    expect(keyToAction(new KeyboardEvent('keydown', { key: 'Home' }))).toBe('menu')
    expect(keyToAction(new KeyboardEvent('keydown', { key: 'F10' }))).toBe('start')
  })

  it('le bouton du menu porte le nom de la manette', () => {
    expect(glyph('Guide', 'ps')).toBe('PS')
    expect(glyph('Guide', 'xbox')).toBe('Xbox')
    expect(glyph('LT RT', 'ps')).toBe('L2 R2')
  })
})
