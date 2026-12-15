import { describe, expect, it, vi } from 'vitest'
import { SETTINGS_START, settingsAction, settingsInput, type SettingCategory, type SettingsPos } from './padSettings'

const make = () => {
  const toggle = vi.fn()
  const choose = vi.fn()
  const preview = vi.fn()
  const test = vi.fn()
  const exit = vi.fn()
  const cats: SettingCategory[] = [
    {
      id: 'controller',
      label: 'Manettes',
      icon: 'gamepad',
      sections: [
        { id: 'general', label: 'Général', rows: [{ key: 'glyphs', label: 'Icônes', choices: { labels: ['Auto', 'Xbox', 'PS'], index: 2, choose, preview } }, { key: 'test', label: 'Tester', run: test }] },
        { id: 'vib', label: 'Vibrations', rows: [{ key: 'vib', label: 'Vibrations', checked: true, run: toggle }] }
      ]
    },
    { id: 'system', label: 'Système', icon: 'power', sections: [{ id: 'soft', label: 'Logiciel', rows: [{ key: 'version', label: 'Version', value: '1.0' }] }] },
    { id: 'exit', label: 'Quitter', icon: 'exit', sections: [], run: exit }
  ]
  return { cats, toggle, choose, preview, test, exit }
}

/** Applique une suite de commandes et renvoie la dernière étape. */
const press = (cats: SettingCategory[], keys: string[], from: SettingsPos = SETTINGS_START) => {
  let pos = from
  let step = { pos }
  for (const k of keys) {
    step = settingsInput(cats, pos, k as never)
    pos = step.pos
  }
  return step as ReturnType<typeof settingsInput>
}

describe('Paramètres du mode manette (façon PS5)', () => {
  it('ouvre une catégorie sur sa première rubrique, colonne de gauche', () => {
    const { cats } = make()
    const step = press(cats, ['a'])
    expect(step.pos).toMatchObject({ cat: 0, open: true, section: 0, pane: 'left' })
    expect(settingsAction(cats, step.pos)).toBe('Choisir')
  })

  it('passe aux réglages avec → ou A, revient aux rubriques avec ← ou B, puis aux catégories avec B', () => {
    const { cats } = make()
    expect(press(cats, ['a', 'right']).pos.pane).toBe('right')
    expect(press(cats, ['a', 'right', 'left']).pos.pane).toBe('left')
    expect(press(cats, ['a', 'a', 'b']).pos).toMatchObject({ open: true, pane: 'left' })
    const out = press(cats, ['a', 'a', 'b', 'b'])
    expect(out.pos.open).toBe(false)
    expect(press(cats, ['a', 'a', 'b', 'b', 'b']).leave).toBe(true)
  })

  it('les réglages suivent la rubrique choisie à gauche', () => {
    const { cats, toggle } = make()
    const step = press(cats, ['a', 'down', 'right'])
    expect(step.pos).toMatchObject({ section: 1, row: 0, pane: 'right' })
    expect(settingsAction(cats, step.pos)).toBe('Désactiver')
    press(cats, ['a'], step.pos).act?.()
    expect(toggle).toHaveBeenCalledOnce()
  })

  it('une valeur se choisit dans une liste ouverte sur la valeur actuelle ; B la referme sans rien changer', () => {
    const { cats, choose, preview } = make()
    const open = press(cats, ['a', 'right', 'a'])
    expect(open.pos.choice).toBe(2)
    expect(settingsAction(cats, open.pos)).toBe('Valider')
    const moved = press(cats, ['down'], open.pos)
    expect(moved.pos.choice).toBe(0)
    moved.act?.()
    expect(preview).toHaveBeenCalledWith(0)
    expect(moved.sound).toBeUndefined()
    const cancel = press(cats, ['b'], moved.pos)
    expect(cancel.pos.choice).toBeNull()
    expect(choose).not.toHaveBeenCalled()
    const valid = press(cats, ['up', 'a'], moved.pos)
    valid.act?.()
    expect(choose).toHaveBeenCalledWith(2)
    expect(valid.pos.choice).toBeNull()
  })

  it('A lance une action ; une ligne d’information ne fait rien', () => {
    const { cats, test } = make()
    press(cats, ['a', 'right', 'down', 'a']).act?.()
    expect(test).toHaveBeenCalledOnce()
    const info = press(cats, ['down', 'a', 'right'])
    expect(settingsAction(cats, info.pos)).toBeUndefined()
    expect(press(cats, ['a'], info.pos).act).toBeUndefined()
  })

  it('« Quitter » se lance depuis la liste sans rien ouvrir', () => {
    const { cats, exit } = make()
    const step = press(cats, ['up'])
    expect(step.pos.cat).toBe(2)
    expect(settingsAction(cats, step.pos)).toBe('Valider')
    press(cats, ['a'], step.pos).act?.()
    expect(exit).toHaveBeenCalledOnce()
    expect(press(cats, ['right'], step.pos).pos.open).toBe(false)
  })

  it('rouvrir une catégorie ramène à la dernière rubrique et au dernier réglage', () => {
    const { cats } = make()
    const back = press(cats, ['a', 'right', 'down', 'b', 'b'])
    expect(back.pos.open).toBe(false)
    const again = press(cats, ['a', 'right'], back.pos)
    expect(again.pos).toMatchObject({ section: 0, row: 1, pane: 'right' })
  })
})
