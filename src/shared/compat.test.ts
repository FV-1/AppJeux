import { describe, expect, it } from 'vitest'
import { cpuMatches, genericCpu, gpuMatches, gpuScores, sizeGb, verdict, vramGb } from './compat'
import type { HardwareInfo, Requirements } from './types'

const pc: HardwareInfo = {
  os: 'Windows 11 Professionnel',
  arch64: true,
  cpu: 'AMD Ryzen 5 5600X 6-Core Processor',
  cpuCores: 6,
  cpuThreads: 12,
  cpuGhz: 3.7,
  gpu: 'AMD Radeon RX 6750 XT',
  vramGb: 12,
  ramGb: 32,
  disks: []
}

const elden: Requirements = {
  minimum: [
    { label: "Système d'exploitation", value: 'Windows 10' },
    { label: 'Processeur', value: 'INTEL CORE I5-8400 or AMD RYZEN 3 3300X' },
    { label: 'Mémoire vive', value: '12 GB de mémoire' },
    { label: 'Graphiques', value: 'NVIDIA GEFORCE GTX 1060 3 GB or AMD RADEON RX 580 4 GB' },
    { label: 'DirectX', value: 'Version 12' },
    { label: 'Espace disque', value: '60 GB d’espace disque disponible' }
  ],
  recommended: [
    { label: 'Processeur', value: 'INTEL CORE I7-8700K or AMD RYZEN 5 3600X' },
    { label: 'Mémoire vive', value: '16 GB de mémoire' },
    { label: 'Graphiques', value: 'NVIDIA GEFORCE GTX 1070 8 GB or AMD RADEON RX VEGA 56 8 GB' },
    { label: 'DirectX', value: 'Version 12' },
    { label: 'Espace disque', value: '60 GB d’espace disque disponible' }
  ]
}

const check = (r: ReturnType<typeof verdict>, kind: string) => r.checks.find((c) => c.kind === kind)

describe('cartes graphiques', () => {
  it('reconnaît NVIDIA, AMD et Intel, variantes comprises', () => {
    expect(gpuScores('NVIDIA GEFORCE GTX 1060 3 GB or AMD RADEON RX 580 4 GB')).toEqual([3900, 4300])
    expect(gpuScores('AMD Radeon RX 6750 XT')).toEqual([13300])
    expect(gpuScores('GeForce RTX 4070 Ti SUPER')).toEqual([24000])
    expect(gpuScores('AMD RADEON RX VEGA 56 8 GB')).toEqual([6000])
    expect(gpuScores('Intel Arc A770')).toEqual([13900])
    expect(gpuScores('NVIDIA GeForce GTX 650 Ti BOOST')).toEqual([1500])
    expect(gpuScores('AMD Radeon HD 7870 / NVIDIA GeForce GTX 660')).toEqual([2000, 2000])
    expect(gpuScores('Intel UHD Graphics 630')).toEqual([500])
  })
  it('compte les versions portables comme moins puissantes', () => {
    const [desk] = gpuScores('RTX 3060')
    const [laptop] = gpuScores('NVIDIA GeForce RTX 3060 Laptop GPU')
    expect(laptop).toBeLessThan(desk)
  })
  it('ignore ce qui n’est pas un modèle', () => {
    expect(gpuScores('2 GB Dedicated Memory')).toEqual([])
    expect(gpuMatches('DirectX 11 compatible')).toEqual([])
  })
})

describe('processeurs', () => {
  it('classe les générations, les gammes et les suffixes', () => {
    const s = (t: string) => cpuMatches(t)[0].score
    expect(s('Intel Core i7-12700K')).toBeGreaterThan(s('AMD Ryzen 5 5600X'))
    expect(s('AMD Ryzen 5 5600X')).toBeGreaterThan(s('Intel Core i5-8400'))
    expect(s('Intel Core i7-8550U')).toBeLessThan(s('Intel Core i7-8700'))
    expect(s('AMD Ryzen 7 5800X3D')).toBeGreaterThan(s('AMD Ryzen 7 5800X'))
    expect(s('Intel Core i5-750')).toBeLessThan(s('Intel Core i5-2500K'))
  })
  it('lit les exigences génériques en cœurs et GHz', () => {
    expect(genericCpu('2.8 Ghz Quad Core CPU')).toEqual({ cores: 4, ghz: 2.8 })
    expect(genericCpu('Processeur 6 cœurs à 3,2 GHz')).toEqual({ cores: 6, ghz: 3.2 })
    expect(cpuMatches('2.8 Ghz Quad Core CPU')).toEqual([])
  })
})

describe('quantités', () => {
  it('convertit les unités', () => {
    expect(sizeGb('12 GB de mémoire')).toBe(12)
    expect(sizeGb('512 Mo')).toBe(0.5)
    expect(sizeGb('1 To')).toBe(1024)
  })
  it('trouve la mémoire vidéo exigée', () => {
    expect(vramGb('2 GB Dedicated Memory')).toBe(2)
    expect(vramGb('Carte graphique avec 4 Go de VRAM')).toBe(4)
    expect(vramGb('GTX 1070 8 GB or RX Vega 56 8 GB')).toBe(8)
    expect(vramGb('Version 12')).toBeUndefined()
  })
})

describe('verdict', () => {
  it('un PC récent atteint le recommandé, avec une fiabilité élevée', () => {
    const r = verdict(elden, pc, { freeGb: 200, ssd: true })
    expect(r.level).toBe('rec')
    expect(r.confidence).toBe('high')
    expect(check(r, 'gpu')?.ratio).toBeGreaterThan(3)
    expect(check(r, 'directx')?.level).toBe('rec')
  })
  it('une carte entre minimum et recommandé donne « minimum »', () => {
    const r = verdict(elden, { ...pc, gpu: 'NVIDIA GeForce GTX 1060 6GB', vramGb: 6 })
    expect(r.level).toBe('min')
    expect(check(r, 'gpu')?.level).toBe('min')
  })
  it('une carte trop ancienne donne « insuffisant »', () => {
    expect(verdict(elden, { ...pc, gpu: 'NVIDIA GeForce GTX 750 Ti', vramGb: 2 }).level).toBe('below')
  })
  it('vérifie l’espace disque seulement pour un jeu à installer', () => {
    expect(check(verdict(elden, pc, { freeGb: 20 }), 'storage')?.level).toBe('below')
    expect(check(verdict(elden, pc, { installed: true }), 'storage')).toBeUndefined()
  })
  it('exige un SSD quand la config le demande', () => {
    const ssdReq: Requirements = { minimum: [{ label: 'Espace disque', value: '70 GB (SSD requis)' }], recommended: [] }
    expect(check(verdict(ssdReq, pc, { freeGb: 200, ssd: false }), 'ssd')?.level).toBe('below')
    expect(check(verdict(ssdReq, pc, { freeGb: 200, ssd: true }), 'ssd')?.level).toBe('rec')
  })
  it('refuse Windows 10 quand le jeu exige Windows 11', () => {
    const win11: Requirements = { minimum: [{ label: "Système d'exploitation", value: 'Windows 11 64-bit' }], recommended: [] }
    expect(check(verdict(win11, { ...pc, os: 'Windows 10 Famille' }), 'os')?.level).toBe('below')
    expect(check(verdict(win11, pc), 'os')?.level).toBe('rec')
  })
  it('juge une exigence vague sur les cœurs et la mémoire vidéo, avec une fiabilité moyenne', () => {
    const vague: Requirements = {
      minimum: [
        { label: 'Processeur', value: '2.8 Ghz Quad Core CPU' },
        { label: 'Graphiques', value: '2 GB Dedicated Memory' }
      ],
      recommended: [
        { label: 'Processeur', value: '3.2 Ghz Quad Core CPU or faster' },
        { label: 'Graphiques', value: '4 GB Dedicated Memory' }
      ]
    }
    const r = verdict(vague, pc)
    expect(r.level).toBe('rec')
    expect(r.confidence).toBe('medium')
    expect(check(verdict(vague, { ...pc, cpuCores: 2 }), 'cpu')?.level).toBe('below')
  })
  it('reste prudent quand rien n’est lisible', () => {
    const vague: Requirements = { minimum: [{ label: 'Note', value: 'Connexion internet requise' }], recommended: [] }
    expect(verdict(vague, pc).level).toBe('unknown')
  })
})
