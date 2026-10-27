// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DeviceIcon } from './DeviceIcon'
import { GameTile } from './common'
import { appState, fakeApi, game, renderWithApp } from '../test/render'

afterEach(cleanup)
describe('System icons on covers', () => {
  it('uses accessible graphical icons, including the PlayStation symbol', () => {
    const { container } = render(<><DeviceIcon system="pc" /><DeviceIcon system="switch" /><DeviceIcon system="playstation" /></>)
    for (const name of ['PC', 'Nintendo Switch', 'PlayStation']) expect(screen.getByRole('img', { name }).querySelector('svg')).toBeTruthy()
    expect(container.textContent).toBe('')
  })
  it('removes the playtime stripe and redundant unplayed text while keeping PC and Switch identities', () => {
    fakeApi()
    const pc = game('PC game', { platform: 'steam', playtimeSec: 3600 })
    const sw = game('Switch game', { emulation: { system: 'switch', emulatorId: 'eden', file: 'C:\\Switch\\game.nsp', format: 'nsp' } })
    const { container } = renderWithApp(<><GameTile game={pc} /><GameTile game={sw} /></>, appState({ games: [pc, sw] }))
    expect(container.querySelector('.badge-time')).toBeNull()
    expect(screen.getByRole('img', { name: 'PC · Steam' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Nintendo Switch' })).toBeTruthy()
    expect(screen.queryByText('Jamais joué')).toBeNull()
    expect(screen.getByText('1 h')).toBeTruthy()
  })
})
