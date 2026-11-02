// Sons de l'ouverture des Boosters, synthétisés (aucun fichier audio) : déchirure, éclat, retournement,
// montée de tension avant une carte rare, révélation selon la rareté, balayage.
import type { Rarity } from '@shared/cards'

export type BoosterSound = 'tear' | 'burst' | 'flip' | 'charge' | 'swipe' | `reveal-${Rarity}`

let ctx: AudioContext | null = null

function audio(): AudioContext {
  ctx ??= new AudioContext()
  return ctx
}

/** Bruit blanc filtré : froissement, souffle. */
function noise(c: AudioContext, sec: number, gain: number, filter: BiquadFilterType, from: number, to: number, delay = 0): void {
  const t = c.currentTime + delay
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * sec), c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  const f = c.createBiquadFilter()
  f.type = filter
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + sec)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, sec / 5))
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec)
  src.connect(f).connect(g).connect(c.destination)
  src.start(t)
  src.stop(t + sec + 0.02)
}

function note(c: AudioContext, f: number, sec: number, gain: number, wave: OscillatorType = 'sine', delay = 0, to?: number): void {
  const t = c.currentTime + delay
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = wave
  o.frequency.setValueAtTime(f, t)
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + sec)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + sec + 0.02)
}

/** Accord arpégé (fréquences de base) avec une harmonique scintillante. */
function arpeggio(c: AudioContext, notes: number[], step: number, sec: number, gain: number): void {
  notes.forEach((f, i) => {
    note(c, f, sec, gain, 'triangle', i * step)
    note(c, f * 2.01, sec * 1.3, gain * 0.3, 'sine', i * step)
  })
}

export function boosterSound(kind: BoosterSound, enabled: boolean): void {
  if (!enabled) return
  try {
    const c = audio()
    switch (kind) {
      case 'tear':
        noise(c, 0.45, 0.22, 'bandpass', 900, 4200)
        break
      case 'burst':
        noise(c, 0.7, 0.3, 'lowpass', 3000, 200)
        note(c, 110, 0.6, 0.18, 'sine', 0, 45)
        break
      case 'flip':
        noise(c, 0.16, 0.12, 'highpass', 2500, 6000)
        break
      case 'charge':
        // Tension qui monte, avec un léger tremblement.
        note(c, 180, 1.2, 0.07, 'sawtooth', 0, 520)
        note(c, 183, 1.2, 0.05, 'sawtooth', 0, 526)
        break
      case 'swipe':
        noise(c, 0.28, 0.14, 'bandpass', 2600, 500)
        break
      case 'reveal-common':
        note(c, 523, 0.25, 0.06, 'triangle')
        break
      case 'reveal-rare':
        arpeggio(c, [587, 880], 0.07, 0.35, 0.06)
        break
      case 'reveal-epic':
        arpeggio(c, [523, 659, 784, 1046], 0.07, 0.55, 0.06)
        break
      case 'reveal-legendary':
        note(c, 65, 1.1, 0.25, 'sine', 0, 40)
        arpeggio(c, [523, 659, 784, 1046, 1318, 1568], 0.08, 0.9, 0.07)
        noise(c, 1.4, 0.05, 'highpass', 6000, 9000, 0.3)
        break
    }
  } catch {
    // pas de sortie audio : on ignore
  }
}
