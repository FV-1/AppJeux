// « Ton PC peut-il le faire tourner ? » : compare la Config requise au matériel détecté.
//
// Cartes graphiques : score graphique 3DMark Time Spy approximatif (GTX 1060 6 Go ≈ 4 200).
// Processeurs : indice relatif maison (Core i5-2500 ≈ 1). Ce sont des ordres de grandeur pour
// trancher, pas des mesures : chaque contrôle dit d'où il tire sa conclusion et avec quelle fiabilité.
import type { HardwareInfo, Requirements, RequirementRow } from './types'

export type Level = 'rec' | 'min' | 'below' | 'unknown'
export type Confidence = 'high' | 'medium' | 'low'
export type CheckKind = 'gpu' | 'vram' | 'cpu' | 'ram' | 'storage' | 'ssd' | 'os' | 'directx'

export interface Check {
  kind: CheckKind
  level: Level
  confidence: Confidence
  /** Ce que le PC a, en clair (« RTX 3070 · 12 Go »). */
  have: string
  /** Lecture des exigences minimale et recommandée. */
  min?: string
  rec?: string
  /** Rapport performance du PC / exigence (GPU et processeur), quand il est calculable. */
  ratio?: number
}

export interface Verdict {
  level: Level
  confidence: Confidence
  checks: Check[]
}

/* =================================================================== */
/* Cartes graphiques                                                   */
/* =================================================================== */

const GPU: Record<string, number> = {
  // NVIDIA — GT / MX
  'gt 610': 150, 'gt 630': 250, 'gt 640': 450, 'gt 710': 200, 'gt 730': 400, 'gt 1030': 1100,
  'mx 150': 1100, 'mx 250': 1200, 'mx 350': 1300, 'mx 450': 2000, 'mx 550': 2300, 'mx 570': 2600,
  // NVIDIA — GTX 400 à 900
  'gtx 460': 800, 'gtx 470': 950, 'gtx 480': 1050, 'gtx 550 ti': 700, 'gtx 560': 950, 'gtx 560 ti': 1050,
  'gtx 570': 1200, 'gtx 580': 1350, 'gtx 590': 1600, 'gtx 650': 900, 'gtx 650 ti': 1200, 'gtx 650 ti boost': 1500,
  'gtx 660': 2000, 'gtx 660 ti': 2300, 'gtx 670': 2500, 'gtx 680': 2700, 'gtx 690': 4000, 'gtx 745': 600,
  'gtx 750': 1400, 'gtx 750 ti': 1700, 'gtx 760': 2300, 'gtx 770': 2800, 'gtx 780': 3200, 'gtx 780 ti': 3800,
  'gtx titan': 3400, 'gtx titan black': 3900, 'gtx 950': 2400, 'gtx 960': 2800, 'gtx 970': 3700, 'gtx 980': 4300,
  'gtx 980 ti': 5400, 'gtx titan x': 5400,
  // NVIDIA — GTX 10 et 16
  'gtx 1050': 1800, 'gtx 1050 ti': 2400, 'gtx 1060 3gb': 3900, 'gtx 1060': 4200, 'gtx 1070': 6000,
  'gtx 1070 ti': 6800, 'gtx 1080': 7300, 'gtx 1080 ti': 9500, 'titan xp': 10000, 'gtx 1630': 1700,
  'gtx 1650': 3500, 'gtx 1650 super': 4900, 'gtx 1660': 5400, 'gtx 1660 super': 6000, 'gtx 1660 ti': 6200,
  // NVIDIA — RTX
  'rtx 2060': 7600, 'rtx 2060 super': 8800, 'rtx 2070': 9100, 'rtx 2070 super': 10000, 'rtx 2080': 11000,
  'rtx 2080 super': 11600, 'rtx 2080 ti': 13700, 'titan rtx': 14500, 'rtx 3050': 6100, 'rtx 3050 6gb': 4900,
  'rtx 3060': 8800, 'rtx 3060 ti': 11700, 'rtx 3070': 13500, 'rtx 3070 ti': 14500, 'rtx 3080': 17500,
  'rtx 3080 ti': 19500, 'rtx 3090': 19800, 'rtx 3090 ti': 21500, 'rtx 4050': 8500, 'rtx 4060': 10600,
  'rtx 4060 ti': 13500, 'rtx 4070': 17800, 'rtx 4070 super': 20500, 'rtx 4070 ti': 22700, 'rtx 4070 ti super': 24000,
  'rtx 4080': 28000, 'rtx 4080 super': 28300, 'rtx 4090': 36000, 'rtx 5050': 10500, 'rtx 5060': 13000,
  'rtx 5060 ti': 15000, 'rtx 5070': 22500, 'rtx 5070 ti': 28500, 'rtx 5080': 32500, 'rtx 5090': 48000,
  // AMD — Radeon HD
  'hd 5770': 700, 'hd 5850': 900, 'hd 5870': 1000, 'hd 6770': 750, 'hd 6850': 900, 'hd 6870': 1050,
  'hd 6950': 1200, 'hd 6970': 1300, 'hd 7750': 900, 'hd 7770': 1100, 'hd 7790': 1400, 'hd 7850': 1900,
  'hd 7870': 2000, 'hd 7950': 2600, 'hd 7970': 2900,
  // AMD — R7 / R9
  'r7 240': 400, 'r7 250': 700, 'r7 260x': 1500, 'r7 265': 1900, 'r7 360': 1500, 'r7 370': 1900,
  'r9 270': 2000, 'r9 270x': 2200, 'r9 280': 2700, 'r9 280x': 3000, 'r9 285': 2900, 'r9 290': 3800,
  'r9 290x': 4100, 'r9 380': 2900, 'r9 380x': 3200, 'r9 390': 4300, 'r9 390x': 4500, 'r9 fury': 5000,
  'r9 fury x': 5400, 'r9 nano': 5000,
  // AMD — RX
  'rx 460': 1700, 'rx 470': 3600, 'rx 480': 4100, 'rx 550': 1300, 'rx 560': 1900, 'rx 570': 3900,
  'rx 580': 4300, 'rx 590': 4700, 'rx vega 56': 6000, 'rx vega 64': 6800, 'radeon vii': 8700,
  'rx 5300': 3500, 'rx 5500': 4600, 'rx 5500 xt': 4800, 'rx 5600': 6800, 'rx 5600 xt': 7400, 'rx 5700': 8200, 'rx 5700 xt': 9200,
  'rx 6400': 3800, 'rx 6500 xt': 4600, 'rx 6600': 8000, 'rx 6600 xt': 9500, 'rx 6650 xt': 10000,
  'rx 6700': 11000, 'rx 6700 xt': 12500, 'rx 6750 xt': 13300, 'rx 6800': 16100, 'rx 6800 xt': 18500,
  'rx 6900 xt': 20000, 'rx 6950 xt': 21500, 'rx 7600': 10800, 'rx 7600 xt': 11000, 'rx 7700': 15000, 'rx 7700 xt': 17000,
  'rx 7800 xt': 19600, 'rx 7900 gre': 22000, 'rx 7900 xt': 26500, 'rx 7900 xtx': 30000,
  'rx 9060 xt': 15000, 'rx 9070': 26000, 'rx 9070 xt': 29500,
  // AMD — graphismes intégrés
  'vega 8': 1000, 'vega 11': 1200, 'radeon 660m': 1800, 'radeon 680m': 2400, 'radeon 760m': 2300,
  'radeon 780m': 2800, 'radeon 880m': 3200, 'radeon 890m': 3600,
  // Intel
  'hd graphics 4000': 250, 'hd graphics 4600': 350, 'hd graphics 520': 350, 'hd graphics 620': 400,
  'hd graphics 630': 500, 'uhd 620': 400, 'uhd 630': 500, 'uhd 730': 600, 'uhd 770': 750, 'iris xe': 1500,
  'arc graphics': 3000, 'arc 140v': 4000, 'arc a310': 3000, 'arc a380': 4300, 'arc a580': 10500,
  'arc a750': 12500, 'arc a770': 13900, 'arc b570': 13000, 'arc b580': 14500
}

/** Version DirectX prise en charge, par famille de carte. */
function gpuDirectX(name: string): number | undefined {
  const t = name.toLowerCase()
  if (/rtx|gtx\s?(6|7|9)\d\d|gtx\s?1[06]\d\d|titan|mx\s?\d|gt\s?(7|10)\d\d|rx\s|r9|r7|hd\s?7\d{3}|vega|radeon\s?(\d{3}m|vii)|arc|iris|uhd|hd graphics\s?(5|6)\d\d/.test(t)) return 12
  if (/gtx\s?[45]\d\d|gt\s?6\d\d|hd\s?[56]\d{3}|hd graphics\s?4\d{3}/.test(t)) return 11
  return undefined
}

const clean = (s: string) =>
  ' ' +
  s
    .toLowerCase()
    .replace(/®|™|\(r\)|\(tm\)/g, ' ')
    .replace(/geforce|nvidia|amd|ati|intel\(?r?\)?/g, ' ')
    .replace(/radeon(?!\s+(vii|\d{3}m))/g, ' ')
    .replace(/[-_/,]/g, ' ')
    .replace(/\s+/g, ' ') +
  ' '

export interface GpuMatch {
  name: string
  score: number
}

/** Toutes les cartes reconnues dans un texte (« GTX 1060 3 GB / RX 580 4 GB » → 2 cartes). */
export function gpuMatches(text: string): GpuMatch[] {
  const t = clean(text)
  const found: GpuMatch[] = []
  const push = (key: string, from: number, len: number) => {
    let score = GPU[key]
    if (!score) return false
    // Versions portables : environ 75 % de la version de bureau (Max-Q encore moins).
    const around = t.slice(from, from + len + 22)
    if (/max\s?q/.test(around)) score *= 0.65
    else if (/laptop|mobile|notebook|portable/.test(around) || /\d{3,4}m\b/.test(key)) score *= 0.75
    found.push({ name: key.toUpperCase().replace(/\b(TI|SUPER|XT|XTX|GRE)\b/g, (x) => (x === 'TI' ? 'Ti' : x === 'SUPER' ? 'Super' : x)), score: Math.round(score) })
    return true
  }
  for (const m of t.matchAll(/\b(gtx|rtx|gt|mx)\s?(\d{3,4})\s?(ti)?\s?(super|boost)?\b/g)) {
    const after = t.slice(m.index! + m[0].length, m.index! + m[0].length + 8)
    let key = `${m[1]} ${m[2]}${m[3] ? ' ti' : ''}${m[4] === 'super' ? ' super' : ''}${m[4] === 'boost' ? ' boost' : ''}`
    if (key === 'gtx 1060' && /^\s?3\s?(gb|go)/.test(after)) key = 'gtx 1060 3gb'
    if (key === 'rtx 3050' && /^\s?6\s?(gb|go)/.test(after)) key = 'rtx 3050 6gb'
    if (!GPU[key]) key = `${m[1]} ${m[2]}${m[3] ? ' ti' : ''}`
    if (!GPU[key]) key = `${m[1]} ${m[2]}`
    // Faute de frappe fréquente des éditeurs : « GTX 2070 », « RTX 1060 ».
    if (!GPU[key]) key = key.replace(/^[gr]tx/, (x) => (x === 'gtx' ? 'rtx' : 'gtx'))
    push(key, m.index!, m[0].length)
  }
  for (const m of t.matchAll(/\btitan\s?(xp|x|black|rtx)?\b/g)) push(m[1] === 'xp' ? 'titan xp' : m[1] === 'rtx' ? 'titan rtx' : `gtx titan${m[1] ? ' ' + m[1] : ''}`, m.index!, m[0].length)
  for (const m of t.matchAll(/\b(rx|r9|r7|hd)\s?(vega\s?\d{2}|\d{3,4}|fury|nano)\s?(xtx|xt|gre|x)?\b/g)) {
    const model = m[2].replace(/vega\s?/, 'vega ')
    const key = GPU[`${m[1]} ${model}${m[3] ? ' ' + m[3] : ''}`] ? `${m[1]} ${model}${m[3] ? ' ' + m[3] : ''}` : `${m[1]} ${model}`
    push(key, m.index!, m[0].length)
  }
  for (const m of t.matchAll(/\b(radeon vii|radeon \d{3}m|vega (?:8|11)\b|uhd(?: graphics)? \d{3}|hd graphics \d{3,4}|iris xe|arc (?:a|b)\d{3}|arc 140v|arc graphics)/g)) {
    const key = m[1].replace('uhd graphics', 'uhd')
    push(key, m.index!, m[0].length)
  }
  return found.length ? found : bareGpuMatches(text)
}

/** Modèles cités sans leur gamme : « NVIDIA 970 / AMD Radeon 290 », « GeForce 1060 », « 2060super/1080ti ». */
function bareGpuMatches(text: string): GpuMatch[] {
  const t = text.toLowerCase().replace(/®|™|\(r\)|\(tm\)/g, ' ').replace(/[-_]/g, ' ')
  const found: GpuMatch[] = []
  let amd = false
  for (const m of t.matchAll(/\b(nvidia|geforce|amd|ati|radeon|intel)\b|\brx\s?(56|64)\b|\b(\d{3,4})\s?(ti|xtx|xt|x)?\s?(super)?\b(?!\s?(?:mb|mo|gb|go|mhz|ghz|x\s?\d|p\b|series|s[ée]rie))/g)) {
    if (m[1]) {
      amd = !/nvidia|geforce/.test(m[1])
      continue
    }
    const model = m[2] ? `vega ${m[2]}` : m[3] + (m[4] ? ' ' + m[4] : '') + (m[5] ? ' super' : '')
    const families = amd || m[2] ? ['rx', 'r9', 'r7', 'hd'] : ['rtx', 'gtx', 'gt']
    const key = families.flatMap((f) => [`${f} ${model}`, `${f} ${model.replace(' x', 'x')}`]).find((k) => GPU[k])
    if (key) found.push({ name: key.toUpperCase(), score: GPU[key] })
  }
  return found
}

/**
 * Exigence sans modèle comparable, mais que toute carte récente dépasse : cartes d'avant 2012, puces intégrées,
 * simple version de DirectX, d'OpenGL ou de Shader Model. Rien si le texte parle de DirectX 12 ou de ray tracing.
 */
export function genericGpu(text: string): GpuMatch | undefined {
  const t = text.toLowerCase().replace(/®|™|\(r\)|\(tm\)/g, ' ')
  if (/(directx|direct3d|dx)\s?12|ray\s?tracing|rtx/.test(t)) return undefined
  if (/(geforce|nvidia|gt[sx]?)\s*(?:gt[sx]?\s*)?([6-9]\d00|[1-5]\d0)\b|\bx\d{3,4}\b|\bhd\s?[2-6]\d{3}\b|(geforce|gtx?)\s?[4-7]00\s?(series|s[ée]rie)|s[ée]ries? [6-9]\b/.test(t)) return { name: 'Carte d’avant 2012', score: 1000 }
  if (/intel.*\bhd\b|integrated|int[ée]gr[ée]e?|onboard/.test(t)) return { name: 'Puce graphique intégrée', score: 500 }
  if (/directx|direct\s?x|direct3d|\bdx\s?\d|opengl|shader|\bsm\s?\d|vulkan|^\s*any\b/.test(t)) return { name: 'Carte compatible', score: 1000 }
  return undefined
}

export const gpuScores = (text: string) => gpuMatches(text).map((g) => g.score)

/* =================================================================== */
/* Processeurs                                                         */
/* =================================================================== */

const INTEL_GEN: Record<number, number> = { 1: 0.85, 2: 1.0, 3: 1.08, 4: 1.18, 5: 1.22, 6: 1.35, 7: 1.45, 8: 1.7, 9: 1.8, 10: 2.0, 11: 2.2, 12: 2.9, 13: 3.3, 14: 3.4 }
const RYZEN_GEN: Record<number, number> = { 1: 1.5, 2: 1.7, 3: 2.1, 4: 2.0, 5: 2.6, 6: 2.7, 7: 3.1, 8: 3.0, 9: 3.4 }
// Écarts mesurés en jeu : un i7 ou un Ryzen 7 n'y devance que d'environ 10 % l'i5 ou le Ryzen 5 de sa génération.
const TIER: Record<string, number> = { '3': 0.6, '5': 1.0, '7': 1.12, '9': 1.2 }

/** Suffixe d'un modèle : les versions basse consommation sont nettement moins puissantes. */
function suffixFactor(suffix: string, amd: boolean): number {
  const s = suffix.toLowerCase()
  if (amd && s.includes('x3d')) return 1.15
  if (/^(u|y)$/.test(s) || s.startsWith('u')) return 0.65
  if (/^(hx)/.test(s)) return 1.0
  if (/^(h|hs|hk|hq|p)/.test(s)) return 0.88
  if (s === 't') return 0.85
  if (/^g/.test(s) && amd) return 0.95
  return 1
}

export interface CpuMatch {
  name: string
  score: number
}

export function cpuMatches(text: string): CpuMatch[] {
  const t = text.toLowerCase().replace(/®|™|\(r\)|\(tm\)/g, ' ').replace(/\s+/g, ' ')
  const found: CpuMatch[] = []
  for (const m of t.matchAll(/\b(?:core\s+)?i([3579])[\s-]?(\d{3,5})([a-z]{0,3})\b/g)) {
    const n = m[2]
    const gen = n.length === 3 ? 1 : n.length === 5 ? parseInt(n.slice(0, 2), 10) : parseInt(n[0], 10)
    if (!INTEL_GEN[gen]) continue
    found.push({ name: `Core i${m[1]}-${n}${m[3].toUpperCase()}`, score: TIER[m[1]] * INTEL_GEN[gen] * suffixFactor(m[3], false) })
  }
  for (const m of t.matchAll(/\bcore\s+ultra\s+([579])\s*(\d{3})?([a-z]{0,2})/g)) {
    const desktop = !!m[2] && m[2].startsWith('2') && !/[uvh]/.test(m[3])
    found.push({ name: `Core Ultra ${m[1]}${m[2] ? ' ' + m[2] + m[3].toUpperCase() : ''}`, score: TIER[m[1]] * (desktop ? 3.4 : 2.7) * suffixFactor(m[3] || '', false) })
  }
  for (const m of t.matchAll(/\bryzen\s+([3579])\s+(?:pro\s+)?(\d)(\d{3})([a-z0-9]{0,4})/g)) {
    const gen = parseInt(m[2], 10)
    if (!RYZEN_GEN[gen]) continue
    found.push({ name: `Ryzen ${m[1]} ${m[2]}${m[3]}${m[4].toUpperCase()}`, score: TIER[m[1]] * RYZEN_GEN[gen] * suffixFactor(m[4], true) })
  }
  for (const m of t.matchAll(/\bthreadripper\b/g)) found.push({ name: 'Threadripper', score: 3.0 + 0 * m.index! })
  for (const m of t.matchAll(/\bfx[\s-]?(\d)(\d{3})/g)) found.push({ name: `FX-${m[1]}${m[2]}`, score: { 4: 0.6, 6: 0.8, 8: 0.95, 9: 1.0 }[m[1]] ?? 0.7 })
  for (const m of t.matchAll(/\bxeon\s+e[35][\s-]?(\d{4})\s?v(\d)/g)) found.push({ name: `Xeon E3-${m[1]} v${m[2]}`, score: 0.95 + 0.08 * parseInt(m[2], 10) })
  if (/core\s?2\s?quad|\bq[6-9]\d{3}\b/.test(t)) found.push({ name: 'Core 2 Quad', score: 0.5 })
  else if (/core\s?2\s?duo|\be[4-8]\d{3}\b/.test(t)) found.push({ name: 'Core 2 Duo', score: 0.35 })
  if (/phenom\s?ii\s?x6/.test(t)) found.push({ name: 'Phenom II X6', score: 0.7 })
  else if (/phenom/.test(t)) found.push({ name: 'Phenom II', score: 0.55 })
  if (/athlon\s?(ii\s?)?x4|athlon\s?(200|300|3000)g/.test(t)) found.push({ name: 'Athlon', score: 0.55 })
  if (/\ba(8|10|12)[\s-]?\d{4}/.test(t)) found.push({ name: 'APU A-Series', score: 0.5 })
  for (const m of t.matchAll(/\bpentium\s+(?:gold\s+)?g(\d{4})/g)) found.push({ name: `Pentium G${m[1]}`, score: m[1].startsWith('5') || m[1].startsWith('6') || m[1].startsWith('7') ? 0.6 : 0.45 })
  if (/celeron/.test(t)) found.push({ name: 'Celeron', score: 0.3 })
  return found
}

/** Gamme citée sans modèle (« Intel Core i5 », « i5 7th gen / Ryzen 5 3rd gen », « Pentium 4 »). */
export function familyCpu(text: string): CpuMatch | undefined {
  const t = text.toLowerCase().replace(/®|™|\(r\)|\(tm\)/g, ' ').replace(/\s+/g, ' ')
  const found: CpuMatch[] = []
  for (const part of t.split(/\/|,|\||\bor\b|\bou\b/)) {
    const nth = part.match(/\b(\d{1,2})\s?(?:st|nd|rd|th|e|[èe]me)[\s-]*gen/)
    const recent = /recent|r[ée]cent|new|modern/.test(part)
    const intel = part.match(/\bi([3579])\b/)
    if (intel) {
      // Génération non précisée : la 4e (2013), époque où les éditeurs écrivaient encore « Core i5 » tout court.
      const gen = nth ? parseInt(nth[1], 10) : /skylake/.test(part) ? 6 : /sandy/.test(part) ? 2 : recent ? 10 : 4
      if (INTEL_GEN[gen]) found.push({ name: `Core i${intel[1]}${nth ? ` (génération ${gen})` : ''}`, score: TIER[intel[1]] * INTEL_GEN[gen] })
    }
    const ryzen = part.match(/\bryzen\s*([3579])(?:\s*(\d)(?:000|xxx))?/)
    if (ryzen) {
      // « Ryzen 3xxx » : série 3000 sans gamme, comptée comme un Ryzen 3.
      const series = ryzen[2] ?? part.match(/ryzen\s*(\d)xxx/)?.[1]
      const gen = series ? parseInt(series, 10) : nth ? ({ 1: 1, 2: 2, 3: 3, 4: 5, 5: 7, 6: 9 }[parseInt(nth[1], 10)] ?? 3) : recent ? 5 : 2
      if (RYZEN_GEN[gen]) found.push({ name: `Ryzen ${ryzen[1]}`, score: TIER[ryzen[1]] * RYZEN_GEN[gen] })
    }
    if (/\bfx\b/.test(part)) found.push({ name: 'AMD FX', score: 0.8 })
    if (/pentium|athlon|core duo|core 2|core2|turion|sempron/.test(part)) found.push({ name: 'Processeur d’avant 2010', score: 0.4 })
  }
  if (!found.length && /\bany\b|sse\s?\d|^\s*(x?64|64[\s-]?bits?)\s*$/.test(t)) return { name: 'Tout processeur 64 bits', score: 0.4 }
  return minOf(found, (c) => c.score)
}

export const cpuScores = (text: string) => cpuMatches(text).map((c) => c.score)

const WORD_CORES: Record<string, number> = { dual: 2, double: 2, quad: 4, hexa: 6, six: 6, octa: 8, eight: 8 }

/** Exigence « générique » : nombre de cœurs et fréquence (« Quad-core 2.8 GHz »). */
export function genericCpu(text: string): { cores?: number; ghz?: number } {
  const t = text.toLowerCase()
  const c = t.match(/\b(\d{1,2}|dual|double|quad|hexa|six|octa|eight)[\s-]?(?:core|cœurs?|coeurs?|c[oœ]urs?)/)
  const g = t.match(/(\d+(?:[.,]\d+)?)\s*ghz/)
  return {
    cores: c ? (WORD_CORES[c[1]] ?? parseInt(c[1], 10)) : undefined,
    ghz: g ? parseFloat(g[1].replace(',', '.')) : undefined
  }
}

/* =================================================================== */
/* Quantités                                                           */
/* =================================================================== */

/** Première quantité trouvée, en Go (« 12 GB de mémoire » → 12, « 512 Mo » → 0,5). */
export function sizeGb(text: string): number | undefined {
  const m = text.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(tb|to|gb|go|mb|mo)\b/)
  if (!m) return undefined
  const n = parseFloat(m[1].replace(',', '.'))
  return m[2] === 'tb' || m[2] === 'to' ? n * 1024 : m[2] === 'mb' || m[2] === 'mo' ? n / 1024 : n
}

/** Mémoire vidéo exigée dans la ligne « Graphiques » (« 4 GB VRAM », « 2 GB Dedicated Memory »). */
export function vramGb(text: string): number | undefined {
  // « GTX960,4GB » : la virgule sépare le modèle de sa mémoire, ce n'est pas 960,4 Go.
  const t = text.toLowerCase().replace(/(\d{3,4}),\s?(?=\d+\s*g)/g, '$1 ')
  const explicit = t.match(/(\d+(?:[.,]\d+)?)\s*(gb|go|g|mb|mo)\s*(?:of\s+)?(?:de\s+)?(vram|dedicated|d[ée]di[ée]e?|video|vid[ée]o|graphics memory|gddr\d?)/)
  if (explicit) return sizeGb(`${explicit[1]} ${explicit[2] === 'g' ? 'gb' : explicit[2]}`)
  // « GTX 1060 6 GB / RX 580 8 GB » : la mémoire suit le modèle ; on retient la plus petite.
  const sizes = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(gb|go)\b/g)].map((m) => parseFloat(m[1].replace(',', '.')))
  return sizes.length && gpuMatches(text).length ? Math.min(...sizes) : undefined
}

/* =================================================================== */
/* Verdict                                                             */
/* =================================================================== */

const ROW_KIND: [RegExp, CheckKind][] = [
  [/directx/i, 'directx'],
  [/syst[eè]me|os\b|exploitation|operating/i, 'os'],
  [/graphi|gpu|vid[ée]o|carte graphique/i, 'gpu'],
  [/processeur|cpu|processor/i, 'cpu'],
  [/m[ée]moire|ram|memory/i, 'ram'],
  [/stockage|espace|disque|storage|hard drive/i, 'storage']
]

/** Nature d'une ligne de Config requise (« Graphiques » → gpu). */
export function kindOf(label: string): CheckKind | undefined {
  if (/son|audio|sound|r[ée]seau|network|vr\b|note/i.test(label)) return undefined
  return ROW_KIND.find(([re]) => re.test(label))?.[1]
}

const row = (rows: RequirementRow[], kind: CheckKind) => rows.find((r) => kindOf(r.label) === kind)?.value
const allText = (rows: RequirementRow[]) => rows.map((r) => `${r.label} ${r.value}`).join(' · ')
const pct = (x: number) => `×${x >= 10 ? Math.round(x) : x.toFixed(1).replace('.', ',')}`
const minOf = <T,>(xs: T[], by: (x: T) => number) => (xs.length ? xs.reduce((a, b) => (by(b) < by(a) ? b : a)) : undefined)

/**
 * Marge au-dessus du minimum à partir de laquelle on est à l'aise quand le jeu ne publie pas de recommandé.
 * Sans elle, un jeu de 2009 sans config recommandée resterait « juste au minimum » sur n'importe quel PC.
 */
const COMFORT = 1.5

/**
 * Compare une valeur à deux seuils ; petite marge pour ne pas échouer à 15,9 Go contre 16 Go. `recTolerance` : part
 * du recommandé qui suffit. `comfort` : marge demandée au-dessus du minimum sans recommandé (1 : l'atteindre suffit).
 */
function grade(have: number, min?: number, rec?: number, { recTolerance = 0.95, comfort = COMFORT } = {}): Level {
  const ok = (need: number) => have >= need * 0.95
  if (min != null && !ok(min)) return 'below'
  if (rec != null) return have >= rec * recTolerance ? 'rec' : 'min'
  if (min != null) return have >= min * comfort * 0.95 ? 'rec' : 'min'
  return 'unknown'
}

function checkGpu(req: Requirements, hw: HardwareInfo): Check {
  const mine = gpuMatches(hw.gpu)
  const myBest = mine.length ? mine.reduce((a, b) => (b.score > a.score ? b : a)) : undefined
  const minText = row(req.minimum, 'gpu') ?? ''
  const recText = row(req.recommended, 'gpu') ?? ''
  const minNamed = minOf(gpuMatches(minText), (g) => g.score)
  const recNamed = minOf(gpuMatches(recText), (g) => g.score)
  const minG = minNamed ?? genericGpu(minText)
  const recG = recNamed ?? genericGpu(recText)
  const base: Check = { kind: 'gpu', level: 'unknown', confidence: 'low', have: hw.gpu, min: minG?.name, rec: recG?.name }
  if (!myBest || (!minG && !recG)) return base
  // Les scores sont approximatifs : à moins de 10 % du recommandé, la différence ne se voit pas en jeu.
  const level = grade(myBest.score, minG?.score, recG?.score, { recTolerance: 0.9 })
  const need = minG ?? recG!
  const named = (!minG || !!minNamed) && (!recG || !!recNamed)
  // Pas de rapport chiffré contre une exigence vague : il serait inventé.
  return { ...base, level, confidence: named ? 'high' : 'medium', ratio: need === minNamed || need === recNamed ? myBest.score / need.score : undefined }
}

function checkVram(req: Requirements, hw: HardwareInfo): Check | undefined {
  const min = vramGb(row(req.minimum, 'gpu') ?? '')
  const rec = vramGb(row(req.recommended, 'gpu') ?? '')
  if (min == null && rec == null) return undefined
  const base: Check = { kind: 'vram', level: 'unknown', confidence: 'low', have: hw.vramGb ? `${hw.vramGb} Go` : 'Inconnue', min: min != null ? `${min} Go` : undefined, rec: rec != null ? `${rec} Go` : undefined }
  if (!hw.vramGb) return base
  return { ...base, level: grade(hw.vramGb, min, rec), confidence: 'high' }
}

function checkCpu(req: Requirements, hw: HardwareInfo): Check {
  const mine = cpuMatches(hw.cpu)
  const myBest = mine.length ? mine.reduce((a, b) => (b.score > a.score ? b : a)) : undefined
  const minText = row(req.minimum, 'cpu') ?? ''
  const recText = row(req.recommended, 'cpu') ?? ''
  const minNamed = minOf(cpuMatches(minText), (c) => c.score)
  const recNamed = minOf(cpuMatches(recText), (c) => c.score)
  const minC = minNamed ?? familyCpu(minText)
  const recC = recNamed ?? familyCpu(recText)
  const base: Check = { kind: 'cpu', level: 'unknown', confidence: 'low', have: hw.cpu.replace(/\s+/g, ' ').trim(), min: minC?.name, rec: recC?.name }
  if (myBest && (minC || recC)) {
    const need = minC ?? recC!
    // Le processeur recommandé est indicatif : à 80 % de sa puissance, c'est presque toujours la carte graphique qui limite.
    const level = grade(myBest.score, minC?.score, recC?.score, { recTolerance: 0.8 })
    const named = (!minC || !!minNamed) && (!recC || !!recNamed)
    return { ...base, level, confidence: named ? 'high' : 'medium', ratio: need === minNamed || need === recNamed ? myBest.score / need.score : undefined }
  }
  // Exigence générique : nombre de cœurs et fréquence.
  const gMin = genericCpu(minText)
  const gRec = genericCpu(recText)
  if (!gMin.cores && !gRec.cores && !gMin.ghz && !gRec.ghz) return base
  const describe = (g: { cores?: number; ghz?: number }) =>
    [g.cores ? `${g.cores} cœurs` : '', g.ghz ? `${String(g.ghz).replace('.', ',')} GHz` : ''].filter(Boolean).join(' · ') || undefined
  const cores = hw.cpuCores
  // Un processeur récent fait bien plus par GHz qu'un ancien : la fréquence seule ne fait pas échouer.
  const modern = (myBest?.score ?? 0) >= 1.5
  const passes = (g: { cores?: number; ghz?: number }) =>
    (!g.cores || (cores != null && cores >= g.cores)) && (!g.ghz || modern || (hw.cpuGhz != null && hw.cpuGhz >= g.ghz * 0.9))
  if (cores == null && !modern) return { ...base, min: describe(gMin), rec: describe(gRec) }
  const hasRec = !!(gRec.cores || gRec.ghz)
  const hasMin = !!(gMin.cores || gMin.ghz)
  const level: Level = hasMin && !passes(gMin) ? 'below' : hasRec ? (passes(gRec) ? 'rec' : 'min') : modern ? 'rec' : 'min'
  return { ...base, level, confidence: 'medium', min: describe(gMin), rec: describe(gRec) }
}

function checkSize(kind: 'ram' | 'storage', req: Requirements, have: number | undefined, haveText: string): Check | undefined {
  const min = sizeGb(row(req.minimum, kind) ?? '')
  const rec = sizeGb(row(req.recommended, kind) ?? '')
  if (min == null && rec == null) return undefined
  const base: Check = { kind, level: 'unknown', confidence: 'low', have: haveText, min: min != null ? `${min} Go` : undefined, rec: rec != null ? `${rec} Go` : undefined }
  if (have == null) return base
  return { ...base, level: grade(have, min, rec, kind === 'storage' ? { comfort: 1 } : {}), confidence: 'high' }
}

function checkSsd(req: Requirements, ssd: boolean | undefined): Check | undefined {
  const needMin = /\bssd\b/i.test(allText(req.minimum))
  const needRec = /\bssd\b/i.test(allText(req.recommended))
  if (!needMin && !needRec) return undefined
  const base: Check = { kind: 'ssd', level: 'unknown', confidence: 'low', have: ssd == null ? 'Inconnu' : ssd ? 'SSD' : 'Disque dur (HDD)', min: needMin ? 'SSD' : 'Non', rec: needRec ? 'SSD' : undefined }
  if (ssd == null) return base
  return { ...base, level: ssd ? 'rec' : needMin ? 'below' : 'min', confidence: 'high' }
}

function checkOs(req: Requirements, hw: HardwareInfo): Check | undefined {
  const text = `${row(req.minimum, 'os') ?? ''} ${row(req.recommended, 'os') ?? ''}`.toLowerCase()
  if (!text.trim()) return undefined
  const minText = (row(req.minimum, 'os') ?? '').toLowerCase()
  const myVersion = /windows\s?11/i.test(hw.os) ? 11 : /windows\s?10/i.test(hw.os) ? 10 : undefined
  const needs11 = /windows\s?11/.test(minText) && !/windows\s?10|win\s?10|\b10\b/.test(minText)
  const needs64 = /64/.test(minText)
  const base: Check = { kind: 'os', level: 'unknown', confidence: 'low', have: hw.os + (hw.arch64 === false ? ' (32 bits)' : ''), min: row(req.minimum, 'os') }
  if (!myVersion) return base
  if ((needs11 && myVersion < 11) || (needs64 && hw.arch64 === false)) return { ...base, level: 'below', confidence: 'high' }
  return { ...base, level: 'rec', confidence: 'high' }
}

function checkDirectX(req: Requirements, hw: HardwareInfo): Check | undefined {
  const version = (t?: string) => {
    const m = t?.match(/(\d{1,2})(?:[.,]\d)?/)
    return m ? parseInt(m[1], 10) : undefined
  }
  const min = version(row(req.minimum, 'directx'))
  const rec = version(row(req.recommended, 'directx'))
  if (min == null && rec == null) return undefined
  const mine = gpuDirectX(hw.gpu)
  const base: Check = { kind: 'directx', level: 'unknown', confidence: 'low', have: mine ? `DirectX ${mine}` : 'Inconnu', min: min ? `DirectX ${min}` : undefined, rec: rec ? `DirectX ${rec}` : undefined }
  if (!mine) return base
  return { ...base, level: grade(mine, min, rec, { comfort: 1 }), confidence: 'high' }
}

/**
 * Verdict global. `freeGb` / `ssd` absents : jeu déjà installé, on n'évalue pas le stockage.
 * Insuffisant dès qu'un composant lu avec certitude est sous le minimum ; À l'aise si tous les composants lus
 * atteignent le recommandé (ou dépassent nettement le minimum s'il est seul publié) ; Non évaluable si ni la
 * carte graphique, ni sa mémoire, ni le processeur n'ont pu être comparés.
 */
export function verdict(req: Requirements, hw: HardwareInfo, opts: { freeGb?: number; ssd?: boolean; installed?: boolean } = {}): Verdict {
  const checks: Check[] = [checkGpu(req, hw), checkCpu(req, hw)]
  const optional = [
    checkVram(req, hw),
    checkSize('ram', req, hw.ramGb, `${hw.ramGb} Go`),
    opts.installed ? undefined : checkSize('storage', req, opts.freeGb, opts.freeGb != null ? `${opts.freeGb} Go libres` : 'Inconnu'),
    checkSsd(req, opts.ssd),
    checkOs(req, hw),
    checkDirectX(req, hw)
  ]
  for (const c of optional) if (c) checks.push(c)

  const known = checks.filter((c) => c.level !== 'unknown')
  const gpu = checks[0]
  const cpu = checks[1]
  let level: Level
  if (known.some((c) => c.level === 'below')) level = 'below'
  else if (gpu.level === 'unknown' && cpu.level === 'unknown' && !known.some((c) => c.kind === 'vram')) level = 'unknown'
  else if (known.some((c) => c.level === 'min')) level = 'min'
  else level = 'rec'

  const confidence: Confidence =
    gpu.confidence === 'high' && cpu.confidence === 'high' ? 'high' : gpu.level !== 'unknown' || cpu.level !== 'unknown' ? 'medium' : 'low'
  return { level, confidence, checks }
}

/** Le contrôle qui correspond à une ligne de la Config requise. */
export function checkForRow(v: Verdict, label: string): Check | undefined {
  const kind = kindOf(label)
  if (!kind) return undefined
  if (kind === 'gpu') {
    const gpu = v.checks.find((c) => c.kind === 'gpu')
    const vram = v.checks.find((c) => c.kind === 'vram')
    // Si le modèle n'est pas lisible, la ligne est jugée sur la mémoire vidéo.
    return gpu?.level === 'unknown' && vram ? vram : gpu
  }
  if (kind === 'storage') return v.checks.find((c) => c.kind === 'storage') ?? v.checks.find((c) => c.kind === 'ssd')
  return v.checks.find((c) => c.kind === kind)
}

export { pct as formatRatio }
