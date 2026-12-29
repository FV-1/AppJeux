import type { RequirementRow, Requirements } from '@shared/types'

const SCENE_GROUPS =
  /\b(codex|cpy|plaza|rune|skidrow|reloaded|empress|tenoke|flt|razor1911|darksiders|hoodlum|prophet|doge|fitgirl|dodi|elamigos|gog|repack|multi\d*|proper|rip|steamrip|portable|x64|x86|win64|win32|pc)\b/gi

/** Transforme un nom de dossier (« Elden.Ring.v1.10-RUNE ») en nom de jeu cherchable (« Elden Ring »). */
export function cleanName(folderName: string): string {
  let s = folderName
  s = s.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
  s = s.replace(/-[A-Za-z0-9]+$/, ' ') // suffixe de groupe : « -RUNE »
  s = s.replace(/(^|[\s._-])v(ersion)?[\s._]?\d+([._-]\d+)*[a-z]?(?=$|[\s._-])/gi, ' ')
  s = s.replace(/[._]+/g, ' ')
  s = s.replace(/\b(build|update|patch)\s?\d+\b/gi, ' ')
  s = s.replace(/\b\d+(\.\d+){1,}\b/g, ' ')
  s = s.replace(SCENE_GROUPS, ' ')
  s = s.replace(/\bdirectors\b/gi, "Director's")
  s = s.replace(/\s+-\s+/g, ' ')
  s = s.replace(/\s{2,}/g, ' ').trim()
  return s || folderName.trim()
}

export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©'’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>()
  const t = s.replace(/ /g, '')
  for (let i = 0; i < t.length - 1; i++) {
    const b = t.slice(i, i + 2)
    m.set(b, (m.get(b) ?? 0) + 1)
  }
  return m
}

/** Similarité de Dice sur les bigrammes, entre 0 et 1. */
export function similarity(a: string, b: string): number {
  const na = normalize(a)
  const nb = normalize(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  const A = bigrams(na)
  const B = bigrams(nb)
  let inter = 0
  let total = 0
  for (const [k, v] of A) {
    inter += Math.min(v, B.get(k) ?? 0)
    total += v
  }
  for (const v of B.values()) total += v
  const dice = total ? (2 * inter) / total : 0
  // Bonus quand un nom contient entièrement l'autre (« Hades » ⊂ « Hades II » reste < 1).
  const contains = na.includes(nb) || nb.includes(na) ? 0.1 : 0
  return Math.min(0.99, dice + contains)
}

/** Mentions d'édition ou de contenu ajoutées au nom d'un jeu, absentes de son nom officiel. */
const EDITION =
  /\s*[-–—:]?\s*\b(all|with|incl(uding)?\.?|\+)?\s*dlcs?\b|\b(the\s+)?(deluxe|ultimate|complete|definitive|gold|premium|standard|enhanced|special|collector'?s?|digital|anniversary|goty|game of the year)(\s+(hd\s+)?edition)?\b|(^|\s)[ÉéEe]dition\s+\S+|\b(hd\s+)?(remake|remaster(ed)?)\b|\bhd\b/gi

/**
 * Noms à essayer pour retrouver un jeu, du plus fidèle au plus court : tel quel, sans les mentions d'édition,
 * puis sans le sous-titre (« Jeu : sous-titre », « Jeu - sous-titre »). Ce dernier, trop court pour être
 * sûr (« Grand Theft Auto » pour « Grand Theft Auto: The Trilogy »), n'accepte qu'un nom identique (strict).
 */
export function titleVariants(title: string): { term: string; strict: boolean }[] {
  const base = title.replace(/[™®©]/g, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s{2,}/g, ' ').trim()
  const plain = base.normalize('NFC').replace(EDITION, ' ').replace(/(\s+[-–—:])+\s*$/, '').replace(/\s{2,}/g, ' ').trim()
  const head = plain.split(/\s+[-–—]\s+|\s*:\s+/)[0].trim()
  const out: { term: string; strict: boolean }[] = []
  // Deux mots qui n'en font qu'un dans le nom officiel (« Cluster Truck » pour « Clustertruck »).
  const joined = plain.split(/\s+/).length === 2 ? plain.replace(/\s+/g, '') : ''
  for (const [term, strict] of [[title.trim(), false], [base, false], [plain, false], [joined, true], [head, true]] as const) {
    if (normalize(term).length >= 3 && !out.some((v) => normalize(v.term) === normalize(term))) out.push({ term, strict })
  }
  return out
}

/**
 * Le résultat correspond-il au nom cherché ? Noms assez proches, ou nom cherché qui est le début du nom
 * officiel (« Sekiro » pour « Sekiro: Shadows Die Twice ») : seulement pour le premier résultat de la
 * recherche, que la source classe par pertinence. `strict` : nom identique seulement.
 */
export function sameGame(query: string, name: string, first: boolean, strict = false): boolean {
  const q = normalize(query)
  if (strict) return q === normalize(name)
  if (similarity(query, name) >= 0.6) return true
  return first && q.length >= 4 && normalize(name).startsWith(q + ' ')
}

const EXE_EXCLUDE =
  /(unins|uninstall|setup|install|vc_?redist|vcredist|dxsetup|directx|dotnet|redist|crash|reporter|cefsubprocess|helper|prereq|easyanticheat|battleye|be_service|ue4prereq|notification|update|patcher|config|settings|benchmark|server|dedicated|touchup|quicksfv|activation|register)/i

export interface ExeFile {
  /** Chemin relatif au Dossier d'installation, avec des « \ » ou des « / ». */
  rel: string
  size: number
}

/** Classe les exécutables d'un dossier : le premier est l'Exécutable principal deviné. */
export function rankExes(files: ExeFile[], gameName: string): { rel: string; score: number }[] {
  return files
    .map((f) => {
      const parts = f.rel.split(/[\\/]/)
      const base = parts[parts.length - 1].replace(/\.exe$/i, '')
      let score = similarity(base, gameName) * 50
      if (EXE_EXCLUDE.test(base)) score -= 80
      if (/shipping/i.test(base)) score += 15
      if (/(win64|x64|bin64)/i.test(f.rel)) score += 6
      if (/launcher/i.test(base)) score -= 8
      score -= (parts.length - 1) * 4
      score += Math.min(20, Math.log2(Math.max(1, f.size / 1_000_000)) * 3)
      return { rel: f.rel, score: Math.round(score * 10) / 10 }
    })
    .sort((a, b) => b.score - a.score)
}

export function launchTargetIn(files: ExeFile[], launch: string | undefined): string | undefined {
  const target = launch?.trim().replace(/\\/g, '/').replace(/^\.?\/+/, '').toLowerCase()
  if (!target || !target.endsWith('.exe')) return undefined
  return files
    .map(f => f.rel)
    .filter(rel => { const r = rel.replace(/\\/g, '/').toLowerCase(); return r === target || r.endsWith('/' + target) })
    .sort((a, b) => a.length - b.length)[0]
}

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** Lit le HTML de « pc_requirements » renvoyé par l'API Steam. */
export function parseSteamRequirements(html: string | undefined): RequirementRow[] {
  if (!html) return []
  const rows: RequirementRow[] = []
  const items = html.match(/<li>[\s\S]*?<\/li>/gi) ?? []
  for (const li of items) {
    const m = li.match(/<strong>([\s\S]*?)<\/strong>([\s\S]*)<\/li>/i)
    if (!m) {
      const text = decode(li)
      if (text) rows.push({ label: 'Note', value: text })
      continue
    }
    const label = decode(m[1]).replace(/\s*:\s*$/, '')
    const value = decode(m[2]).replace(/^:\s*/, '')
    if (label && value) rows.push({ label, value })
  }
  return rows
}

export function steamRequirements(req: unknown): Requirements | undefined {
  if (!req || Array.isArray(req)) return undefined
  const r = req as { minimum?: string; recommended?: string }
  const minimum = parseSteamRequirements(r.minimum)
  const recommended = parseSteamRequirements(r.recommended)
  if (!minimum.length && !recommended.length) return undefined
  return { minimum, recommended }
}
