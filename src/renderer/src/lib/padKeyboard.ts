// Mode manette : clavier virtuel (recherche, nom d'une collection).
import { useState } from 'react'
import { KB_ROWS, kbMove } from '../components/PadExtras'
import type { PadAction } from './gamepad'
import type { PadTools } from './padTools'

export interface Keyboard {
  purpose: 'search' | 'newColl' | 'renameColl'
  id?: string
  value: string
  r: number
  c: number
}

export function usePadKeyboard(play: PadTools['play']) {
  const [kb, setKb] = useState<Keyboard | null>(null)
  const type = (text: string) => setKb((k) => k && { ...k, value: (k.value + text).slice(0, 40) })
  const erase = () => setKb((k) => k && { ...k, value: k.value.slice(0, -1) })
  return {
    kb,
    open: (purpose: Keyboard['purpose'], value = '', id?: string) => setKb({ purpose, id, value, r: 1, c: 0 }),
    close: () => setKb(null),
    type,
    erase,
    input(a: PadAction, submit: () => void) {
      if (!kb) return
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
        play('move')
        const [r, c] = kbMove(kb.r, kb.c, a)
        setKb({ ...kb, r, c })
      } else if (a === 'a') {
        play('select')
        const key = KB_ROWS[kb.r][kb.c]
        if (key === 'Valider') submit()
        else if (key === 'Effacer') erase()
        else type(key === 'Espace' ? ' ' : key)
      } else if (a === 'x') {
        play('back')
        erase()
      } else if (a === 'y') type(' ')
      else if (a === 'start') {
        play('select')
        submit()
      } else if (a === 'b') {
        play('back')
        setKb(null)
      }
    }
  }
}
