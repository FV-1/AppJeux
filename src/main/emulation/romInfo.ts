// Lecture d'un Fichier de jeu Switch (NSP, XCI) sans clé ni déchiffrement : seulement les en-têtes en clair.
// Les fichiers viennent de l'utilisateur et sont traités comme non fiables : toutes les tailles et positions
// lues sont bornées avant usage, rien n'est exécuté ni modifié.
import { open, stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { RomContent } from '@shared/types'
import { contentOfTitleId, TITLE_ID } from '@shared/emulation'

export interface RomInfo {
  format: 'nsp' | 'xci'
  content: RomContent
  /** Identifiant de titre en majuscules. */
  titleId?: string
  version?: string
  /** Nom du jeu lu dans le fichier, sinon tiré du nom de fichier. */
  name: string
  sizeBytes: number
}

/** Fichier refusé : le message est montré tel quel à l'utilisateur. */
export class RomError extends Error {}

/** Plus petit fichier de jeu plausible (en-têtes compris) et plus gros (une cartouche fait au plus 32 Go). */
const MIN_SIZE = 0x200
const MAX_SIZE = 64 * 1024 ** 3
/** Limites de la table des fichiers d'un NSP (quelques dizaines d'entrées en pratique). */
const MAX_ENTRIES = 1024
const MAX_NAMES = 64 * 1024
const MAX_XML = 512 * 1024

export const ROM_FORMATS = ['nsp', 'xci'] as const
export const formatOf = (path: string): 'nsp' | 'xci' | null => {
  const ext = extname(path).slice(1).toLowerCase()
  return ext === 'nsp' || ext === 'xci' ? ext : null
}

/** Lit l'en-tête d'un Fichier de jeu ; RomError s'il n'est pas valide. */
export async function inspectRom(path: string): Promise<RomInfo> {
  const format = formatOf(path)
  if (!format) throw new RomError('Format non pris en charge (NSP ou XCI attendu)')
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) throw new RomError('Fichier introuvable ou illisible')
  if (info.size < MIN_SIZE) throw new RomError('Fichier trop petit : il est incomplet ou corrompu')
  if (info.size > MAX_SIZE) throw new RomError('Taille anormale pour un jeu Switch')
  const fromName = parseFileName(path)
  const handle = await open(path, 'r').catch(() => null)
  if (!handle) throw new RomError('Fichier illisible (accès refusé ou fichier ouvert ailleurs)')
  try {
    const read = async (position: number, length: number): Promise<Buffer> => {
      const buf = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buf, 0, length, position)
      return buf.subarray(0, bytesRead)
    }
    let meta: Partial<RomInfo> = {}
    if (format === 'xci') {
      // En-tête de cartouche : « HEAD » à 0x100. Son contenu est chiffré : le reste vient du nom de fichier.
      if ((await read(0x100, 4)).toString('latin1') !== 'HEAD') throw new RomError('Ce fichier n’est pas un XCI valide')
    } else {
      meta = await readNsp(read, info.size)
    }
    const titleId = meta.titleId ?? fromName.titleId
    const content: RomContent = meta.content ?? (titleId ? contentOfTitleId(titleId) : fromName.content)
    return { format, content, titleId, version: meta.version ?? fromName.version, name: meta.name || fromName.name, sizeBytes: info.size }
  } finally {
    await handle.close().catch(() => undefined)
  }
}

type Reader = (position: number, length: number) => Promise<Buffer>

/** Table des fichiers d'un NSP (conteneur PFS0), puis métadonnées en clair (cnmt.xml, nacp.xml, ticket). */
async function readNsp(read: Reader, size: number): Promise<Partial<RomInfo>> {
  const head = await read(0, 16)
  if (head.length < 16 || head.toString('latin1', 0, 4) !== 'PFS0') throw new RomError('Ce fichier n’est pas un NSP valide')
  const count = head.readUInt32LE(4)
  const namesSize = head.readUInt32LE(8)
  if (count === 0 || count > MAX_ENTRIES || namesSize > MAX_NAMES) throw new RomError('NSP corrompu (table des fichiers invalide)')
  const tableSize = count * 24
  const table = await read(16, tableSize + namesSize)
  if (table.length < tableSize + namesSize) throw new RomError('NSP incomplet')
  const dataStart = 16 + tableSize + namesSize
  const entries: { name: string; offset: number; size: number }[] = []
  for (let i = 0; i < count; i++) {
    const at = i * 24
    const offset = Number(table.readBigUInt64LE(at))
    const length = Number(table.readBigUInt64LE(at + 8))
    const nameAt = table.readUInt32LE(at + 16)
    if (nameAt >= namesSize) throw new RomError('NSP corrompu (nom de fichier invalide)')
    const end = table.indexOf(0, tableSize + nameAt)
    const name = table.toString('utf8', tableSize + nameAt, end < 0 ? tableSize + namesSize : end)
    if (dataStart + offset + length > size) throw new RomError('NSP incomplet (contenu tronqué)')
    entries.push({ name, offset: dataStart + offset, size: length })
  }
  const xml = async (suffix: string): Promise<string | null> => {
    const e = entries.find((x) => x.name.toLowerCase().endsWith(suffix))
    if (!e || e.size > MAX_XML) return null
    return (await read(e.offset, e.size)).toString('utf8')
  }
  const out: Partial<RomInfo> = {}
  const cnmt = await xml('.cnmt.xml')
  if (cnmt) {
    const type = tag(cnmt, 'Type')
    const id = tag(cnmt, 'Id')?.replace(/^0x/i, '')
    if (id && TITLE_ID.test(id)) out.titleId = id.toUpperCase()
    if (type === 'Application') out.content = 'base'
    else if (type === 'Patch') out.content = 'update'
    else if (type === 'AddOnContent') out.content = 'dlc'
    const v = Number(tag(cnmt, 'Version'))
    // Version interne : 65536 par mise à jour. 0 (jeu de base sans mise à jour) n'apprend rien.
    if (Number.isInteger(v) && v > 0) out.version = `v${v}`
  }
  if (!out.titleId) {
    // Ticket : son nom est l'identifiant des droits, qui commence par l'identifiant de titre.
    const tik = entries.map((e) => e.name.match(/^([0-9a-f]{16})[0-9a-f]{16}\.tik$/i)?.[1]).find((x) => x && TITLE_ID.test(x))
    if (tik) out.titleId = tik.toUpperCase()
  }
  const nacp = await xml('.nacp.xml')
  if (nacp) {
    out.name = nacpName(nacp)
    const display = tag(nacp, 'DisplayVersion')
    if (display && /^[\w.\- ]{1,20}$/.test(display)) out.version = display
  }
  return out
}

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => XML_ENTITIES[e])

function tag(xml: string, name: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}>([^<]{0,512})</${name}>`))
  return m ? unescapeXml(m[1]).trim() : undefined
}

/** Nom du jeu dans le nacp.xml : en français de préférence, sinon en anglais, sinon le premier. */
function nacpName(xml: string): string | undefined {
  const titles = [...xml.matchAll(/<Title>\s*<Language>(\w+)<\/Language>\s*<Name>([^<]{1,256})<\/Name>/g)].map((m) => ({ lang: m[1], name: unescapeXml(m[2]).trim() }))
  for (const lang of ['French', 'CanadianFrench', 'AmericanEnglish', 'BritishEnglish']) {
    const t = titles.find((x) => x.lang === lang && x.name)
    if (t) return t.name
  }
  return titles.find((x) => x.name)?.name
}

/**
 * Indices tirés du nom de fichier : identifiant de titre et version entre crochets, nom nettoyé des étiquettes
 * de site ou de groupe. Ex. « Super Mario Odyssey[0100000000010000][V0][Switch-xci.xyz].nsp ».
 */
export function parseFileName(path: string): { name: string; titleId?: string; version?: string; content: RomContent } {
  const raw = basename(path).replace(/\.(nsp|xci)$/i, '')
  const id = raw.match(/[[(](01[0-9a-f]{14})[\])]/i)?.[1]?.toUpperCase()
  const v = raw.match(/[[(\s]v(\d{1,9})[\])\s]/i)?.[1] ?? raw.match(/\bv(\d{1,9})\b/i)?.[1]
  const hint: RomContent = /\b(update|upd|patch)\b/i.test(raw) ? 'update' : /\bdlc\b/i.test(raw) ? 'dlc' : 'unknown'
  const name =
    raw
      .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
      // Étiquettes de site collées au nom (« Switch-xci.com ») et version seule (« V0 »).
      .replace(/\b[\w-]+\.(com|net|org|xyz|io|info|to|cc)\b/gi, ' ')
      .replace(/\bv\d+(\.\d+)*\b/gi, ' ')
      .replace(/\b(switch|nsw|nsp|xci)\b/gi, ' ')
      .replace(/[_]+/g, ' ')
      .replace(/\s+-\s*$/g, '')
      .replace(/\s+/g, ' ')
      .trim() || raw
  return { name, titleId: id, version: v && v !== '0' ? `v${v}` : undefined, content: id ? contentOfTitleId(id) : hint }
}
