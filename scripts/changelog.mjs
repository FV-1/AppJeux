// CHANGELOG.md : la section « Non publié » devient celle de la version publiée, précédée des notes de la publication.

const UNRELEASED = '## Non publié'

/** Texte du changelog après publication de `version` (date au format jj/mm/aaaa). */
export function addRelease(text, version, notes, date = new Date()) {
  const day = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`
  const start = text.indexOf(UNRELEASED)
  if (start < 0) throw new Error('CHANGELOG.md : section « Non publié » introuvable')
  const bodyStart = start + UNRELEASED.length
  const next = text.indexOf('\n## ', bodyStart)
  const end = next < 0 ? text.length : next + 1
  const body = text.slice(bodyStart, end).trim()
  const section = [`## ${version} — ${day}`, notes.trim(), body].filter(Boolean).join('\n\n')
  return text.slice(0, start) + `${UNRELEASED}\n\n${section}\n\n` + text.slice(end).replace(/^\n+/, '')
}

/** Contenu de la section `version` du changelog (sans son titre) : les notes de sa release GitHub. Vide si elle manque. */
export function releaseSection(text, version) {
  const head = new RegExp(`^## ${version.replace(/\./g, '\\.')}(?: —.*)?$`, 'm').exec(text)
  if (!head) return ''
  const bodyStart = head.index + head[0].length
  const next = text.indexOf('\n## ', bodyStart)
  return text.slice(bodyStart, next < 0 ? text.length : next).trim()
}
