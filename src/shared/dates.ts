// Dates de sortie : reçues en texte (Steam en français ou en anglais, IGDB, année seule), ramenées à une date ISO
// pour les trier et les afficher partout de la même façon.

const MONTHS: [RegExp, number][] = [
  [/^janv?|^jan/, 1],
  [/^f[ée]v|^feb/, 2],
  [/^mars?|^mar/, 3],
  [/^avr|^apr/, 4],
  [/^mai|^may/, 5],
  [/^juin|^jun/, 6],
  [/^juil|^jul/, 7],
  [/^ao[uû]|^aug/, 8],
  [/^sept?|^sep/, 9],
  [/^oct/, 10],
  [/^nov/, 11],
  [/^d[ée]c|^dec/, 12]
]

const monthOf = (word: string): number | undefined => MONTHS.find(([re]) => re.test(word.toLowerCase()))?.[1]
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Date ISO (« 2020-08-03 », « 2020-08 » ou « 2020 ») d'une date de sortie écrite en clair ; undefined si elle n'est
 * pas reconnue (« Bientôt », « T3 2026 »…).
 */
export function parseReleaseDate(text: string | undefined): string | undefined {
  if (!text) return undefined
  const t = text.trim().replace(/\s+/g, ' ')
  let m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(t)
  if (m) return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`
  // « 3 août 2020 », « 6 oct. 2014 »
  m = /^(\d{1,2})(?:er)? ([a-zéûô]+)\.? (\d{4})$/i.exec(t)
  if (m && monthOf(m[2])) return `${m[3]}-${pad(monthOf(m[2])!)}-${pad(+m[1])}`
  // « Aug 3, 2020 »
  m = /^([a-z]+)\.? (\d{1,2}),? (\d{4})$/i.exec(t)
  if (m && monthOf(m[1])) return `${m[3]}-${pad(monthOf(m[1])!)}-${pad(+m[2])}`
  // « août 2020 », « Aug 2020 »
  m = /^([a-zéûô]+)\.? (\d{4})$/i.exec(t)
  if (m && monthOf(m[1])) return `${m[2]}-${pad(monthOf(m[1])!)}`
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`
  m = /^(\d{4})$/.exec(t)
  if (m) return m[1]
  return undefined
}

/** Date de sortie affichée : « 3 août 2020 », « août 2020 », « 2020 » ; le texte d'origine s'il n'est pas reconnu. */
export function formatReleaseDate(text: string | undefined): string | undefined {
  const iso = parseReleaseDate(text)
  if (!iso) return text?.trim() || undefined
  const [y, mo, d] = iso.split('-').map(Number)
  if (!mo) return String(y)
  const date = new Date(y, mo - 1, d || 1)
  return d
    ? date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    : date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
}

/** Clé de tri d'une date de sortie (0 si inconnue). */
export function releaseKey(text: string | undefined): number {
  const iso = parseReleaseDate(text)
  if (!iso) return 0
  const [y, mo, d] = iso.split('-').map(Number)
  return y * 10_000 + (mo || 0) * 100 + (d || 0)
}
