// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('./visibility', () => ({ useAppVisible: () => true }))
vi.mock('./dualsense', () => ({ dualSensePulse: vi.fn(), dualSenseRumble: vi.fn(), onDualSenseStatus: () => () => undefined }))
import { glyph, HOLD_MENU_MS, keyToAction, useGamepad, type PadAction } from './gamepad'

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
const START = 9
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [{ id: 'manette', buttons, axes: [0, 0, 0, 0] }] })
})
afterEach(() => {
  vi.useRealTimers()
  for (const b of buttons) b.pressed = false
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
