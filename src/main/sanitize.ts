// Nettoyage du HTML des descriptions Steam : on garde la mise en forme (titres, gras, listes,
// images), on retire tout le reste (scripts, styles, liens, vidéos, attributs).

const KEEP = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'blockquote', 'hr', 'span', 'div'])
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|video|audio|noscript|template|svg|math|form|select|textarea)\b[\s\S]*?<\/\1\s*>/gi
const RENAME: Record<string, string> = { b: 'strong', i: 'em', h1: 'h3', h2: 'h3', h4: 'h3', h5: 'h3', h6: 'h3', div: 'p', span: '' }

const imgSrc = (attrs: string) => attrs.match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean)

export function sanitizeHtml(html: string | undefined): string | undefined {
  if (!html) return undefined
  let s = html.replace(/<!--[\s\S]*?-->/g, '').replace(DROP_WITH_CONTENT, '')
  s = s.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (_m, close: string, rawTag: string, attrs: string) => {
    const tag = rawTag.toLowerCase()
    if (!KEEP.has(tag)) return tag === 'a' || tag === 'source' ? '' : ' '
    if (tag === 'img') {
      const src = imgSrc(attrs)
      // Seules les images en https (CDN Steam) sont gardées ; jamais d'attribut d'événement.
      return src && /^https:\/\/[^\s"'<>]+$/i.test(src) ? `<img src="${src.replace(/"/g, '&quot;')}" alt="" loading="lazy">` : ''
    }
    const out = RENAME[tag] ?? tag
    if (!out) return ''
    if (tag === 'br' || tag === 'hr') return `<${out}>`
    return `<${close}${out}>`
  })
  // Steam enchaîne souvent des <br> : on les regroupe en paragraphes.
  s = s
    .replace(/(\s*<br>\s*){3,}/g, '<br><br>')
    .replace(/<p>\s*<\/p>/g, '')
    // Steam met ses propres puces (« ▪ », « ■ ») devant les titres : la mise en forme de l'appli les remplace.
    .replace(/<h3>(\s|&nbsp;)*[■▪●•◆►▶]\s*/g, '<h3>')
    .replace(/^(\s*<br>)+|(<br>\s*)+$/g, '')
    .trim()
  return s || undefined
}
