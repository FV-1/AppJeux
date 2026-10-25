import { describe, expect, it } from 'vitest'
import { addRelease } from './changelog.mjs'

const text = '# Nouveautés\n\nIntro.\n\n## Non publié\n\n- Point A\n- Point B\n\n## 0.8.34 — 25/10/2026\n\nAncien.\n'

describe('CHANGELOG à la publication', () => {
  it('transforme « Non publié » en section datée, précédée des notes', () => {
    const out = addRelease(text, '0.8.35', 'Clés chiffrées', new Date(2026, 9, 26))
    expect(out).toBe('# Nouveautés\n\nIntro.\n\n## Non publié\n\n## 0.8.35 — 26/10/2026\n\nClés chiffrées\n\n- Point A\n- Point B\n\n## 0.8.34 — 25/10/2026\n\nAncien.\n')
  })

  it('accepte une section vide et une dernière section', () => {
    const out = addRelease('## Non publié\n', '1.0.0', '', new Date(2026, 0, 2))
    expect(out).toBe('## Non publié\n\n## 1.0.0 — 02/01/2026\n\n')
  })
})
