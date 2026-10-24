import { describe, expect, it } from 'vitest'
import { gofilePage, isGoFileUrl } from './gofile'

describe('Adresses GoFile', () => {
  it('retrouve la page publique à partir du lien de contenu du JSON', () => {
    expect(gofilePage('https://api.gofile.io/contents/yt2HVVIV?page=1')).toBe('https://gofile.io/d/yt2HVVIV')
  })
  it.each(['https://gofile.io.evil.example/d/id', 'https://evil-gofile.io/file', 'http://gofile.io/d/id', 'file:///C:/Windows', 'javascript:alert(1)'])('refuse une destination extérieure %s', url => {
    expect(isGoFileUrl(url)).toBe(false)
    expect(() => gofilePage(url)).toThrow()
  })
})
