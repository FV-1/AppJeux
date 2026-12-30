// Succès d'un jeu. La liste vient de Steam Community, publique pour n'importe quel jeu. Les débloqués se lisent sur
// le profil Steam pour un jeu Steam, ou dans la sauvegarde locale d'un émulateur Steam (Goldberg, GSE) pour un jeu
// installé hors Steam.
import { app } from 'electron'
import { existsSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { achievementsOn, type Achievement, type AchievementsResult, type AchievementSource, type Game, type GameAchievements, type Settings } from '@shared/types'
import { debugFetch } from './debugLog'
import { steamInstallPath } from './platforms'
import { parseLoginUsers } from './steamLibrary'

/** Débloqués relus au plus toutes les 5 min ; la liste d'un jeu (sans débloqués) se garde un jour. */
const UNLOCKS_TTL = 5 * 60 * 1000
const LIST_TTL = 24 * 3600 * 1000
/** Dossiers de sauvegarde des émulateurs Steam, dans %APPDATA%. */
const EMU_SAVES = ['Goldberg SteamEmu Saves', 'GSE Saves']

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${name}>`))
  return (m?.[1] ?? m?.[2] ?? '').trim()
}

/** Succès de la page XML d'un profil Steam Community (`closed="1"` : débloqué). */
export function parseSteamXml(xml: string): Achievement[] {
  const list: Achievement[] = []
  for (const m of xml.matchAll(/<achievement closed="(\d)">([\s\S]*?)<\/achievement>/g)) {
    const b = m[2]
    const unlocked = m[1] === '1'
    const at = Number(tag(b, 'unlockTimestamp'))
    const name = tag(b, 'name')
    list.push({
      id: tag(b, 'apiname') || name,
      name,
      ...(tag(b, 'description') ? { description: tag(b, 'description') } : {}),
      ...(tag(b, 'iconClosed') ? { icon: tag(b, 'iconClosed') } : {}),
      ...(tag(b, 'iconOpen') ? { iconLocked: tag(b, 'iconOpen') } : {}),
      unlocked,
      ...(unlocked && at > 0 ? { unlockedAt: at * 1000 } : {})
    })
  }
  if (!list.length) {
    const error = tag(xml, 'error')
    if (/private/i.test(error) || /<privacyState>private/i.test(xml)) throw new Error('Profil Steam privé : rends publics les détails de tes jeux pour suivre les succès')
    if (error) throw new Error('Steam ne donne pas les succès de ce jeu')
  }
  return list
}

/** Débloqués d'une sauvegarde Goldberg / GSE (`{ nom: { earned, earned_time } }`) : nom interne → date. */
export function parseEmulatorSave(json: unknown): Map<string, number | undefined> {
  const out = new Map<string, number | undefined>()
  if (!json || typeof json !== 'object') return out
  for (const [id, v] of Object.entries(json as Record<string, { earned?: boolean; earned_time?: number }>)) {
    if (v?.earned) out.set(id, v.earned_time ? v.earned_time * 1000 : undefined)
  }
  return out
}

/** « kill_100_enemies » → « Kill 100 enemies », pour un succès absent de la liste Steam. */
const readable = (id: string) => {
  const s = id.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Liste du jeu, débloqués de l'émulateur cochés ; ceux que la liste ignore sont ajoutés à la fin. */
export function mergeUnlocks(list: Achievement[], unlocks: Map<string, number | undefined>): Achievement[] {
  const seen = new Set<string>()
  const merged = list.map((a) => {
    seen.add(a.id)
    const at = unlocks.get(a.id)
    return unlocks.has(a.id) ? { ...a, unlocked: true, ...(at ? { unlockedAt: at } : {}) } : { ...a, unlocked: false, unlockedAt: undefined }
  })
  for (const [id, at] of unlocks) if (!seen.has(id)) merged.push({ id, name: readable(id), unlocked: true, ...(at ? { unlockedAt: at } : {}) })
  return merged
}

export const summarize = (list: Achievement[], at: number): GameAchievements => ({ list, total: list.length, unlocked: list.filter((a) => a.unlocked).length, at })

/** Numéro Steam d'un jeu : celui de Steam pour un jeu Steam, sinon celui de sa Fiche. */
const appIdOf = (g: Game): number | undefined => (g.platform === 'steam' && /^\d+$/.test(g.platformId ?? '') ? Number(g.platformId) : g.fiche?.steamAppId)

/** Dossier `steam_settings` (émulateur Goldberg / GSE) dans le dossier du jeu, jusqu'à 3 niveaux. */
async function hasSteamSettings(folder: string, depth = 3): Promise<boolean> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])
  const dirs = entries.filter((e) => e.isDirectory())
  if (dirs.some((d) => d.name.toLowerCase() === 'steam_settings')) return true
  if (depth <= 1) return false
  for (const d of dirs.slice(0, 40)) if (await hasSteamSettings(join(folder, d.name), depth - 1)) return true
  return false
}

const emuSaveFiles = (appId: number) => EMU_SAVES.map((d) => join(app.getPath('appData'), d, String(appId), 'achievements.json'))

const sourceCache = new Map<string, AchievementSource | null>()
const listCache = new Map<number, { list: Achievement[]; at: number }>()
const steamCache = new Map<string, GameAchievements>()

// Dernières lectures Steam gardées sur le disque : si Steam refuse (trop de requêtes), la liste reste affichée.
const cacheFile = () => join(app.getPath('userData'), 'succes.json')
let loaded: Promise<void> | null = null
const loadCache = () =>
  (loaded ??= readFile(cacheFile(), 'utf8').then(
    (t) => {
      for (const [id, d] of Object.entries(JSON.parse(t) as Record<string, GameAchievements>)) if (!steamCache.has(id)) steamCache.set(id, d)
    },
    () => undefined
  ))
const saveCache = () => writeFile(cacheFile(), JSON.stringify(Object.fromEntries(steamCache)), 'utf8').catch(() => undefined)

/** D'où viendraient les succès du jeu ; null : aucune source (jeu d'une autre boutique, émulé, sans numéro Steam). */
async function sourceOf(g: Game): Promise<AchievementSource | null> {
  const appId = appIdOf(g)
  if (!appId || g.emulation) return null
  if (g.platform === 'steam') return 'steam'
  if (g.platform) return null
  if (sourceCache.has(g.id)) return sourceCache.get(g.id)!
  const found = emuSaveFiles(appId).some((f) => existsSync(f)) || (await hasSteamSettings(g.folder)) ? 'emulator' : null
  sourceCache.set(g.id, found)
  return found
}

async function steamId(s: Settings): Promise<string> {
  const own = s.steamId.trim()
  if (own) return own
  const path = await steamInstallPath()
  const id = path ? parseLoginUsers(await readFile(join(path, 'config', 'loginusers.vdf'), 'utf8').catch(() => '')) : null
  if (!id) throw new Error('Compte Steam introuvable sur ce PC : indique ton SteamID64 dans Paramètres › Clés API')
  return id
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Steam Community limite les requêtes trop rapprochées (429) : un second essai après une courte pause. */
async function steamXml(id: string, appId: number): Promise<Achievement[]> {
  const url = `https://steamcommunity.com/profiles/${id}/stats/${appId}/achievements/?xml=1&l=french`
  let res = await debugFetch(url, { signal: AbortSignal.timeout(15_000) }, 'Steam (succès)')
  if (res.status === 429) {
    await wait(3000)
    res = await debugFetch(url, { signal: AbortSignal.timeout(15_000) }, 'Steam (succès)')
  }
  if (res.status === 429) throw new Error('Steam limite les requêtes pour le moment : réessaie dans quelques minutes')
  if (!res.ok) throw new Error(`Steam ne répond pas (${res.status})`)
  return parseSteamXml(await res.text())
}

async function readUnlocks(appId: number): Promise<Map<string, number | undefined>> {
  const all = new Map<string, number | undefined>()
  for (const f of emuSaveFiles(appId)) {
    const json = await readFile(f, 'utf8').then(JSON.parse, () => null)
    for (const [k, v] of parseEmulatorSave(json)) if (!all.has(k) || (v && !all.get(k))) all.set(k, v)
  }
  return all
}

/** Succès d'un jeu ; sans suivi activé, seulement la source possible. Une erreur garde la dernière lecture. */
export async function gameAchievements(g: Game, settings: Settings, force = false): Promise<AchievementsResult> {
  const source = await sourceOf(g)
  if (!source) return { source: null }
  if (!achievementsOn(g, source)) return { source }
  const appId = appIdOf(g)!
  const id = await steamId(settings).catch((e: Error) => e)
  if (id instanceof Error) return { source, error: id.message }
  const now = Date.now()
  try {
    if (source === 'steam') {
      await loadCache()
      const hit = steamCache.get(g.id)
      if (hit && !force && now - hit.at < UNLOCKS_TTL) return { source, data: hit }
      const data = summarize(await steamXml(id, appId), now)
      steamCache.set(g.id, data)
      void saveCache()
      return { source, data }
    }
    const unlocks = await readUnlocks(appId)
    let list = listCache.get(appId)
    if (!list || force || now - list.at > LIST_TTL) {
      try {
        list = { list: await steamXml(id, appId), at: now }
        listCache.set(appId, list)
      } catch (e) {
        // Liste injoignable : les débloqués seuls, sans total.
        if (!list) return { source, data: { ...summarize(mergeUnlocks([], unlocks), now), total: 0 }, error: e instanceof Error ? e.message : String(e) }
      }
    }
    return { source, data: summarize(mergeUnlocks(list.list, unlocks), now) }
  } catch (e) {
    const last = source === 'steam' ? steamCache.get(g.id) : undefined
    return { source, ...(last ? { data: last } : {}), error: e instanceof Error ? e.message : String(e) }
  }
}
