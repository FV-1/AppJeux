import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import type { DownloadTask } from '@shared/types'
import { extractDownloadedArchives, importCompletedDownload, safeDownloadName, validateArchiveListing, validateRarDetails } from './downloadImport'

let root: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'appjeux-import-test-')) })
afterEach(() => { if (root.startsWith(join(tmpdir(), 'appjeux-import-test-'))) rmSync(root, { recursive: true, force: true }) })
function makeZip() {
  mkdirSync(join(root, 'payload', 'Demo Game', 'bin'), { recursive: true })
  writeFileSync(join(root, 'payload', 'Demo Game', 'bin', 'Demo.exe'), 'fake playable file, never executed')
  const archive = join(root, 'game.zip')
  // Même tar que l'appli : sous Git Bash, « tar » désigne GNU tar, qui ne sait pas créer de ZIP.
  const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
  execFileSync(tar, ['-a', '-cf', archive, '-C', join(root, 'payload'), 'Demo Game'], { windowsHide: true })
  return archive
}
function task(path: string, id = 'one'): DownloadTask { return { id, sourceId: id, title: 'Demo Game', name: 'game.zip', path, received: 50, total: 50, speed: 0, status: 'completed' } }

describe('Extraction et Scan après téléchargement', () => {
  const unrar = process.platform === 'win32' && [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].some(p => p && existsSync(join(p, 'WinRAR', 'UnRAR.exe')))
  it.skipIf(!unrar)('extrait un vrai RAR à dictionnaire 512 Mio non pris en charge par tar Windows', async () => {
    const archive = fileURLToPath(new URL('./__fixtures__/dictionary-512m.rar', import.meta.url))
    const destination = await extractDownloadedArchives([archive], root)
    expect(destination).toBe(root)
    expect(readFileSync(join(destination, 'bin', 'Démo.exe'), 'utf8')).toContain('never executed')
    expect(existsSync(archive)).toBe(true)
    expect(await extractDownloadedArchives([archive], root)).toBe(destination)
  })
  it.skipIf(!unrar)('refuse un RAR dont le contrôle CRC échoue et nettoie le contenu partiel', async () => {
    const bytes = readFileSync(fileURLToPath(new URL('./__fixtures__/dictionary-512m.rar', import.meta.url)))
    // Le petit fichier synthétique est stocké sans compression dans cette archive RAR5.
    const payload = bytes.indexOf('fake playable file')
    expect(payload).toBeGreaterThan(0)
    bytes[payload] ^= 1
    const archive = join(root, 'broken.rar'); writeFileSync(archive, bytes)
    await expect(extractDownloadedArchives([archive], root)).rejects.toThrow('Extraction impossible')
    expect(readdirSync(root)).toEqual(['broken.rar'])
  })
  it('accepte les types UnRAR français et anglais, refuse liens et sortie inconnue', () => {
    expect(() => validateRarDetails(' Type: Fichier\r\n Type: Dossier\r\n Type: File\r\n Type: Directory\r\n', 4)).not.toThrow()
    expect(() => validateRarDetails(' Type: Unix symbolic link\n', 1)).toThrow('liens')
    expect(() => validateRarDetails(' Type: NTFS hard link\n', 1)).toThrow('liens')
    expect(() => validateRarDetails(' Type: Fichier\n', 2)).toThrow()
    expect(() => validateRarDetails(' Unknown: File\n', 1)).toThrow()
  })
  it('extrait réellement un ZIP et conserve le fichier téléchargé', async () => {
    const archive = makeZip()
    const destination = await extractDownloadedArchives([archive], root)
    expect(destination).toBe(root)
    expect(readFileSync(join(destination, 'bin', 'Demo.exe'), 'utf8')).toContain('never executed')
    expect(existsSync(join(root, 'contenu'))).toBe(false)
    expect(existsSync(join(root, 'Demo Game'))).toBe(false)
    expect(existsSync(archive)).toBe(true)
    expect(await extractDownloadedArchives([archive], root)).toBe(destination)
  })
  it('refuse une collision sans remplacer les fichiers existants ni supprimer l’archive', async () => {
    const archive = makeZip()
    mkdirSync(join(root, 'bin')); writeFileSync(join(root, 'bin', 'Demo.exe'), 'existing game')
    const a = task(archive), library = { importDownloaded: vi.fn() }
    await expect(importCompletedDownload(a, [a], [{ id: 'one', title: a.title }], library)).rejects.toThrow('contient déjà')
    expect(readFileSync(join(root, 'bin', 'Demo.exe'), 'utf8')).toBe('existing game')
    expect(existsSync(archive)).toBe(true); expect(library.importDownloaded).not.toHaveBeenCalled()
  })
  it('retire les anciennes enveloppes contenu et nom du jeu puis supprime l’archive', async () => {
    const archive = makeZip(), a = task(archive)
    mkdirSync(join(root, 'contenu', 'Demo Game', 'bin'), { recursive: true })
    writeFileSync(join(root, 'contenu', 'Demo Game', 'bin', 'Demo.exe'), 'previous extraction')
    const info = (await import('node:fs')).statSync(archive)
    writeFileSync(join(root, '.appjeux-contenu.json'), JSON.stringify({ fingerprint: JSON.stringify([[archive, info.size, info.mtimeMs]]), folder: 'contenu' }))
    const library = { importDownloaded: vi.fn(async () => ({ gameId: 'existing-id', message: 'Ajouté' })), relocateDownloaded: vi.fn(async () => {}) }
    await importCompletedDownload(a, [a], [{ id: 'one', title: a.title }], library)
    expect(readFileSync(join(root, 'bin', 'Demo.exe'), 'utf8')).toBe('previous extraction')
    expect(existsSync(join(root, 'contenu'))).toBe(false)
    expect(existsSync(archive)).toBe(false); expect(a.archiveDeleted).toBe(true)
    expect(library.relocateDownloaded).toHaveBeenCalledWith(root, join(root, 'contenu', 'Demo Game'))
  })
  it('attend tous les fichiers avant de scanner et marque leur ajout ensemble', async () => {
    const archive = join(root, 'Demo.part1.rar'); renameSync(makeZip(), archive)
    const a = task(archive), b = task(join(root, 'Demo.part2.rar'), 'two')
    a.name = 'Demo.part1.rar'; b.name = 'Demo.part2.rar'; writeFileSync(b.path, 'second part fixture')
    b.status = 'downloading'
    const library = { importDownloaded: vi.fn(async () => ({ gameId: 'game-id', message: 'Jeu ajouté' })) }
    const sources = [{ id: 'one', title: a.title, name: a.name }, { id: 'two', title: a.title, name: b.name }]
    await importCompletedDownload(a, [b, a], sources, library)
    expect(a.importStatus).toBe('waiting'); expect(library.importDownloaded).not.toHaveBeenCalled()
    b.status = 'completed'
    await importCompletedDownload(b, [b, a], sources, library)
    expect(library.importDownloaded).toHaveBeenCalledTimes(1)
    expect(a.gameId).toBe('game-id'); expect(b.gameId).toBe('game-id'); expect(a.importStatus).toBe('added')
    expect(existsSync(a.path)).toBe(false); expect(existsSync(b.path)).toBe(false)
    expect(a.archiveDeleted).toBe(true); expect(b.archiveDeleted).toBe(true)
    const verify = vi.fn(async () => false)
    await importCompletedDownload(a, [b, a], sources, library, { verify })
    expect(verify).not.toHaveBeenCalled(); expect(a.gameId).toBe('game-id')
  })
  it('n’attend pas une autre variante ou un DLC proposé dans le même dossier', async () => {
    const archive = makeZip(), a = task(archive)
    const library = { importDownloaded: vi.fn(async () => ({ gameId: 'game-id', message: 'Jeu ajouté' })) }
    await importCompletedDownload(a, [a], [{ id: 'one', title: a.title, name: 'game.zip' }, { id: 'dlc', title: a.title, name: 'All DLC.rar' }], library)
    expect(a.importStatus).toBe('added'); expect(library.importDownloaded).toHaveBeenCalledTimes(1)
  })
  it.each(['flagged', 'unknown', 'error', 'pending'] as const)('suspend l’extraction quand VirusTotal renvoie %s', async status => {
    const archive = makeZip(), a = task(archive)
    const library = { importDownloaded: vi.fn() }
    const verify = vi.fn(async (file: DownloadTask) => { file.virusTotal = { status, message: 'Verdict non validé' }; return false })
    await importCompletedDownload(a, [a], [{ id: 'one', title: a.title }], library, { verify })
    expect(a.importStatus).toBe('blocked'); expect(a.archiveIntegrity).toBeUndefined()
    expect(existsSync(join(root, 'contenu'))).toBe(false)
    expect(library.importDownloaded).not.toHaveBeenCalled()
  })
  it('contrôle toutes les parties avant extraction et permet uniquement un contournement explicite', async () => {
    const archive = join(root, 'Demo.part1.rar'); renameSync(makeZip(), archive)
    const a = task(archive), b = task(join(root, 'Demo.part2.rar'), 'two')
    a.name = 'Demo.part1.rar'; b.name = 'Demo.part2.rar'; writeFileSync(b.path, 'second part fixture')
    const sources = [{ id: 'one', title: a.title, name: a.name }, { id: 'two', title: a.title, name: b.name }]
    const library = { importDownloaded: vi.fn(async () => ({ gameId: 'game-id', message: 'Ajouté' })) }
    const verify = vi.fn(async (file: DownloadTask) => file.id === a.id)
    await importCompletedDownload(b, [a, b], sources, library, { verify })
    expect(verify).toHaveBeenCalledTimes(2); expect(a.importStatus).toBe('blocked'); expect(b.importStatus).toBe('blocked')
    await importCompletedDownload(b, [a, b], sources, library, { verify, allowUnverified: true })
    expect(verify).toHaveBeenCalledTimes(2); expect(b.importStatus).toBe('added'); expect(a.archiveIntegrity).toBe('passed')
  })
  it('continue extraction et ajout après une vérification acceptée', async () => {
    const a = task(makeZip())
    const library = { importDownloaded: vi.fn(async () => ({ gameId: 'game-id', message: 'Ajouté' })) }
    await importCompletedDownload(a, [a], [{ id: 'one', title: a.title }], library, { verify: async file => { file.virusTotal = { status: 'no-detections', message: 'Aucune détection' }; return true } })
    expect(a.importStatus).toBe('added'); expect(a.archiveIntegrity).toBe('passed')
    expect(library.importDownloaded).toHaveBeenCalledOnce()
    expect(a.archiveDeleted).toBe(true); expect(existsSync(a.path)).toBe(false)
    expect(a.gameFolder).toBe(root)
  })
  it('conserve l’archive si le Scan du contenu extrait échoue, puis permet de réessayer', async () => {
    const a = task(makeZip()), sources = [{ id: 'one', title: a.title }]
    await expect(importCompletedDownload(a, [a], sources, { importDownloaded: vi.fn(async () => { throw new Error('scan failed') }) })).rejects.toThrow('scan failed')
    expect(existsSync(a.path)).toBe(true); expect(existsSync(join(root, 'bin', 'Demo.exe'))).toBe(true)
    await importCompletedDownload(a, [a], sources, { importDownloaded: vi.fn(async () => ({ message: 'Installateur à installer' })) })
    expect(a.archiveDeleted).toBe(true); expect(a.importStatus).toBe('manual')
    expect(existsSync(a.path)).toBe(false)
  })
  it('scanne en excluant l’installateur téléchargé de l’ajout automatique', async () => {
    const exe = task(join(root, 'setup.exe'))
    exe.gameFolder = root
    const library = { importDownloaded: vi.fn(async () => ({ gameId: undefined, message: 'Pas de jeu' })) }
    await importCompletedDownload(exe, [exe], [{ id: 'one', title: exe.title }], library)
    expect(exe.importStatus).toBe('manual')
    expect(library.importDownloaded).toHaveBeenCalledWith(root, 'Demo Game', [exe.path], undefined)
  })
  it('ne marque pas un téléchargement ajouté si l’archive est invalide', async () => {
    const path = join(root, 'broken.zip'); writeFileSync(path, 'not an archive')
    const download = task(path), library = { importDownloaded: vi.fn() }
    await expect(importCompletedDownload(download, [download], [{ id: 'one', title: download.title }], library)).rejects.toThrow('Extraction impossible')
    expect(library.importDownloaded).not.toHaveBeenCalled(); expect(download.gameId).toBeUndefined()
  })
  it.each(['../../outside.exe', 'demo/../outside.exe', 'C:\\Windows\\bad.exe', '/absolute.exe', '\\\\server\\share', 'demo/file.exe:stream', 'demo/.. /bad.exe', 'NUL/file.exe'])('refuse le chemin dangereux %s', path => {
    expect(() => validateArchiveListing(path)).toThrow()
  })
  it('accepte les chemins relatifs ordinaires', () => { expect(() => validateArchiveListing('./Demo Game/bin/Demo.exe\nDemo Game/readme.txt')).not.toThrow() })
  it('produit des noms Windows valides sans remonter de dossier', () => {
    expect(safeDownloadName('../Game:Test?')).toBe('.._Game_Test_')
    expect(safeDownloadName('CON')).toBe('_CON')
    expect(safeDownloadName('..')).toBe('Jeu')
  })
})


describe('Switch download import routing', () => {
  it('imports a standalone ROM through emulation and preserves the downloaded file', async () => {
    const path = join(root, 'base.nsp')
    writeFileSync(path, 'fixture, never executed')
    const download = task(path, 'nx:demo:0')
    const pcImport = vi.fn()
    const importSwitch = vi.fn().mockResolvedValue({ gameId: 'switch-demo', message: 'Added' })
    await importCompletedDownload(download, [download], [{ id: download.sourceId, title: download.title, name: 'base.nsp' }], { importDownloaded: pcImport }, { importSwitch })
    expect(importSwitch).toHaveBeenCalledWith(root, download)
    expect(pcImport).not.toHaveBeenCalled()
    expect(download.gameId).toBe('switch-demo')
    expect(download.importStatus).toBe('added')
    expect(existsSync(path)).toBe(true)
  })
})
