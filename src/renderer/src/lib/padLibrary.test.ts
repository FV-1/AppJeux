// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { letterJump } from './padLibrary'

const list = ['Abzu', 'Alan Wake', 'Braid', 'Celeste', 'Cuphead'].map((customName, i) => ({ id: String(i), customName, folder: '' })) as unknown as Game[]

describe('Saut de lettre en lettre', () => {
  it('avance au premier jeu de la lettre suivante, sans dépasser la fin', () => {
    expect(letterJump(list, 0, true)).toBe(2)
    expect(letterJump(list, 3, true)).toBe(4)
  })
  it('recule au premier jeu de la lettre précédente', () => {
    expect(letterJump(list, 4, false)).toBe(2)
    expect(letterJump(list, 2, false)).toBe(0)
    expect(letterJump(list, 1, false)).toBe(0)
  })
})
