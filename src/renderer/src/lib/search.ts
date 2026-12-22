// Recherche tolérante d'un jeu par son nom, partagée par toutes les recherches de l'appli : accents, ponctuation,
// sigles (« gta5 », « botw »), chiffres romains, mots collés, et fautes de frappe quand rien d'autre ne correspond.

const simplify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©'’]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Garde les derniers calculs : une frappe relit la même recherche pour des centaines de jeux. */
function memo<T>(f: (s: string) => T): (s: string) => T {
  const known = new Map<string, T>()
  return (s) => {
    let v = known.get(s)
    if (v === undefined) {
      if (known.size > 20_000) known.clear()
      known.set(s, (v = f(s)))
    }
    return v
  }
}

/** Sans accents, majuscules ni ponctuation : « pokemon » trouve « Pokémon », « spider man » « Spider-Man », « assassins » « Assassin's ». */
export const plain = memo(simplify)

const ROMAN = ['ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi']
const NUMBERS = new Map(ROMAN.map((r, i) => [r, String(i + 2)]))
/** « V » vaut « 5 ». */
const digits = (w: string) => NUMBERS.get(w) ?? w
const isNumber = (w: string) => /^\d+$/.test(w)

/** Petits mots : un sigle les garde (« botw ») ou les saute, et une recherche approximative s'en passe. */
const SMALL = new Set(['the', 'of', 'and', 'a', 'an', 'in', 'to', 'at', 'le', 'la', 'les', 'de', 'des', 'du', 'et', 'l', 'd'])
/** Surnoms que les initiales du nom ne donnent pas. */
const NICKNAMES: Record<string, string> = { r6: 'rainbow six', btd6: 'bloons td 6', cp2077: 'cyberpunk 2077' }

interface Name {
  text: string
  words: string[]
  /** Le nom collé, à partir de chacun de ses mots. */
  joined: string[]
  /** Sigles à partir du premier mot, puis à partir des suivants. */
  initials: string[]
  inner: string[]
}

const analyse = memo((name: string): Name => {
  const text = plain(name)
  const words = text ? text.split(' ') : []
  // Un nombre reste entier : « Cyberpunk 2077 » donne « c2077 », « Grand Theft Auto V » « gtav » et « gta5 ».
  const sigles = (list: string[]) => {
    const roman = list.map((w) => (isNumber(w) || NUMBERS.has(w) ? w : w[0])).join('')
    const arabic = list.map((w) => (isNumber(digits(w)) ? digits(w) : w[0])).join('')
    return [roman, arabic]
  }
  const big = words.filter((w) => !SMALL.has(w))
  return {
    text,
    words,
    joined: words.map((_, i) => words.slice(i).join('')),
    initials: [...sigles(words), ...sigles(big)],
    inner: [...words.slice(1).flatMap((_, i) => sigles(words.slice(i + 1))), ...big.slice(1).flatMap((_, i) => sigles(big.slice(i + 1)))]
  }
})

/** Le début d'un sigle, sans couper un nombre : « gta2 » n'est pas « gta2077 ». */
const startsSigle = (sigle: string, w: string) => sigle.startsWith(w) && !(/\d$/.test(w) && /\d/.test(sigle[w.length] ?? ''))
const isInitials = (n: Name, w: string) => w.length >= 2 && !isNumber(w) && n.initials.some((s) => startsSigle(s, w))
/** Sigle au milieu du nom (« bo3 » dans « Call of Duty: Black Ops III ») : trois signes, ou deux avec un chiffre. */
const isInner = (n: Name, w: string) => (w.length >= 3 || (w.length === 2 && /\d/.test(w))) && !isNumber(w) && n.inner.some((s) => startsSigle(s, w))

/** Un mot de la recherche se retrouve dans le nom : tel quel, en chiffres romains ou en sigle. */
function hasWord(n: Name, w: string): boolean {
  if (n.words.some((x) => x.startsWith(w) || digits(x) === digits(w))) return true
  return !isNumber(w) && ((!NUMBERS.has(w) && n.text.includes(w)) || isInitials(n, w) || isInner(n, w))
}

/** 0 : nom exact ; 1 : début du nom ; 2 : début d'un mot ou sigle du nom ; 3 : mots dans le désordre, collés, ou sigle partiel ; null : rien. */
export function nameRank(name: string, query: string): number | null {
  const q = plain(query)
  if (!q) return null
  const n = analyse(name)
  if (n.text === q) return 0
  if (n.text.startsWith(q)) return 1
  if (` ${n.text}`.includes(` ${q}`) || isInitials(n, q)) return 2
  const glued = q.replace(/ /g, '')
  if (glued.length >= 4 && n.joined.some((j) => j.startsWith(glued))) return 2
  if (q.split(' ').every((w) => hasWord(n, w))) return 3
  return NICKNAMES[glued] && n.text.includes(NICKNAMES[glued]) ? 2 : null
}

const squash = memo((s: string) => s.replace(/(\p{L})\1+/gu, '$1'))
/** Fautes admises selon la longueur ; aucune sur un mot trop court, qui ressemblerait à tout. */
const allowed = (len: number) => (len < 4 ? 0 : len < 8 ? 1 : 2)

/**
 * Fautes (lettre en trop, oubliée, changée ou deux lettres inversées) entre `q` et `w` ou, le nom étant souvent
 * tapé à moitié, le début de `w`. Les lettres doublées ne comptent pas. Infinity au-delà des fautes admises.
 */
function typos(query: string, word: string): number {
  const [q, w] = [squash(query), squash(word)]
  const max = allowed(query.length)
  if (!max || q.length < 3 || !w) return Infinity
  // La première lettre est rarement fausse : sur un mot court, elle doit être là.
  if (q.length < 6 && q[0] !== w[0] && !(q[0] === w[1] && q[1] === w[0])) return Infinity
  const width = Math.min(w.length, q.length + max)
  let before: number[] = []
  let last = Array.from({ length: width + 1 }, (_, j) => j)
  for (let i = 1; i <= q.length; i++) {
    const row = [i]
    for (let j = 1; j <= width; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (q[i - 1] === w[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && q[i - 1] === w[j - 2] && q[i - 2] === w[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1)
    }
    if (Math.min(...row) > max) return Infinity
    ;[before, last] = [last, row]
  }
  // Mot court : comparé en entier, son début ressemblerait à trop de noms.
  const best = query.length < 5 ? (width === w.length ? last[width] : Infinity) : Math.min(...last)
  return best <= max ? best : Infinity
}

/** Nombre de fautes qui séparent la recherche du nom, ou null s'il ne lui ressemble pas. Les nombres doivent être justes. */
export function typoRank(name: string, query: string): number | null {
  const n = analyse(name)
  const all = plain(query).split(' ').filter(Boolean)
  const words = all.filter((w) => !SMALL.has(w))
  if (!words.length) return null
  const glued = all.join('')
  const numbers = glued.match(/\d+/g) ?? []
  let best = Infinity
  if (numbers.every((d) => n.words.some((w) => digits(w) === d))) best = Math.min(...n.joined.map((j) => typos(glued, j)))
  let sum = 0
  for (const w of words) sum += hasWord(n, w) ? 0 : /\d/.test(w) ? Infinity : Math.min(...n.words.map((x) => typos(w, x)))
  best = Math.min(best, sum)
  return Number.isFinite(best) ? best : null
}

const bestOf = (names: (string | undefined)[], rank: (name: string) => number | null): number | null =>
  names.reduce<number | null>((best, name) => {
    const r = name ? rank(name) : null
    return r === null ? best : best === null ? r : Math.min(best, r)
  }, null)

export const bestNameRank = (names: (string | undefined)[], query: string) => bestOf(names, (n) => nameRank(n, query))
export const bestTypoRank = (names: (string | undefined)[], query: string) => bestOf(names, (n) => typoRank(n, query))

/** Vrai si chaque mot de la recherche est dans l'un des noms ou dans `text` (genres, studios, notes…). */
export function matchesText(names: (string | undefined)[], text: string, query: string): boolean {
  const hay = plain(text)
  return plain(query)
    .split(' ')
    .every((w) => hay.includes(w) || names.some((name) => name && hasWord(analyse(name), w)))
}

/** Éléments qui correspondent ; à défaut, ceux dont le nom ressemble le plus à la recherche (fautes de frappe). */
export function smartFilter<T>(list: T[], query: string, names: (t: T) => (string | undefined)[], also?: (t: T) => boolean): T[] {
  if (!plain(query)) return query.trim() ? [] : list
  const ranks = list.map((t) => bestNameRank(names(t), query))
  // Deux lettres (« ac », « er ») : si un mot ou un sigle commence ainsi, les noms qui les contiennent au milieu sont écartés.
  if (plain(query).length <= 2 && ranks.some((r) => r !== null && r <= 2)) return list.filter((_, i) => ranks[i] !== null && ranks[i]! <= 2)
  const exact = list.filter((t, i) => ranks[i] !== null || also?.(t))
  if (exact.length) return exact
  const close = list.map((t) => ({ t, r: bestTypoRank(names(t), query) })).filter((x): x is { t: T; r: number } => x.r !== null)
  const min = Math.min(...close.map((x) => x.r))
  return close.filter((x) => x.r === min).map((x) => x.t)
}
