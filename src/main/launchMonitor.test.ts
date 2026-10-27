import { afterEach, describe, expect, it, vi } from 'vitest'
import { LaunchMonitor, type LaunchGameWindow } from './launchMonitor'

const gameWindow = (patch: Partial<LaunchGameWindow> = {}): LaunchGameWindow => ({ handle: '42', pid: 7, title: 'Le jeu', width: 1280, height: 720, foreground: false, blocked: false, ...patch })
function fixture(probe = vi.fn<() => Promise<LaunchGameWindow | null>>().mockResolvedValue(null), limit = 180_000) {
  const deps = { probe, focused: vi.fn(() => true), focus: vi.fn(async () => true), ready: vi.fn(), waiting: vi.fn(), timeout: vi.fn() }
  const monitor = new LaunchMonitor(deps, limit)
  monitor.start()
  return { monitor, ...deps }
}
afterEach(() => vi.useRealTimers())

describe('Launch transition readiness', () => {
  it('waits for a stable visible game window, ignores small splash windows and resets on resize', async () => {
    vi.useFakeTimers()
    const f = fixture()
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.ready).not.toHaveBeenCalled()
    f.probe.mockResolvedValue(gameWindow({ width: 400, height: 250 }))
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.focus).not.toHaveBeenCalled()
    f.probe.mockResolvedValue(gameWindow())
    await vi.advanceTimersByTimeAsync(500)
    f.probe.mockResolvedValue(gameWindow({ width: 1920, height: 1080 }))
    await vi.advanceTimersByTimeAsync(500)
    expect(f.ready).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.focus).toHaveBeenCalledExactlyOnceWith(7)
    expect(f.ready).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(f.ready).toHaveBeenCalledOnce()
  })

  it('keeps waiting on an emulator dialog, an error or a hung window', async () => {
    vi.useFakeTimers()
    const f = fixture(vi.fn().mockResolvedValue(gameWindow({ blocked: true })))
    await vi.advanceTimersByTimeAsync(2000)
    f.probe.mockResolvedValue(gameWindow({ title: 'Game Launcher' }))
    await vi.advanceTimersByTimeAsync(2000)
    f.probe.mockResolvedValue(gameWindow({ title: 'Erreur du jeu' }))
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.focus).not.toHaveBeenCalled()
    expect(f.ready).not.toHaveBeenCalled()
    f.monitor.stop()
  })

  it('hands off without moving focus when the game is foreground or the user has switched applications', async () => {
    vi.useFakeTimers()
    const f = fixture(vi.fn().mockResolvedValue(gameWindow({ foreground: true })))
    await vi.advanceTimersByTimeAsync(1500)
    expect(f.ready).toHaveBeenCalledOnce()
    expect(f.focus).not.toHaveBeenCalled()
    const other = fixture(vi.fn().mockResolvedValue(gameWindow()))
    other.focused.mockReturnValue(false)
    await vi.advanceTimersByTimeAsync(1500)
    expect(other.ready).toHaveBeenCalledOnce()
    expect(other.focus).not.toHaveBeenCalled()
  })

  it('provides a slow-start state and a bounded fallback even when native probes fail', async () => {
    vi.useFakeTimers()
    const f = fixture(vi.fn().mockRejectedValue(new Error('Helper unavailable')), 25_000)
    await vi.advanceTimersByTimeAsync(21_000)
    expect(f.waiting).toHaveBeenCalledOnce()
    expect(f.ready).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(f.timeout).toHaveBeenCalledOnce()
    expect(f.focus).not.toHaveBeenCalled()
  })

  it('does not uncover the desktop when Windows refuses foreground transfer', async () => {
    vi.useFakeTimers()
    const f = fixture(vi.fn().mockResolvedValue(gameWindow()), 25_000)
    f.focus.mockResolvedValue(false)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f.ready).not.toHaveBeenCalled()
    f.focus.mockResolvedValue(true)
    await vi.advanceTimersByTimeAsync(250)
    expect(f.ready).toHaveBeenCalledOnce()
  })

  it('discards a pending probe after Escape, session end or shutdown', async () => {
    vi.useFakeTimers()
    let resolve!: (window: LaunchGameWindow | null) => void
    const f = fixture(vi.fn(() => new Promise<LaunchGameWindow | null>(r => { resolve = r })))
    f.monitor.stop()
    resolve(gameWindow())
    await vi.advanceTimersByTimeAsync(30_000)
    expect(f.ready).not.toHaveBeenCalled()
    expect(f.focus).not.toHaveBeenCalled()
    expect(f.waiting).not.toHaveBeenCalled()
    expect(f.timeout).not.toHaveBeenCalled()
  })

  it('keeps the exit deadline independent of a native query that never answers', async () => {
    vi.useFakeTimers()
    const f = fixture(vi.fn(() => new Promise<LaunchGameWindow | null>(() => {})), 25_000)
    await vi.advanceTimersByTimeAsync(21_000)
    expect(f.waiting).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(f.timeout).toHaveBeenCalledOnce()
  })
})
