import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '@shared/types'

const list = vi.fn()
vi.mock('./windows', () => ({ listProcesses: () => list(), powershell: vi.fn() }))
const { SessionTracker } = await import('./launcher')

const game = { folder: 'D:\\Jeux\\Raft', exe: 'Raft.exe', watchProcess: '' } as Game
const raft = { ProcessId: 1, Name: 'Raft.exe', ExecutablePath: 'D:\\Jeux\\Raft\\Raft.exe' }

afterEach(() => {
  vi.useRealTimers()
  list.mockReset()
})

describe('SessionTracker', () => {
  it('signale un jeu qui n’a jamais démarré', async () => {
    vi.useFakeTimers()
    list.mockResolvedValue([])
    const onEnd = vi.fn()
    new SessionTracker(game, Date.now(), onEnd, 10_000, 1000).start()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd.mock.calls[0][1]).toBe(false)
  })

  it('termine une seule fois même si la liste des programmes est plus lente que l’intervalle', async () => {
    vi.useFakeTimers()
    let calls = 0
    // Premier tour : le jeu tourne ; ensuite il est fermé, et chaque lecture prend 2,5 intervalles.
    list.mockImplementation(() => new Promise((r) => setTimeout(() => r(calls++ ? [] : [raft]), 2500)))
    const onEnd = vi.fn()
    new SessionTracker(game, Date.now(), onEnd, 0, 1000).start()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd.mock.calls[0][1]).toBe(true)
  })

  it('date la fin entre le dernier passage du jeu et le premier où il manque, et signale chaque passage', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    let calls = 0
    list.mockImplementation(async () => (calls++ < 3 ? [raft] : []))
    const onEnd = vi.fn()
    const t = new SessionTracker(game, start, onEnd, 0, 1000)
    const alive = vi.fn()
    t.onAlive = alive
    t.start()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(alive).toHaveBeenCalledTimes(3)
    // Vu pour la dernière fois à +3 s, absent à +4 s : fin comptée à +3,5 s.
    expect(onEnd).toHaveBeenCalledWith(start + 3500, true)
  })

  it('ne compte pas la mise en veille signalée du PC', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    list.mockResolvedValue([raft])
    const t = new SessionTracker(game, start, vi.fn(), 0, 1000)
    const pause = vi.fn()
    t.onPause = pause
    t.start()
    await vi.advanceTimersByTimeAsync(3000)
    t.suspend(start + 3200)
    // Huit heures de veille : les minuteries ne tournent pas, l'horloge avance.
    vi.setSystemTime(start + 8 * 3600_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(pause).toHaveBeenCalledTimes(1)
    expect(pause.mock.calls[0][0]).toBe(start + 3200)
    expect(pause.mock.calls[0][1]).toBeGreaterThanOrEqual(start + 8 * 3600_000)
  })

  it('repère un réveil de veille non signalée (trou entre deux tours)', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    list.mockResolvedValue([raft])
    const t = new SessionTracker(game, start, vi.fn(), 0, 1000)
    const pause = vi.fn()
    t.onPause = pause
    t.start()
    await vi.advanceTimersByTimeAsync(2000)
    vi.setSystemTime(start + 3600_000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(pause).toHaveBeenCalledTimes(1)
    expect(pause.mock.calls[0][0]).toBe(start + 2500)
  })

  it('cesse de compter pendant une inactivité, puis reprend', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    list.mockResolvedValue([raft])
    let idle = 0
    const t = new SessionTracker(game, start, vi.fn(), 0, 1000)
    t.idleLimitSec = 60
    t.idleSeconds = () => idle
    const pause = vi.fn()
    t.onPause = pause
    t.start()
    await vi.advanceTimersByTimeAsync(2000)
    idle = 120
    await vi.advanceTimersByTimeAsync(3000)
    expect(pause).not.toHaveBeenCalled()
    idle = 0
    await vi.advanceTimersByTimeAsync(1000)
    expect(pause).toHaveBeenCalledTimes(1)
    // Dernière action vue 120 s avant le tour de +3 s.
    expect(pause.mock.calls[0][0]).toBe(start + 3000 - 120_000)
  })
})
