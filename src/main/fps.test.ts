import { describe, expect, it } from 'vitest'
import { FrameStats } from './fps'

const second = (s: FrameStats, ms: number, count: number, pid = 1) => {
  for (let i = 0; i < count; i++) s.add(pid, ms)
  return s.sample()!
}

describe('FrameStats', () => {
  it('calcule FPS et temps d’image de la seconde écoulée', () => {
    const r = second(new FrameStats(), 10, 100)
    expect(r.fps).toBeCloseTo(100)
    expect(r.frametime).toBeCloseTo(10)
  })

  it('garde le programme qui affiche le plus d’images (lanceur, overlay tiers)', () => {
    const s = new FrameStats()
    for (let i = 0; i < 5; i++) s.add(2, 200)
    expect(second(s, 8, 125).fps).toBeCloseTo(125)
  })

  it('suit minimum, maximum et moyenne sur toute la mesure', () => {
    const s = new FrameStats()
    second(s, 10, 100)
    second(s, 20, 50)
    const r = second(s, 10, 100)
    expect(r.min).toBeCloseTo(50)
    expect(r.max).toBeCloseTo(100)
    expect(r.avg).toBeCloseTo(250 / 3, 0)
    expect(r.fpsHistory.map(Math.round)).toEqual([100, 50, 100])
  })

  it('1 % low et 0,1 % low viennent des images les plus lentes', () => {
    const s = new FrameStats()
    for (let i = 0; i < 990; i++) s.add(1, 10)
    for (let i = 0; i < 10; i++) s.add(1, 50)
    const r = s.sample()!
    expect(r.low1).toBeCloseTo(20)
    expect(r.low01).toBeCloseTo(20)
  })

  it('ignore les valeurs absentes ou aberrantes, et ne mesure rien avant la première image', () => {
    const s = new FrameStats()
    s.add(1, NaN)
    s.add(1, -3)
    expect(s.sample()).toBeNull()
  })
})
