// Lecture des manettes (API Gamepad de Chromium, disposition « standard » : Xbox, PlayStation…).
import { useEffect, useRef, useState } from 'react'
import { dualSensePulse, dualSenseRumble, onDualSenseStatus } from './dualsense'
import { useAppVisible } from './visibility'

/**
 * `start` : appui court sur ☰ (Options / Menu), envoyé au relâchement. `menu` : menu rapide (☰ maintenu, touche M) ;
 * le bouton PS / Xbox passe par requestGuide.
 */
export type PadAction = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'start' | 'select' | 'menu'

const BUTTONS: Partial<Record<number, PadAction>> = {
  0: 'a',
  1: 'b',
  2: 'x',
  3: 'y',
  4: 'lb',
  5: 'rb',
  6: 'lt',
  7: 'rt',
  8: 'select',
  9: 'start',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right'
}
const REPEATING = new Set<PadAction>(['up', 'down', 'left', 'right', 'lt', 'rt'])
let deadzone = 0.5
/** Zone morte des sticks (réglage « padDeadzone »). */
export const setDeadzone = (x: number) => (deadzone = Math.min(0.9, Math.max(0.05, x)))
const FIRST_REPEAT_MS = 380
/** ☰ maintenu au moins ce temps : menu rapide au lieu des actions du jeu. */
export const HOLD_MENU_MS = 600
const REPEAT_MS = 110

/** Actions actuellement enfoncées sur toutes les manettes (boutons + stick gauche). */
function pressed(): Set<PadAction> {
  const out = new Set<PadAction>()
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad) continue
    pad.buttons.forEach((b, i) => {
      const a = BUTTONS[i]
      if (a && (b.pressed || b.value > 0.5)) out.add(a)
    })
    const [x = 0, y = 0] = pad.axes
    if (x < -deadzone) out.add('left')
    if (x > deadzone) out.add('right')
    if (y < -deadzone) out.add('up')
    if (y > deadzone) out.add('down')
  }
  return out
}

/** Lecteurs qui prennent la manette pour eux seuls (fenêtre de dialogue ouverte) : le dernier ouvert l'emporte. */
let captures: symbol[] = []

/**
 * Appelle `onAction` à chaque appui (et en rafale si une direction reste enfoncée).
 * `capture` : tant qu'il est actif, les autres lecteurs ne reçoivent plus rien (fenêtre de dialogue).
 * Renvoie true tant qu'une manette est branchée.
 */
export function useGamepad(onAction: (a: PadAction) => void, enabled = true, capture = false): boolean {
  const [connected, setConnected] = useState(() => (navigator.getGamepads?.() ?? []).some(Boolean))
  const handler = useRef(onAction)
  handler.current = onAction
  const id = useRef(Symbol('manette'))

  useEffect(() => {
    if (!capture || !enabled) return
    const me = id.current
    captures.push(me)
    return () => {
      captures = captures.filter((x) => x !== me)
    }
  }, [capture, enabled])
  // Fenêtre masquée ou réduite (partie en cours) : les appuis destinés au jeu ne sont pas lus.
  const visible = useAppVisible()

  useEffect(() => {
    const update = () => setConnected((navigator.getGamepads?.() ?? []).some(Boolean))
    window.addEventListener('gamepadconnected', update)
    window.addEventListener('gamepaddisconnected', update)
    return () => {
      window.removeEventListener('gamepadconnected', update)
      window.removeEventListener('gamepaddisconnected', update)
    }
  }, [])

  useEffect(() => {
    if (!enabled || !connected || !visible) return
    let frame = 0
    const held = new Map<PadAction, number>() // action → prochain instant de répétition
    // Une fenêtre ouverte par un appui ne reçoit pas cet appui : il doit d'abord être relâché.
    if (capture) for (const a of pressed()) held.set(a, Infinity)
    // ☰ : appui court envoyé au relâchement (« start »), maintenu il ouvre le menu rapide (« menu »).
    let startAt: number | null = null
    const loop = () => {
      const now = performance.now()
      const down = pressed()
      const top = captures[captures.length - 1]
      if (!document.hasFocus() || (top && top !== id.current)) {
        // AppJeux affiché derrière un jeu ou sur un autre écran, ou manette prise par une fenêtre : les boutons enfoncés pendant ce temps ne compteront qu'une fois relâchés.
        for (const a of down) if (!held.has(a)) held.set(a, Infinity)
        for (const a of [...held.keys()]) if (!down.has(a)) held.delete(a)
        startAt = null
        frame = requestAnimationFrame(loop)
        return
      }
      for (const a of down) {
        const next = held.get(a)
        if (next == null) {
          held.set(a, now + FIRST_REPEAT_MS)
          if (a === 'start') startAt = now
          else handler.current(a)
        } else if (REPEATING.has(a) && now >= next) {
          held.set(a, now + REPEAT_MS)
          handler.current(a)
        }
      }
      if (startAt != null && down.has('start') && now - startAt >= HOLD_MENU_MS) {
        startAt = null
        handler.current('menu')
      } else if (startAt != null && !down.has('start')) {
        startAt = null
        handler.current('start')
      }
      for (const a of [...held.keys()]) if (!down.has(a)) held.delete(a)
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [enabled, connected, visible, capture])

  return connected
}

interface Haptics {
  vibrationActuator?: { type?: string; effects?: string[]; playEffect?: (t: string, p: object) => Promise<string> }
  hapticActuators?: { pulse?: (value: number, ms: number) => Promise<boolean> }[]
}

/** Manette branchée et ce qu'elle permet (pour le test des vibrations). */
export function padInfo(): { id: string; haptics: boolean } | null {
  const pad = (navigator.getGamepads?.() ?? []).find(Boolean)
  if (!pad) return null
  const h = pad as Gamepad & Haptics
  return { id: pad.id, haptics: !!h.vibrationActuator?.playEffect || !!h.hapticActuators?.[0]?.pulse }
}

/**
 * Vibration sur toutes les manettes qui le permettent. D'abord XInput (manettes Xbox), puis `vibrationActuator`
 * (Chromium récent : Xbox, DualShock 4, DualSense…) puis `hapticActuators` (ancienne API).
 * Renvoie true si au moins une manette a vibré.
 */
export async function rumble(ms = 220, strength = 0.6): Promise<boolean> {
  // Manettes Xbox : pilote XInput de Windows, le plus fiable.
  if ((await window.api.xinputRumble(ms, strength).catch(() => 0)) > 0) return true
  // Manette PS5 en USB : rapport HID direct.
  if (await dualSenseRumble(ms, strength)) return true
  let ok = false
  for (const pad of navigator.getGamepads?.() ?? []) {
    if (!pad) continue
    const h = pad as Gamepad & Haptics
    try {
      const va = h.vibrationActuator
      if (va?.playEffect) {
        const effect = va.effects && !va.effects.includes('dual-rumble') && va.effects.includes('trigger-rumble') ? 'trigger-rumble' : 'dual-rumble'
        const r = await va.playEffect(effect, { startDelay: 0, duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 0.8) })
        ok ||= r === 'complete' || r === 'preempted'
      } else if (h.hapticActuators?.[0]?.pulse) {
        ok ||= await h.hapticActuators[0].pulse(strength, ms)
      }
    } catch {
      // manette sans vibration : on passe à la suivante
    }
  }
  return ok
}

/** Niveaux proposés dans les réglages : multiplicateur appliqué à chaque vibration. */
export const RUMBLE_LEVELS: [number, string][] = [
  [0.4, 'Très faible'],
  [0.7, 'Faible'],
  [1, 'Normale'],
  [1.5, 'Forte'],
  [2.2, 'Très forte']
]

export const rumbleLevelName = (x: number) => RUMBLE_LEVELS.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1]

export type HapticKind = 'move' | 'tab' | 'select' | 'back' | 'launch'

const HAPTICS: Record<HapticKind, [number, number]> = {
  move: [35, 0.22],
  tab: [55, 0.35],
  select: [80, 0.5],
  back: [60, 0.3],
  launch: [350, 0.85]
}

/** Méthode qui a fonctionné avec la manette branchée, retenue pour ne pas tout réessayer à chaque pas. */
let hapticMethod: 'dualsense' | 'xinput' | 'chromium' | 'none' | null = null
window.addEventListener('gamepadconnected', () => (hapticMethod = null))
window.addEventListener('gamepaddisconnected', () => (hapticMethod = null))

/** Retour haptique de l'interface (navigation, validation, lancement). */
export async function haptic(kind: HapticKind, scale = 1): Promise<void> {
  const [ms, base] = HAPTICS[kind]
  const strength = Math.min(1, base * scale)
  if (strength <= 0) return
  if (hapticMethod === 'none') return
  // La DualSense se pilote en HID, même avant que Chromium n'expose la manette.
  if (hapticMethod === 'dualsense' || hapticMethod == null) {
    if (await dualSensePulse(ms, strength)) {
      hapticMethod = 'dualsense'
      return
    }
    if (hapticMethod === 'dualsense') hapticMethod = null
  }
  if (!(navigator.getGamepads?.() ?? []).some(Boolean)) return
  if (hapticMethod === 'xinput' || hapticMethod == null) {
    if ((await window.api.xinputRumble(ms, strength).catch(() => 0)) > 0) {
      hapticMethod = 'xinput'
      return
    }
  }
  let ok = false
  for (const pad of navigator.getGamepads?.() ?? []) {
    const va = (pad as (Gamepad & Haptics) | null)?.vibrationActuator
    if (!va?.playEffect) continue
    const r = await va.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.8 }).catch(() => '')
    ok ||= r === 'complete' || r === 'preempted'
  }
  hapticMethod = ok ? 'chromium' : 'none'
}

/* ---------------- Icônes des boutons (Xbox ou PlayStation) ---------------- */

export type PadStyle = 'xbox' | 'ps'

const isPlayStation = (id: string) => /054c|dualsense|dualshock|wireless controller/i.test(id)

/** Style des icônes : réglage forcé, sinon d'après la manette branchée. */
export function usePadStyle(setting: 'auto' | 'xbox' | 'ps'): PadStyle {
  const detect = (): PadStyle => ((navigator.getGamepads?.() ?? []).some((p) => p && isPlayStation(p.id)) ? 'ps' : 'xbox')
  const [auto, setAuto] = useState<PadStyle>(detect)
  useEffect(() => {
    const update = () => setAuto(detect())
    window.addEventListener('gamepadconnected', update)
    window.addEventListener('gamepaddisconnected', update)
    // Une DualSense vue en HID suffit, même avant que Chromium ne l'expose comme manette.
    const off = onDualSenseStatus((s) => (s.link !== 'none' ? setAuto('ps') : update()))
    return () => {
      window.removeEventListener('gamepadconnected', update)
      window.removeEventListener('gamepaddisconnected', update)
      off()
    }
  }, [])
  return setting === 'auto' ? auto : setting
}

const PS_GLYPHS: Record<string, string> = { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', View: 'Create', '☰': '☰', Guide: 'PS' }
const XBOX_GLYPHS: Record<string, string> = { Guide: 'Xbox' }

/** Libellé d'un bouton (« A », « LB RB », « LT RT »…) dans le style de la manette. */
export function glyph(label: string, style: PadStyle): string {
  const glyphs = style === 'xbox' ? XBOX_GLYPHS : PS_GLYPHS
  return label
    .split(' ')
    .map((t) => glyphs[t] ?? t)
    .join(' ')
}

/** Les mêmes actions au clavier, pour jouer sans manette. */
export function keyToAction(e: KeyboardEvent): PadAction | null {
  const map: Record<string, PadAction> = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    Enter: 'a',
    ' ': 'a',
    Escape: 'b',
    Backspace: 'b',
    f: 'x',
    i: 'y',
    q: 'lb',
    e: 'rb',
    PageUp: 'lt',
    PageDown: 'rt',
    s: 'select',
    F10: 'start',
    m: 'menu',
    Home: 'menu'
  }
  return map[e.key] ?? map[e.key.toLowerCase()] ?? null
}

/* ---------------- Bouton PS / Xbox ---------------- */

let guidePending = false
let lastGuide = 0

/**
 * Signale un appui sur le bouton PS / Xbox (reçu en HID ou par XInput, parfois les deux pour la
 * même pression : les doublons rapprochés sont ignorés). Le mode manette le consomme avec takeGuide.
 */
export function requestGuide(): boolean {
  const now = performance.now()
  if (now - lastGuide < 500) return false
  lastGuide = now
  guidePending = true
  window.dispatchEvent(new Event('appjeux-guide'))
  return true
}

export function takeGuide(): boolean {
  const p = guidePending
  guidePending = false
  return p
}
