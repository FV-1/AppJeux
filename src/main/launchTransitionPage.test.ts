/// <reference lib="dom" />
// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { launchTransitionPage } from './launchTransitionPage'

describe('Launch artwork page', () => {
  it('escapes game metadata, rejects executable image URLs and keeps the privileged API out of the page', () => {
    const html = launchTransitionPage({ title: '</h1><script>bad()</script>', hero: 'javascript:bad()', logo: 'file:///private/key', accent: 'red; background:url(https://bad)' })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('h1')?.textContent).toBe('</h1><script>bad()</script>')
    expect(doc.querySelectorAll('script')).toHaveLength(1)
    expect(doc.querySelectorAll('img')).toHaveLength(0)
    expect(html).not.toContain('window.api')
    const script = doc.querySelector('script')!.textContent!
    expect(doc.querySelector('meta[http-equiv]')!.getAttribute('content')).toContain(`'sha256-${createHash('sha256').update(script).digest('base64')}'`)
    expect(html).toContain('prefers-reduced-motion:reduce')
  })

  it('uses cached artwork with a title fallback and provides a usable exit for slow starts', () => {
    const html = launchTransitionPage({ title: 'Jeu & suite', hero: 'appjeux://img/jeu/hero.jpg', cover: 'https://images.example/cover.jpg', logo: 'https://images.example/logo.png' })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('.background')?.getAttribute('src')).toBe('appjeux://img/jeu/hero.jpg')
    expect(doc.querySelector('h1')?.textContent).toBe('Jeu & suite')
    expect(doc.querySelectorAll('[data-dismiss]')).toHaveLength(2)
    expect(doc.querySelector('.waiting button')?.textContent).toBe('Afficher les fenêtres')
  })
})
