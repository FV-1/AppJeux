// Détection des jeux installés par les Plateformes (Steam, Epic, GOG, Ubisoft Connect, EA app, Battle.net,
// Riot Games, Xbox).
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { basename, isAbsolute, join, relative } from 'node:path'
import type { Platform } from '@shared/types'

export interface ImportedGame {
  platform: Platform
  platformId: string
  name: string
  folder: string
  /** Lien qui demande à la Plateforme de lancer le jeu (Steam, Epic, Ubisoft). */
  launchUri?: string
  /** Exécutable relatif au dossier (ou absolu : Riot Client), quand le jeu se lance directement. */
  exe?: string
  /** Arguments de lancement (Riot Client : produit à démarrer). */
  args?: string
  sizeBytes?: number
  steamAppId?: number
}

/** Valeurs d'une clé du Registre et de ses sous-clés : { "HKLM\\...\\1207": { path: "…" } }. */
export function regQuery(key: string): Promise<Record<string, Record<string, string>>> {
  return new Promise((resolve) => {
    // reg.exe écrit dans la page de code de la console : passée en UTF-8, sinon les accents arrivent cassés
    // (noms affichés avec « � », dossiers « Jeux vidéo » introuvables).
    execFile('cmd.exe', ['/d', '/c', `chcp 65001>nul & reg query "${key}" /s`], { windowsHide: true, windowsVerbatimArguments: true, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve({})
      const result: Record<string, Record<string, string>> = {}
      let current = ''
      for (const line of out.split(/\r?\n/)) {
        if (/^HKEY_/.test(line)) result[(current = line.trim())] = {}
        else {
          const m = line.match(/^\s{4}(.+?)\s{4}REG_\w+\s{4}(.*)$/)
          if (m && current) result[current][m[1].toLowerCase()] = m[2].trim()
        }
      }
      resolve(result)
    })
  })
}

/* ---------------- Steam ---------------- */

/** Logiciels installés par Steam qui ne sont pas des jeux. */
const STEAM_TOOLS =
  /redistributable|steamworks|proton|steam linux runtime|soundtrack|dedicated server|sdk\b|spacewar|steamvr|3dmark|benchmark|wallpaper engine|bigscreen|soundpad|lossless scaling|blender|obs studio|rpg maker|vr home|virtual desktop/i

function vdfValues(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of text.matchAll(/^\s*"(\w+)"\s+"([^"]*)"/gm)) if (!(m[1] in out)) out[m[1]] = m[2]
  return out
}

/** Dossier d'installation de Steam, d'après le Registre. */
export async function steamInstallPath(): Promise<string | undefined> {
  const reg = await regQuery('HKCU\\Software\\Valve\\Steam')
  return Object.values(reg)[0]?.['steampath']?.replace(/\//g, '\\')
}

async function detectSteam(): Promise<ImportedGame[]> {
  const steamPath = await steamInstallPath()
  if (!steamPath) return []
  const vdf = await readFile(join(steamPath, 'steamapps', 'libraryfolders.vdf'), 'utf8').catch(() => '')
  const libs = new Set([steamPath, ...[...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map((m) => m[1].replace(/\\\\/g, '\\'))])
  const games: ImportedGame[] = []
  for (const lib of libs) {
    const apps = join(lib, 'steamapps')
    const files = (await readdir(apps).catch(() => [] as string[])).filter((f) => /^appmanifest_\d+\.acf$/.test(f))
    for (const f of files) {
      const v = vdfValues(await readFile(join(apps, f), 'utf8').catch(() => ''))
      const appId = Number(v['appid'])
      if (!appId || !v['name'] || !v['installdir'] || STEAM_TOOLS.test(v['name'])) continue
      const folder = join(apps, 'common', v['installdir'])
      if (!existsSync(folder)) continue
      games.push({
        platform: 'steam',
        platformId: String(appId),
        name: v['name'],
        folder,
        launchUri: `steam://rungameid/${appId}`,
        sizeBytes: Number(v['SizeOnDisk']) || undefined,
        steamAppId: appId
      })
    }
  }
  return games
}

/* ---------------- Epic Games ---------------- */

async function detectEpic(): Promise<ImportedGame[]> {
  const dir = join(process.env['ProgramData'] ?? 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.item'))
  const games: ImportedGame[] = []
  for (const f of files) {
    try {
      const j = JSON.parse(await readFile(join(dir, f), 'utf8')) as {
        DisplayName: string
        InstallLocation: string
        LaunchExecutable?: string
        AppName: string
        CatalogNamespace: string
        CatalogItemId: string
        InstallSize?: number
        AppCategories?: string[]
      }
      // Les manifestes Epic listent aussi Unreal Engine et ses extensions : on ne garde que les jeux.
      if (!j.AppCategories?.includes('games') || !existsSync(j.InstallLocation)) continue
      const folder = j.InstallLocation.replace(/\//g, '\\')
      games.push({
        platform: 'epic',
        platformId: j.AppName,
        name: j.DisplayName,
        folder,
        exe: j.LaunchExecutable || undefined,
        launchUri: `com.epicgames.launcher://apps/${j.CatalogNamespace}%3A${j.CatalogItemId}%3A${j.AppName}?action=launch&silent=true`,
        sizeBytes: j.InstallSize
      })
    } catch {
      // manifeste illisible : ignoré
    }
  }
  return games
}

/* ---------------- GOG ---------------- */

async function detectGog(): Promise<ImportedGame[]> {
  const reg = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games')
  const games: ImportedGame[] = []
  for (const v of Object.values(reg)) {
    const folder = v['path']
    if (!v['gamename'] || !folder || !existsSync(folder)) continue
    games.push({
      platform: 'gog',
      platformId: v['gameid'] ?? basename(folder),
      name: v['gamename'],
      folder,
      // Les jeux GOG sont sans DRM : ils se lancent directement.
      exe: v['exe'] ? relative(folder, v['exe']) : undefined
    })
  }
  return games
}

/* ---------------- Ubisoft Connect ---------------- */

async function detectUbisoft(): Promise<ImportedGame[]> {
  const reg = await regQuery('HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs')
  const games: ImportedGame[] = []
  for (const [key, v] of Object.entries(reg)) {
    const id = key.split('\\').pop()
    const folder = v['installdir']?.replace(/\//g, '\\').replace(/\\$/, '')
    if (!id || !/^\d+$/.test(id) || !folder || !existsSync(folder)) continue
    games.push({ platform: 'ubisoft', platformId: id, name: basename(folder), folder, launchUri: `uplay://launch/${id}/0` })
  }
  return games
}

/* ---------------- EA app et Battle.net ---------------- */

const UNINSTALL_KEYS = [
  'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
]

/** Exécutable désigné par l'icône de désinstallation (« "D:\Jeu\jeu.exe",0 »), relatif au dossier du jeu. */
export function exeFromIcon(icon: string | undefined, folder: string): string | undefined {
  const path = icon?.replace(/,\s*-?\d+$/, '').replace(/^"|"$/g, '').trim()
  if (!path || !/\.exe$/i.test(path)) return undefined
  const rel = relative(folder, path)
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : undefined
}

/**
 * Jeux déclarés dans les programmes installés de Windows par un éditeur (EA app, Battle.net). Les copies
 * Steam ou Epic d'un jeu de l'éditeur sont laissées à leur Plateforme, et le lanceur lui-même est écarté.
 */
export async function detectByPublisher(platform: Platform, publisher: RegExp, launcher: RegExp, query = regQuery): Promise<ImportedGame[]> {
  const games: ImportedGame[] = []
  for (const root of UNINSTALL_KEYS) {
    for (const [key, v] of Object.entries(await query(root))) {
      const folder = v['installlocation']?.replace(/\//g, '\\').replace(/\\+$/, '')
      const name = v['displayname']
      if (!folder || !name || !publisher.test(v['publisher'] ?? '') || launcher.test(name)) continue
      if (/\\steamapps\\|\\epic games\\|\\epic-games\\/i.test(folder + '\\') || !existsSync(folder)) continue
      if (games.some((g) => g.folder.toLowerCase() === folder.toLowerCase())) continue
      games.push({ platform, platformId: key.split('\\').pop()!, name, folder, exe: exeFromIcon(v['displayicon'], folder) })
    }
  }
  return games
}

const detectEa = () => detectByPublisher('ea', /^electronic arts/i, /^ea app$|^origin$/i)
const detectBattlenet = () => detectByPublisher('battlenet', /^blizzard/i, /^battle\.net$/i)

/* ---------------- Riot Games ---------------- */

/** Produits installés par le Riot Client : il les lance lui-même (connexion, mises à jour, anti-triche). */
async function detectRiot(): Promise<ImportedGame[]> {
  const data = join(process.env['ProgramData'] ?? 'C:\\ProgramData', 'Riot Games')
  const installs = JSON.parse(await readFile(join(data, 'RiotClientInstalls.json'), 'utf8').catch(() => '{}')) as { rc_default?: string; rc_live?: string }
  const client = (installs.rc_live || installs.rc_default)?.replace(/\//g, '\\')
  if (!client || !existsSync(client)) return []
  const games: ImportedGame[] = []
  for (const dir of await readdir(join(data, 'Metadata')).catch(() => [] as string[])) {
    const m = dir.match(/^([a-z0-9_]+)\.(live|pbe)$/i)
    if (!m) continue
    const settings = await readFile(join(data, 'Metadata', dir, `${dir}.product_settings.yaml`), 'utf8').catch(() => '')
    const folder = settings.match(/^product_install_full_path:\s*"?([^"\r\n]+)"?/m)?.[1]?.replace(/\//g, '\\').replace(/\\+$/, '')
    if (!folder || !existsSync(folder)) continue
    games.push({
      platform: 'riot',
      platformId: dir,
      name: RIOT_NAMES[m[1].toLowerCase()] ?? m[1],
      folder,
      exe: client,
      args: `--launch-product=${m[1]} --launch-patchline=${m[2]}`
    })
  }
  return games
}

const RIOT_NAMES: Record<string, string> = {
  valorant: 'VALORANT',
  league_of_legends: 'League of Legends',
  teamfighttactics: 'Teamfight Tactics',
  lion: '2XKO'
}

/* ---------------- Xbox (PC Game Pass, Microsoft Store) ---------------- */

/** Jeux installés dans les dossiers XboxGames de chaque disque, décrits par leur MicrosoftGame.config. */
async function detectXbox(): Promise<ImportedGame[]> {
  const games: ImportedGame[] = []
  for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\XboxGames`
    if (!existsSync(root)) continue
    for (const dir of await readdir(root).catch(() => [] as string[])) {
      const folder = join(root, dir, 'Content')
      const config = await readFile(join(folder, 'MicrosoftGame.config'), 'utf8').catch(() => '')
      const game = parseXboxConfig(config)
      if (!game || !existsSync(join(folder, game.exe))) continue
      games.push({ platform: 'xbox', platformId: game.id, name: game.name || dir, folder, exe: game.exe })
    }
  }
  return games
}

export function parseXboxConfig(xml: string): { id: string; name?: string; exe: string } | null {
  const text = xml.replace(/<!--[\s\S]*?-->/g, '')
  const id = text.match(/<Identity\b[^>]*\bName="([^"]+)"/)?.[1]
  const exes = [...text.matchAll(/<Executable\b([^>]*)>/g)].map((m) => m[1])
  const pc = exes.find((a) => /TargetDeviceFamily="PC"/i.test(a)) ?? exes[0]
  const exe = pc?.match(/\bName="([^"]+)"/)?.[1]
  if (!id || !exe) return null
  return { id, name: text.match(/<ShellVisuals\b[^>]*\bDefaultDisplayName="([^"]+)"/)?.[1], exe }
}

const DETECTORS: Record<Platform, () => Promise<ImportedGame[]>> = {
  steam: detectSteam,
  epic: detectEpic,
  gog: detectGog,
  ubisoft: detectUbisoft,
  ea: detectEa,
  battlenet: detectBattlenet,
  riot: detectRiot,
  xbox: detectXbox
}

export async function detectPlatforms(enabled: Record<Platform, boolean>): Promise<ImportedGame[]> {
  const lists = await Promise.all(
    (Object.keys(DETECTORS) as Platform[]).filter((p) => enabled[p]).map((p) => DETECTORS[p]().catch(() => []))
  )
  return lists.flat()
}
