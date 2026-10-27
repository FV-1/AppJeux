// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { appState, fakeApi, renderWithApp } from '../test/render'
import { MediaSection } from './Media'

afterEach(cleanup)
describe('Embedded trailers', () => {
  it('plays YouTube inside the page on demand, with an external fallback', () => {
    const api = fakeApi()
    renderWithApp(<MediaSection trailers={[{ name: 'Switch trailer', thumb: 'thumb.jpg', youtube: 'abc12345678' }]} shots={[]} />, appState())
    expect(screen.queryByTitle('Bande-annonce YouTube')).toBeNull()
    fireEvent.click(screen.getByTitle('Lire la bande-annonce'))
    expect(screen.getByTitle('Bande-annonce YouTube').getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abc12345678?autoplay=1&rel=0&hl=fr')
    expect(api.openExternal).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir sur YouTube' }))
    expect(api.openExternal).toHaveBeenCalledWith('https://www.youtube.com/watch?v=abc12345678')
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la vidéo' }))
    expect(screen.queryByTitle('Bande-annonce YouTube')).toBeNull()
  })
  it('rejects invalid video identifiers', () => {
    fakeApi()
    renderWithApp(<MediaSection trailers={[{ name: 'Invalid', thumb: '', youtube: '../bad' }]} shots={[]} />, appState())
    fireEvent.click(screen.getByTitle('Lire la bande-annonce'))
    expect(screen.queryByTitle('Bande-annonce YouTube')).toBeNull()
  })
})
