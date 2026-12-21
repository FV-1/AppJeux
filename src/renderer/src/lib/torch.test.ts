// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { EYE_SPOTS, eyesLit, isHorror, nextSpot, torchMessage, torchRadius } from './torch'
import { game } from '../test/render'

describe('Mode lampe torche', () => {
  it('ne concerne que les jeux au thème Horreur', () => {
    expect(isHorror(game('alien', { fiche: { themes: ['Science-fiction', 'Horreur', 'Survie'] } }))).toBe(true)
    expect(isHorror(game('hk', { fiche: { themes: ['Fantastique'] } }))).toBe(false)
    expect(isHorror(game('vide'))).toBe(false)
  })

  it('le faisceau rétrécit avec la batterie et s’éteint à 0', () => {
    expect(torchRadius(100)).toBe(280)
    expect(torchRadius(10)).toBe(136)
    expect(torchRadius(0)).toBe(0)
  })

  it('garde le même message pour un jeu', () => {
    expect(torchMessage('alien')).toBe(torchMessage('alien'))
    expect(torchMessage('alien').length).toBeGreaterThan(5)
  })

  it('les yeux fuient le faisceau et se cachent hors de sa portée', () => {
    const [w, h] = [1000, 800]
    const eye = { x: (EYE_SPOTS[0][0] / 100) * w, y: (EYE_SPOTS[0][1] / 100) * h }
    expect(eyesLit(0, eye, w, h, 280)).toBe(true)
    expect(eyesLit(0, { x: 0, y: 0 }, w, h, 240)).toBe(false)
    expect(eyesLit(0, eye, w, h, 0)).toBe(false)
    const next = nextSpot(0, eye, w, h, 280, () => 0)
    expect(next).not.toBe(0)
    const p = { x: (EYE_SPOTS[next][0] / 100) * w, y: (EYE_SPOTS[next][1] / 100) * h }
    expect(Math.hypot(p.x - eye.x, p.y - eye.y)).toBeGreaterThan(400)
  })
})
