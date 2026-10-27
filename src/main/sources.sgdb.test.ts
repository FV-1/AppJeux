import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/types'
vi.mock('./debugLog', () => ({ debugFetch: vi.fn() }))
import { debugFetch } from './debugLog'
import { sgdbArt } from './sources'

const settings = { steamGridDbKey: 'test' } as Settings
const response = (data: unknown) => new Response(JSON.stringify({ success: true, data }))
beforeEach(() => vi.mocked(debugFetch).mockReset())
describe('SteamGridDB art matching', () => {
  it('selects the matching title instead of the first autocomplete result and retrieves all three visual roles', async () => {
    const fetch = vi.mocked(debugFetch)
    fetch.mockResolvedValueOnce(response([{ id: 1, name: 'Unrelated Racing' }, { id: 2, name: 'Test Adventure' }]))
    fetch.mockImplementation(async url => response([{ url: String(url).includes('/grids/') ? 'grid.jpg' : String(url).includes('/heroes/') ? 'hero.jpg' : 'logo.png' }]))
    expect(await sgdbArt(settings, 'Test Adventure')).toEqual({ cover: 'grid.jpg', hero: 'hero.jpg', logo: 'logo.png' })
    expect(fetch.mock.calls.slice(1).every(([url]) => String(url).includes('/game/2?'))).toBe(true)
  })
  it('does not attach an unrelated game cover', async () => {
    vi.mocked(debugFetch).mockResolvedValueOnce(response([{ id: 1, name: 'Unrelated Racing' }]))
    expect(await sgdbArt(settings, 'Test Adventure')).toEqual({})
    expect(debugFetch).toHaveBeenCalledOnce()
  })
})
