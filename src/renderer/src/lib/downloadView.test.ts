import { afterEach, describe, expect, it } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { clearSpeeds, downloadEta, downloadGroups, downloadPercent, downloadSummary, duration, recordSpeeds, sparkline, speedHistory } from './downloadView'

const task = (id: string, patch: Partial<DownloadTask> = {}): DownloadTask => ({ id, sourceId: id + ':0', title: id, name: id + '.rar', path: '', received: 0, total: 0, speed: 0, status: 'completed', ...patch })

afterEach(clearSpeeds)

describe('Répartition de la page Téléchargements', () => {
  it('met en avant le premier transfert qui avance, puis range le reste', () => {
    const tasks = [
      task('fini', { importStatus: 'added', gameId: 'g' }),
      task('pause', { status: 'paused' }),
      task('vite', { status: 'downloading', speed: 10 }),
      task('extraction', { importStatus: 'extracting' }),
      task('bloque', { importStatus: 'blocked' }),
      task('coupe', { status: 'error', error: 'x' }),
      task('aussi', { status: 'downloading', speed: 5 })
    ]
    const { featured, next, done } = downloadGroups(tasks)
    expect(featured?.id).toBe('vite')
    expect(next.map((t) => t.id)).toEqual(['pause', 'extraction', 'bloque', 'aussi'])
    expect(done.map((t) => t.id)).toEqual(['fini', 'coupe'])
    expect(downloadSummary(tasks)).toBe('2 en cours · 3 à suivre · 2 terminés')
  })

  it('met en avant un transfert en pause quand rien n’avance', () => {
    const tasks = [task('a', { status: 'paused' }), task('b')]
    expect(downloadGroups(tasks).featured?.id).toBe('a')
    expect(downloadSummary(tasks)).toBe('1 à suivre · 1 terminé')
    expect(downloadSummary([])).toBe('Aucun transfert en cours')
  })

  it('arrondit le pourcentage vers le bas et calcule la fin', () => {
    expect(downloadPercent(task('a', { received: 999, total: 1000 }))).toBe(99)
    expect(downloadPercent(task('a'))).toBeUndefined()
    const eta = downloadEta(task('a', { status: 'downloading', received: 0, total: 6000, speed: 10 }), 0)
    expect(eta?.seconds).toBe(600)
    expect(eta?.end.getTime()).toBe(600_000)
    expect(downloadEta(task('a', { status: 'paused', total: 10, speed: 1 }))).toBeUndefined()
    expect([duration(45), duration(59.2), duration(3599), duration(3660)]).toEqual(['45 s', '1 min', '1 h', '1 h 1 min'])
  })
})

describe('Débit récent', () => {
  it('garde un relevé toutes les deux secondes sur cinq minutes, et oublie les transferts disparus', () => {
    const t = task('a', { status: 'downloading', speed: 100 })
    for (let ms = 0; ms <= 6 * 60_000; ms += 700) recordSpeeds([t], ms)
    const list = speedHistory('a')
    expect(list[0].t).toBeGreaterThanOrEqual(60_000)
    expect(list.every((s, i) => i === 0 || s.t - list[i - 1].t >= 2000)).toBe(true)
    recordSpeeds([], 7 * 60_000)
    expect(speedHistory('a')).toEqual([])
  })

  it('ne note ni la pause ni la préparation', () => {
    recordSpeeds([task('a', { status: 'paused', speed: 5 }), task('b', { status: 'downloading', speed: 5, notice: 'Préparation' })], 0)
    expect(speedHistory('a')).toEqual([])
    expect(speedHistory('b')).toEqual([])
  })

  it('trace la courbe sur toute la largeur, le plus haut débit en haut', () => {
    expect(sparkline([{ t: 0, v: 1 }])).toBeUndefined()
    const s = sparkline([{ t: 0, v: 0 }, { t: 60_000, v: 50 }, { t: 120_000, v: 100 }], 300, 56)!
    expect(s.line).toBe('M0.0 54.0 L150.0 29.0 L300.0 4.0')
    expect(s.area.endsWith('L300 56 L0 56 Z')).toBe(true)
    expect([s.minutes, s.min, s.max]).toEqual([2, 0, 100])
  })
})
