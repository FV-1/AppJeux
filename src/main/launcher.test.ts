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
})
