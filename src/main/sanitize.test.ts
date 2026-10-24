import { describe, expect, it } from 'vitest'
import { sanitizeHtml } from './sanitize'

describe('sanitizeHtml', () => {
  it('garde la mise en forme utile', () => {
    expect(sanitizeHtml('<h2 class="bb_tag">TITRE</h2><p>Un <b>gras</b> et <i>italique</i></p><ul class="bb_ul"><li>a</li></ul>')).toBe(
      '<h3>TITRE</h3><p>Un <strong>gras</strong> et <em>italique</em></p><ul><li>a</li></ul>'
    )
  })
  it('retire scripts, styles, vidéos et attributs dangereux', () => {
    const out = sanitizeHtml('<p onclick="x()" style="color:red">ok</p><script>alert(1)</script><video src="a.webm"></video><img src="javascript:x" onerror="y">')
    expect(out).toBe('<p>ok</p>')
  })
  it('garde les images https et retire les liens en gardant leur texte', () => {
    expect(sanitizeHtml('<a href="https://x.fr">site</a><img src="https://cdn.steam/a.gif" onload="z">')).toBe(
      'site<img src="https://cdn.steam/a.gif" alt="" loading="lazy">'
    )
  })
  it('renvoie undefined pour un contenu vide', () => {
    expect(sanitizeHtml('<p> </p><br><br>')).toBeUndefined()
  })
})

describe('sanitizeHtml — titres', () => {
  it('retire les puces que Steam place devant les titres', () => {
    expect(sanitizeHtml('<h2>▪ Un monde éblouissant</h2>')).toBe('<h3>Un monde éblouissant</h3>')
  })
})
