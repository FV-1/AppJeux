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

describe('SessionTracker avec une sonde (jeu émulé)', () => {
  it('confirme le lancement au premier passage, une seule fois, et termine quand la sonde ne voit plus le jeu', async () => {
    vi.useFakeTimers()
    const start = Date.now()
    // Émulateur ouvert, jeu pas encore affiché, puis affiché 3 tours, puis revenu à la liste des jeux.
    const answers = [false, false, true, true, true, false, false]
    const onEnd = vi.fn()
    const t = new SessionTracker(game, start, onEnd, 60_000, 1000)
    t.probe = async () => answers.shift() ?? false
    const seen = vi.fn()
    t.onSeen = seen
    t.start()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(list).not.toHaveBeenCalled()
    expect(seen).toHaveBeenCalledTimes(1)
    expect(seen.mock.calls[0][0]).toBe(start + 3000)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd.mock.calls[0]).toEqual([start + 5000 + 500, true])
  })

  it('jeu jamais affiché : fin sans Session au bout du délai de grâce', async () => {
    vi.useFakeTimers()
    const onEnd = vi.fn()
    const t = new SessionTracker(game, Date.now(), onEnd, 10_000, 1000)
    t.probe = async () => false
    const seen = vi.fn()
    t.onSeen = seen
    t.start()
    await vi.advanceTimersByTimeAsync(15_000)
    expect(seen).not.toHaveBeenCalled()
    expect(onEnd.mock.calls[0][1]).toBe(false)
  })

  it('reconnaît seulement le programme choisi par matcher', () => {
    const t = new SessionTracker(game, 0, vi.fn())
    t.matcher = (p) => p.ProcessId === 7
    expect(t.matches(raft)).toBe(false)
    expect(t.matches({ ...raft, ProcessId: 7 })).toBe(true)
  })
})
