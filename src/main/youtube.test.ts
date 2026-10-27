import { describe, expect, it, vi } from 'vitest'
import type { Session } from 'electron'
import { installYoutubeIdentity } from './youtube'

describe('YouTube desktop identity', () => {
  it('identifies only embedded players requested by the launcher', () => {
    const register = vi.fn()
    installYoutubeIdentity({ webRequest: { onBeforeSendHeaders: register } } as unknown as Session, id => id === 7)
    const handler = register.mock.calls[0][1]
    const request = { url: 'https://www.youtube-nocookie.com/embed/abc12345678', webContentsId: 7, resourceType: 'subFrame', requestHeaders: { referer: 'file:///local/path', Accept: 'text/html' } }
    const callback = vi.fn()
    handler(request, callback)
    expect(callback).toHaveBeenLastCalledWith({ requestHeaders: { Referer: 'https://fr.appjeux.launcher/', Accept: 'text/html' } })
    handler({ ...request, webContentsId: 8 }, callback)
    expect(callback).toHaveBeenLastCalledWith({ requestHeaders: request.requestHeaders })
    handler({ ...request, resourceType: 'mainFrame' }, callback)
    expect(callback).toHaveBeenLastCalledWith({ requestHeaders: request.requestHeaders })
    expect(request.requestHeaders.referer).toBe('file:///local/path')
  })
})
