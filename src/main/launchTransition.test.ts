import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const native = vi.hoisted(() => ({ focus: vi.fn(async () => true), created: [] as any[], ready: true }))
vi.mock('electron', () => ({
  screen: { getPrimaryDisplay: () => ({ bounds: { x: 1920, y: 0, width: 1920, height: 1080 } }), getDisplayMatching: () => ({ bounds: { x: 1920, y: 0, width: 1920, height: 1080 } }) },
  BrowserWindow: class extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), { ipc: new EventEmitter(), mainFrame: {}, setWindowOpenHandler: vi.fn(), send: vi.fn(), loadURL: vi.fn(async (_url: string) => { if (native.ready) queueMicrotask(() => this.webContents.ipc.emit('launch-screen-ready', { senderFrame: this.webContents.mainFrame })) }) })
    destroyed = false
    show = vi.fn()
    loadURL = (url: string) => this.webContents.loadURL(url)
    setIgnoreMouseEvents = vi.fn()
    isFocused = () => true
    getNativeWindowHandle = () => { const handle = Buffer.alloc(8); handle.writeBigUInt64LE(99n); return handle }
    isDestroyed = () => this.destroyed
    destroy = vi.fn(() => { this.destroyed = true; this.emit('closed') })
    constructor(public options: unknown) { super(); native.created.push(this) }
  }
}))
vi.mock('./xinput', () => ({ focusLaunchGame: native.focus }))
const { LaunchTransition } = await import('./launchTransition')
afterEach(() => { native.created.length = 0; native.ready = true; vi.useRealTimers(); vi.clearAllMocks() })

describe('Launch transition window lifecycle', () => {
  it('shows a sandboxed fullscreen surface on the launcher display and accepts only its own main-frame exit', async () => {
    const reveal = vi.fn(async () => {})
    const transition = new LaunchTransition(vi.fn(), reveal)
    expect(await transition.show({ title: 'Le jeu' }, null)).toBe(true)
    const w = native.created[0]
    expect(w.options).toMatchObject({ x: 1920, fullscreen: true, skipTaskbar: true, webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true } })
    expect(w.options.alwaysOnTop).toBeUndefined()
    expect(w.show).toHaveBeenCalledOnce()
    w.webContents.ipc.emit('launch-screen-dismiss', { senderFrame: {} })
    expect(w.destroy).not.toHaveBeenCalled()
    w.webContents.ipc.emit('launch-screen-dismiss', { senderFrame: w.webContents.mainFrame })
    expect(w.destroy).toHaveBeenCalledOnce()
    expect(reveal).toHaveBeenCalledOnce()
  })

  it('does not show or hold a loading window if its renderer never becomes ready', async () => {
    vi.useFakeTimers()
    native.ready = false
    const transition = new LaunchTransition(vi.fn(), vi.fn())
    const result = transition.show({ title: 'Le jeu' }, null)
    await vi.advanceTimersByTimeAsync(3100)
    expect(await result).toBe(false)
    expect(native.created[0].show).not.toHaveBeenCalled()
    expect(native.created[0].destroy).toHaveBeenCalledOnce()
  })

  it('releases the surface on Escape, stops pending checks, and leaves no transition after shutdown', async () => {
    vi.useFakeTimers()
    const transition = new LaunchTransition(vi.fn(), vi.fn())
    await transition.show({ title: 'Le jeu' }, null)
    const w = native.created[0]
    const probe = vi.fn(async () => null)
    transition.watch(probe)
    const event = { preventDefault: vi.fn() }
    w.webContents.emit('before-input-event', event, { type: 'keyDown', key: 'Escape' })
    await vi.advanceTimersByTimeAsync(2000)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(w.destroy).toHaveBeenCalledOnce()
    expect(probe).toHaveBeenCalledOnce()
    await transition.show({ title: 'Autre jeu' }, null)
    transition.dismiss(true)
    transition.destroy()
    expect(native.created[1].isDestroyed()).toBe(true)
  })
})
