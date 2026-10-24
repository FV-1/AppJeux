import { describe, expect, it } from 'vitest'
import { controllerOf } from './sources'

describe('controllerOf', () => {
  it('lit les catégories Steam quand controller_support manque', () => {
    expect(controllerOf({ categories: [{ id: 2 }, { id: 28 }] })).toBe('full')
    expect(controllerOf({ categories: [{ id: 18 }] })).toBe('partial')
    expect(controllerOf({ categories: [{ id: 57 }] })).toBe('partial')
  })
  it('garde controller_support quand Steam le fournit', () => {
    expect(controllerOf({ controller_support: 'full', categories: [{ id: 18 }] })).toBe('full')
  })
  it('signale un jeu sans aucune prise en charge annoncée', () => {
    expect(controllerOf({ categories: [{ id: 2 }, { id: 1 }] })).toBe('none')
    expect(controllerOf({})).toBe('none')
  })
})
