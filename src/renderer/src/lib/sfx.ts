// Sons de navigation du mode manette, synthétisés (aucun fichier audio).
import type { PadSoundTheme } from '@shared/types'

let ctx: AudioContext | null = null

export type Sfx = 'move' | 'select' | 'back' | 'tab' | 'launch'

const TONES: Record<Sfx, { f: number; to?: number; gain: number; ms: number }> = {
  move: { f: 720, gain: 0.025, ms: 60 },
  tab: { f: 520, to: 640, gain: 0.04, ms: 90 },
  select: { f: 660, to: 990, gain: 0.05, ms: 140 },
  back: { f: 520, to: 360, gain: 0.045, ms: 120 },
  launch: { f: 440, to: 1320, gain: 0.06, ms: 380 }
}

/** Timbre de chaque thème : forme d'onde, hauteur, durée, volume, harmonique et attaque. */
const THEMES: Record<PadSoundTheme, { wave: OscillatorType; pitch: number; length: number; volume: number; harmonic?: number; drop?: boolean }> = {
  doux: { wave: 'sine', pitch: 1, length: 1, volume: 1 },
  clic: { wave: 'triangle', pitch: 1.9, length: 0.45, volume: 1.1 },
  retro: { wave: 'square', pitch: 0.75, length: 0.9, volume: 0.32 },
  cristal: { wave: 'sine', pitch: 1.6, length: 1.8, volume: 0.8, harmonic: 2.01 },
  bulle: { wave: 'sine', pitch: 0.9, length: 1.1, volume: 1.2, drop: true },
  // Console : petits « tic » feutrés et brefs, avec une pointe cristalline, comme l'accueil d'une PS5.
  ps5: { wave: 'sine', pitch: 1.45, length: 0.55, volume: 0.9, harmonic: 2.98 }
}

/** Thèmes proposés dans les réglages, dans l'ordre d'affichage. */
export const SOUND_THEMES: [PadSoundTheme, string][] = [
  ['doux', 'Doux'],
  ['clic', 'Clic'],
  ['retro', 'Rétro'],
  ['cristal', 'Cristal'],
  ['bulle', 'Bulle'],
  ['ps5', 'Console (PS5)']
]

function tone(c: AudioContext, wave: OscillatorType, f: number, to: number | undefined, gain: number, sec: number): void {
  const t = c.currentTime
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = wave
  o.frequency.setValueAtTime(f, t)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + sec)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.01, sec / 4))
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + sec + 0.02)
}

export function sfx(kind: Sfx, enabled: boolean, theme: PadSoundTheme = 'doux'): void {
  if (!enabled) return
  try {
    ctx ??= new AudioContext()
    const { f, to, gain, ms } = TONES[kind]
    const th = THEMES[theme] ?? THEMES.doux
    const sec = (ms * th.length) / 1000
    const start = f * th.pitch
    // « Bulle » : la note tombe rapidement, comme un petit « pop ».
    const end = th.drop ? start * 0.55 : to && to * th.pitch
    tone(ctx, th.wave, start, end, gain * th.volume, sec)
    if (th.harmonic) tone(ctx, 'sine', start * th.harmonic, end && end * th.harmonic, gain * th.volume * 0.35, sec * 1.3)
  } catch {
    // pas de sortie audio : on ignore
  }
}
