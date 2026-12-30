import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { CONTROLLER_MODES, STATUS_NAMES, type AppState, type ValorantMatch, type BatchOp, type CollectionRules, type EmulatedGame, type GameStatus, type Candidate, type ControllerSupport, type Game, type GamePatch, type MatchResult, type Session, type Settings, type SgdbImage, type TimeToBeat, type VisualKind } from '@shared/types'
import { dirSize, findExes, listSubfolders } from './files'
import { detectPlatforms } from './platforms'
import { colorScore, hexToOklab } from '@shared/color'
import { fetchBuffer, forgetAnalysis, loadAnalysis, samplesOf, saveAnalysis } from './coverTheme'
import { isWideImage } from './imageSize'
import { cacheFicheImages, localPathOf, pruneGameImages, removeGameImages, savePoster, setLocalImage, setRemoteImage, shrinkCached } from './images'
import { cleanName, launchTargetIn, rankExes } from './naming'
import { buildFiche, findMatch, IGDB_PLATFORMS, gameCategories, igdbTimeToBeat, sgdbAssets, steamAboutHtml, steamController } from './sources'
import { needsFrench, wikipediaFr, withFrench } from './frenchText'
import { API_KEY_FIELDS, maskSecrets, unmaskPatch } from '@shared/secrets'
import { fromRaw, loadData, saveData, saveNow, serialize, type PersistedData } from './store'
import type { CardsData } from '@shared/cards'
import { cardsSummary, newCardsData, pauseCards, reconcileCards, resumeCards } from './cards'
import { hasSgdb } from '@shared/relay'

/** Dossiers courants dans une bibliothèque qui ne sont pas des jeux : on ne leur cherche pas de Fiche. */
const NOT_A_GAME = /^(_.*|redist|commonredist|redistributables?|mods?|saves?|sauvegardes?|backups?|tools?|outils|utils?|crack|patch(es)?|updates?|dlcs?)$/i

const samePath =(a: string, b: string) => a.toLowerCase().replace(/[\\/]+$/, '') === b.toLowerCase().replace(/[\\/]+$/, '')

/** Jeu PC : seuls eux ont un Dossier d'installation propre (un jeu émulé partage son dossier avec d'autres fichiers). */
const isPc = (g: Game) => !g.emulation

/** Chemin à ignorer aux imports suivants quand ce jeu est retiré : dossier d'un jeu de Plateforme, Fichier d'un jeu émulé. */
const ignoredPathOf = (g: Game) => (g.emulation ? g.emulation.file : g.platform ? g.folder : null)

/** État de la Bibliothèque et toutes les opérations qui le modifient. */
export class Library {
  private data: PersistedData
  running: AppState['running'] = null
  scanning = false
  themeProgress: AppState['themeProgress'] = null
  /** Numéro de la recherche de teinte en cours : une nouvelle couleur annule la précédente. */
  private themeRun = 0
  private listeners = new Set<() => void>()

  constructor() {
    this.data = loadData()
    this.refreshMissing()
    this.recoverSession()
  }

  get settings(): Settings {
    return this.data.settings
  }

  get games(): Game[] {
    return this.data.games
  }

  game(id: string): Game {
    const g = this.data.games.find((x) => x.id === id)
    if (!g) throw new Error('Jeu inconnu')
    return g
  }

  snapshot(): Omit<AppState, 'update' | 'steam'> {
    return {
      collections: this.data.collections,
      // Sans les descriptions (la moitié du volume) : l'interface les demande à l'ouverture d'une Fiche.
      games: this.data.games.map((g) => {
        if (!g.fiche || (g.fiche.description === undefined && g.fiche.descriptionHtml === undefined)) return g
        const { description: _d, descriptionHtml: _h, ...fiche } = g.fiche
        return { ...g, fiche }
      }),
      candidates: this.data.candidates,
      // Clés API masquées : l'interface sait seulement qu'elles sont enregistrées.
      settings: maskSecrets(this.data.settings),
      running: this.running,
      scanning: this.scanning,
      themeProgress: this.themeProgress,
      cards: this.cardsOn ? cardsSummary(this.cards(), Date.now()) : undefined
    }
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn)
  }

  changed(persist = true): void {
    // Boosters gagnés (heures jouées, jalons) : recalculés à chaque modification enregistrée.
    if (persist && this.cardsOn) reconcileCards(this.cards(), this.data.games, Date.now())
    if (persist) saveData(this.data)
    for (const fn of this.listeners) fn()
  }

  flush(): Promise<void> {
    return saveNow()
  }

  /* ---------- Cartes à collectionner ---------- */

  /** Activées sauf si le réglage les coupe (bibliothèques d'avant les cartes : activées). */
  get cardsOn(): boolean {
    return this.settings.cardsEnabled !== false
  }

  /** Données des cartes, créées à la première activation : seules les parties jouées depuis comptent. */
  cards(): CardsData {
    return (this.data.cards ??= newCardsData(Date.now()))
  }

  /** Repart d'une collection vide (outil de debug). */
  resetCards(): void {
    this.data.cards = newCardsData(Date.now())
    this.changed()
  }

  refreshMissing(): void {
    for (const g of this.data.games) g.missing = !existsSync(g.emulation ? g.emulation.file : g.folder)
  }

  updateSettings(patch: Partial<Settings>): void {
    const cardsWereOn = this.cardsOn
    this.data.settings = { ...this.data.settings, ...unmaskPatch(patch) }
    // Cartes désactivées puis réactivées : le temps joué entre les deux ne rapporte rien.
    if (cardsWereOn !== this.cardsOn) (this.cardsOn ? resumeCards : pauseCards)(this.cards(), Date.now())
    this.changed()
  }

  /* ---------- Dossiers de bibliothèque & Scan ---------- */

  addLibraryFolder(path: string): void {
    if (this.settings.libraryFolders.some((f) => samePath(f.path, path))) return
    this.updateSettings({ libraryFolders: [...this.settings.libraryFolders, { path }] })
  }

  removeLibraryFolder(path: string): void {
    this.data.candidates = this.data.candidates.filter((c) => !samePath(dirname(c.folder), path))
    this.updateSettings({ libraryFolders: this.settings.libraryFolders.filter((f) => !samePath(f.path, path)) })
  }

  async scan(): Promise<void> {
    if (this.scanning) return
    this.scanning = true
    this.refreshMissing()
    this.changed(false)
    try {
      // D'abord les Plateformes : leurs jeux ne doivent pas réapparaître comme Jeux candidats.
      await this.importPlatforms()
      // Les candidats dont le dossier a disparu ne sont plus proposés.
      this.data.candidates = this.data.candidates.filter((c) => existsSync(c.folder))
      const fresh: Candidate[] = []
      for (const lib of this.settings.libraryFolders) {
        for (const folder of await listSubfolders(lib.path)) {
          const known =
            this.data.games.some((g) => isPc(g) && (samePath(g.folder, folder) || g.folder.toLowerCase().startsWith(folder.toLowerCase().replace(/[\\/]+$/, '') + '\\'))) ||
            this.data.candidates.some((c) => samePath(c.folder, folder)) ||
            this.settings.ignored.some((p) => samePath(p, folder))
          if (known) continue
          const folderName = basename(folder)
          const cleanedName = cleanName(folderName)
          const exes = rankExes(await findExes(folder), cleanedName).map((e) => e.rel)
          if (!exes.length) continue
          const c: Candidate = { id: randomUUID(), folder, folderName, cleanedName, exes, alternatives: [], confidence: 0 }
          this.data.candidates.push(c)
          fresh.push(c)
          this.changed()
        }
        lib.lastScanAt = Date.now()
      }
      // Rapprochement et Poids ensuite, candidat par candidat, pour un affichage progressif.
      for (const c of fresh) {
        const lookup = NOT_A_GAME.test(c.folderName)
          ? Promise.resolve({ match: undefined, alternatives: [], confidence: 0 })
          : findMatch(this.settings, c.cleanedName)
        const [m, size] = await Promise.all([lookup, dirSize(c.folder)])
        Object.assign(c, m, { sizeBytes: size })
        this.changed()
      }
    } finally {
      this.scanning = false
      this.changed()
    }
  }

  ignoreCandidate(id: string): void {
    const c = this.data.candidates.find((x) => x.id === id)
    if (!c) return
    this.data.candidates = this.data.candidates.filter((x) => x.id !== id)
    this.updateSettings({ ignored: [...this.settings.ignored, c.folder] })
  }

  unignore(path: string): void {
    this.updateSettings({ ignored: this.settings.ignored.filter((p) => !samePath(p, path)) })
  }

  /* ---------- Jeux ---------- */

  private newGame(folder: string, exe: string, sizeBytes?: number): Game {
    return {
      id: randomUUID(),
      folder,
      exe,
      args: '',
      cwd: '',
      runAsAdmin: false,
      watchProcess: '',
      actions: [],
      favorite: false,
      addedAt: Date.now(),
      playtimeSec: 0,
      sessions: [],
      sizeBytes
    }
  }

  async acceptCandidate(id: string, exe: string, match?: MatchResult): Promise<void> {
    const c = this.data.candidates.find((x) => x.id === id)
    if (!c) return
    const game = this.newGame(c.folder, exe, c.sizeBytes)
    game.customName = match ? undefined : c.cleanedName
    this.data.candidates = this.data.candidates.filter((x) => x.id !== id)
    this.data.games.push(game)
    this.changed()
    if (match) await this.applyMatch(game.id, match)
    if (game.sizeBytes == null) await this.recomputeSize(game.id)
  }

  async addManual(exePath: string): Promise<string> {
    const folder = dirname(exePath)
    const existing = this.data.games.find((g) => isPc(g) && samePath(g.folder, folder))
    if (existing) return existing.id
    const name = cleanName(basename(folder))
    const game = this.newGame(folder, relative(folder, exePath))
    game.customName = name
    this.data.games.push(game)
    this.changed()
    void this.recomputeSize(game.id)
    const m = await findMatch(this.settings, name)
    if (m.match && m.confidence >= 85) {
      game.customName = undefined
      await this.applyMatch(game.id, m.match)
    }
    return game.id
  }

  /** Conserve la fiche, les sessions et les actions lorsqu'une ancienne extraction est remise à plat. */
  async relocateDownloaded(folder: string, previousContent: string): Promise<void> {
    let changed = false
    const prefix = resolve(previousContent).toLowerCase() + sep
    for (const game of this.games.filter(isPc)) {
      const oldFolder = game.folder
      const oldExe = resolve(oldFolder, game.exe)
      if (!oldExe.toLowerCase().startsWith(prefix)) continue
      const remap = (value: string) => {
        const absolute = resolve(oldFolder, value)
        return absolute.toLowerCase().startsWith(prefix) || samePath(absolute, previousContent) ? join(folder, relative(previousContent, absolute)) : absolute
      }
      game.exe = relative(folder, remap(game.exe))
      if (game.cwd) game.cwd = remap(game.cwd)
      game.actions = game.actions.map(action => ({ ...action, exe: remap(action.exe) }))
      game.folder = folder
      if (!existsSync(join(folder, game.exe))) {
        const replacement = rankExes(await findExes(folder, 8), game.customName || game.fiche?.title || basename(folder)).find(candidate => candidate.score >= 0)
        if (replacement) game.exe = replacement.rel
      }
      game.missing = !existsSync(folder)
      changed = true
    }
    if (changed) this.changed()
  }

  /** Scan ciblé après extraction : ajout direct du jeu, puis enrichissement de sa Fiche. */
  async importDownloaded(folder: string, title: string, excludedFiles: string[] = [], launch?: string): Promise<{ gameId?: string; message: string }> {
    const known = this.games.find(g => isPc(g) && samePath(g.folder, folder))
    if (known) return { gameId: known.id, message: 'Ce jeu est déjà dans ta bibliothèque.' }
    const files = (await findExes(folder, 8)).filter(file => !excludedFiles.some(excluded => samePath(excluded, join(folder, file.rel))))
    const exe = launchTargetIn(files, launch) ?? rankExes(files, title).find(candidate => candidate.score >= 0)?.rel
    if (!exe) return { message: files.length ? 'L’archive contient un installateur. Installe le jeu, puis ajoute son dossier d’installation.' : 'Aucun exécutable de jeu trouvé. Vérifie le contenu extrait puis ajoute le dossier d’installation.' }
    // Un autre Scan a pu finir pendant la lecture des fichiers.
    const existing = this.games.find(g => isPc(g) && samePath(g.folder, folder))
    if (existing) return { gameId: existing.id, message: 'Ce jeu est déjà dans ta bibliothèque.' }
    const game = this.newGame(folder, exe)
    game.customName = title
    this.data.games.push(game)
    this.data.candidates = this.data.candidates.filter(c => !samePath(c.folder, folder) && !folder.toLowerCase().startsWith(c.folder.toLowerCase().replace(/[\\/]+$/, '') + '\\'))
    for (const root of this.settings.libraryFolders ?? []) {
      if (folder.toLowerCase().startsWith(root.path.toLowerCase().replace(/[\\/]+$/, '') + '\\')) root.lastScanAt = Date.now()
    }
    this.changed()
    void (async () => {
      await this.recomputeSize(game.id)
      const match = await findMatch(this.settings, title)
      if (match.match && match.confidence >= 85 && this.games.some(g => g.id === game.id)) await this.applyMatch(game.id, match.match)
    })().catch(err => console.warn('Fiche du jeu téléchargé :', err))
    return { gameId: game.id, message: 'Jeu ajouté automatiquement à ta bibliothèque.' }
  }

  async applyMatch(id: string, match: MatchResult): Promise<void> {
    const { fiche, images } = await buildFiche(this.settings, match)
    const cached = await cacheFicheImages(id, fiche, images)
    const g = this.game(id)
    g.fiche = cached
    this.changed()
    // Thèmes (et modes absents de Steam) cherchés ensuite, sans retarder la Fiche.
    void this.fillCategories().catch(() => undefined)
    // Présentation en anglais : remplacée par celle de Wikipédia en français, en arrière-plan.
    void this.fillFrench().catch(() => undefined)
    // Nouvelle Fiche : l'analyse des jaquettes est à refaire, et la teinte en cours s'applique au jeu.
    await forgetAnalysis(id)
    if (this.settings.coverTheme) await this.themeGame(g, this.settings.coverTheme).catch(() => undefined)
  }

  /* ---------- Teinte des jaquettes ---------- */

  async setCoverTheme(color: string | null): Promise<void> {
    const run = ++this.themeRun
    if (!color) {
      for (const g of this.data.games) {
        if (g.fiche?.coverOriginal) {
          g.fiche.cover = g.fiche.coverOriginal
          g.fiche.coverOriginal = undefined
        }
      }
      this.themeProgress = null
      this.updateSettings({ coverTheme: null })
      return
    }
    this.updateSettings({ coverTheme: color })
    const games = this.data.games.filter((g) => g.fiche)
    this.themeProgress = { color, done: 0, total: games.length }
    this.changed(false)
    for (const g of games) {
      if (run !== this.themeRun) return // une autre couleur a été choisie entre-temps
      try {
        await this.themeGame(g, color)
      } catch (err) {
        console.warn('Teinte impossible pour', g.fiche?.title, err)
      }
      if (run !== this.themeRun) return
      this.themeProgress = { color, done: this.themeProgress!.done + 1, total: games.length }
      this.changed()
    }
    this.themeProgress = null
    this.changed()
  }

  /** Analyse (une seule fois) la jaquette d'origine et celles de SteamGridDB, puis garde la plus proche. */
  private async themeGame(g: Game, color: string): Promise<void> {
    const f = g.fiche
    if (!f) return
    let covers = await loadAnalysis(g.id)
    if (!covers) {
      covers = []
      const original = f.coverOriginal ?? f.cover
      const path = original ? localPathOf(original) : null
      const own = path && existsSync(path) ? samplesOf(await readFile(path)) : null
      if (own) covers.push({ url: '', samples: own })
      const alternatives = hasSgdb(this.settings)
        ? (await sgdbAssets(this.settings, 'cover', f.title, f.steamAppId).catch(() => [])).filter((a) => !a.height || a.height > a.width!).slice(0, 30)
        : []
      for (let i = 0; i < alternatives.length; i += 6) {
        const batch = await Promise.all(
          alternatives.slice(i, i + 6).map(async (a) => {
            const buf = await fetchBuffer(a.thumb)
            const samples = buf ? samplesOf(buf) : null
            return samples ? { url: a.url, samples } : null
          })
        )
        for (const c of batch) if (c) covers.push(c)
      }
      await saveAnalysis(g.id, covers)
    }
    if (!covers.length) return
    const target = hexToOklab(color)
    const best = covers.reduce((a, b) => (colorScore(b.samples, target) > colorScore(a.samples, target) ? b : a))
    if (!best.url) {
      // La jaquette d'origine est déjà la plus proche de la couleur.
      if (f.coverOriginal) {
        f.cover = f.coverOriginal
        f.coverOriginal = undefined
      }
      return
    }
    const kept = best.local && localPathOf(best.local)
    const local = kept && existsSync(kept) ? best.local! : await setRemoteImage(g.id, 'cover', best.url)
    if (local !== best.local) {
      best.local = local
      await saveAnalysis(g.id, covers)
    }
    if (!f.coverOriginal) f.coverOriginal = f.cover
    f.cover = local
  }

  updateGame(id: string, patch: GamePatch): void {
    const g = this.game(id)
    if (patch.controllerMode !== undefined && !CONTROLLER_MODES.includes(patch.controllerMode)) throw new Error('Mode de manette inconnu')
    if (patch.achievementsTracked !== undefined && typeof patch.achievementsTracked !== 'boolean') throw new Error('Suivi des succès invalide')
    if (patch.rating != null && !(Number.isInteger(patch.rating) && patch.rating >= 0 && patch.rating <= 5)) throw new Error('Note invalide')
    for (const list of [patch.saveFolders, patch.saveIgnored]) if (list !== undefined && !(Array.isArray(list) && list.every((p) => typeof p === 'string' && p.length > 2))) throw new Error('Dossiers de sauvegarde invalides')
    const { fiche, status, ...rest } = patch
    Object.assign(g, rest)
    if (rest.rating === 0) g.rating = undefined
    // Ancien bouton « Marquer comme terminé » : il fixe le statut correspondant.
    if (status === undefined && rest.finished !== undefined) this.setStatus(g, rest.finished ? 'finished' : null)
    if (status !== undefined) this.setStatus(g, status)
    if (fiche) {
      g.fiche = {
        source: 'manual',
        title: g.customName ?? basename(g.folder),
        summary: '',
        genres: [],
        developers: [],
        publishers: [],
        screenshots: [],
        ...g.fiche,
        ...fiche
      }
    }
    if (patch.folder && !g.emulation) g.missing = !existsSync(patch.folder)
    this.changed()
  }

  /** Statut choisi (null : revenir au statut déduit du temps de jeu) ; « Terminé » et « 100 % » valent « fini ». */
  private setStatus(g: Game, status: GameStatus | null): void {
    if (status !== null && !(status in STATUS_NAMES)) throw new Error('Statut inconnu')
    g.status = status ?? undefined
    g.finished = status === 'finished' || status === 'completed' ? true : undefined
    g.finishedAt = g.finished ? (g.finishedAt ?? Date.now()) : undefined
  }

  /** Modification groupée (sélection multiple) : un seul enregistrement et un seul envoi à l'interface. */
  batchGames(ids: string[], op: BatchOp): void {
    const set = new Set(ids)
    for (const g of this.data.games) {
      if (!set.has(g.id)) continue
      if (op.favorite !== undefined) g.favorite = op.favorite
      if (op.status !== undefined) this.setStatus(g, op.status)
      if (op.addCollection && !g.collectionIds?.includes(op.addCollection)) g.collectionIds = [...(g.collectionIds ?? []), op.addCollection]
      if (op.removeCollection) g.collectionIds = g.collectionIds?.filter((c) => c !== op.removeCollection)
    }
    this.changed()
  }

  async setCustomImage(id: string, kind: VisualKind, file: string): Promise<void> {
    await this.chooseVisual(id, kind, await setLocalImage(id, kind, file), /\.gif$/i.test(file))
  }

  async setRemoteImage(id: string, kind: VisualKind, remote: string, animated = false): Promise<void> {
    await this.chooseVisual(id, kind, await setRemoteImage(id, kind, remote), animated)
  }

  /** Visuel choisi à la main : une jaquette choisie devient la nouvelle référence, la teinte ne la remplace plus. */
  private async chooseVisual(id: string, kind: VisualKind, url: string, animated = false): Promise<void> {
    const flags = { ...this.game(id).fiche?.animated, [kind]: animated }
    // Nouveau visuel : l'ancien aperçu fixe ne lui correspond plus.
    const posters = { ...this.game(id).fiche?.posters, [kind]: undefined }
    if (kind === 'cover') {
      await forgetAnalysis(id)
      this.updateGame(id, { fiche: { cover: url, coverOriginal: undefined, animated: flags, posters } })
    } else this.updateGame(id, { fiche: { [kind]: url, animated: flags, posters } })
    void this.pruneImages(id)
  }

  /** Supprime les images d'un jeu que ni sa Fiche ni l'analyse des jaquettes n'utilisent plus. */
  async pruneImages(id: string): Promise<number> {
    const g = this.data.games.find((x) => x.id === id)
    if (!g) return 0
    const refs = JSON.stringify(g.fiche ?? {}) + JSON.stringify((await loadAnalysis(id)) ?? [])
    return pruneGameImages(id, (url) => refs.includes(url)).catch(() => 0)
  }

  /** Ménage de tous les dossiers d'images (visuels remplacés avant que le ménage ne soit automatique). */
  async pruneAllImages(): Promise<number> {
    let removed = 0
    for (const g of [...this.data.games]) removed += await this.pruneImages(g.id)
    return removed
  }

  /**
   * Réduit, une seule fois, les visuels enregistrés avant que les images soient réduites à leur arrivée.
   * Image par image avec une pause entre deux : le décodage d'une grosse image occupe le processus principal.
   * Les visuels animés et les jaquettes de la teinte (référencées par l'analyse) ne sont pas touchés.
   */
  async shrinkAllImages(): Promise<void> {
    if (this.settings.imagesShrunk) return
    const pause = () => new Promise((r) => setTimeout(r, 40))
    for (const g of [...this.data.games]) {
      const f = g.fiche
      if (!f) continue
      let changed = false
      const shrink = async (url: string | undefined, kind: VisualKind): Promise<string | undefined> => {
        if (!url || f.animated?.[kind]) return url
        const next = await shrinkCached(url).catch(() => url)
        await pause()
        return next
      }
      // Chaque champ n'est remplacé que s'il n'a pas changé entre-temps (Fiche modifiée pendant la réduction).
      const swap = async (key: 'hero' | 'logo' | 'cover' | 'coverOriginal', kind: VisualKind) => {
        const before = f[key]
        const after = await shrink(before, kind)
        if (after !== before && f[key] === before) {
          f[key] = after
          changed = true
        }
      }
      await swap('hero', 'hero')
      await swap('logo', 'logo')
      await swap('coverOriginal', 'cover')
      if (!f.coverOriginal) await swap('cover', 'cover')
      for (const [i, shot] of [...f.screenshots].entries()) {
        const next = await shrink(shot, 'hero')
        if (next !== shot && f.screenshots[i] === shot) {
          f.screenshots[i] = next!
          changed = true
        }
      }
      if (!changed) continue
      this.changed()
      // La Fiche est sur le disque avant que les anciens fichiers soient supprimés.
      await this.flush()
      await this.pruneImages(g.id)
    }
    this.updateSettings({ imagesShrunk: true })
  }

  async savePoster(id: string, kind: VisualKind, data: Uint8Array): Promise<void> {
    const g = this.game(id)
    if (!g.fiche?.animated?.[kind]) return
    const url = await savePoster(id, kind, data)
    this.updateGame(id, { fiche: { posters: { ...g.fiche.posters, [kind]: url } } })
    void this.pruneImages(id)
  }

  sgdbAssets(id: string, kind: VisualKind, animated = false): Promise<SgdbImage[]> {
    const g = this.game(id)
    const title = g.fiche?.title ?? g.customName ?? basename(g.folder)
    return sgdbAssets(this.settings, kind, title, g.fiche?.steamAppId, animated)
  }

  /** Derniers jeux retirés, encore récupérables : leurs images ne sont supprimées qu'après ce délai. */
  private removed: { games: { game: Game; index: number }[]; timer: NodeJS.Timeout } | null = null
  static readonly UNDO_MS = 15_000

  removeGame(id: string): void {
    this.removeGames([id])
  }

  /** Retire des jeux de la Bibliothèque ; restoreRemoved les remet pendant UNDO_MS, ensuite leurs images sont supprimées. */
  removeGames(ids: string[]): void {
    this.purgeRemoved()
    const set = new Set(ids)
    const games = this.data.games.map((game, index) => ({ game, index })).filter(({ game }) => set.has(game.id))
    if (!games.length) return
    this.data.games = this.data.games.filter((x) => !set.has(x.id))
    // Un jeu de Plateforme ou émulé retiré à la main ne doit pas revenir au prochain import (son fichier n'est pas touché).
    const platformFolders = games.map(({ game }) => ignoredPathOf(game)).filter((p): p is string => !!p)
    if (platformFolders.length) this.data.settings.ignored = [...this.settings.ignored, ...platformFolders]
    this.removed = { games, timer: setTimeout(() => this.purgeRemoved(), Library.UNDO_MS) }
    this.changed()
  }

  /** Remet les derniers jeux retirés à leur place ; renvoie leur nombre (0 si le délai est passé). */
  restoreRemoved(): number {
    const r = this.removed
    if (!r) return 0
    clearTimeout(r.timer)
    this.removed = null
    for (const { game, index } of [...r.games].sort((a, b) => a.index - b.index)) {
      if (this.data.games.some((g) => g.id === game.id)) continue
      this.data.games.splice(Math.min(index, this.data.games.length), 0, game)
      const ignored = ignoredPathOf(game)
      if (ignored) this.data.settings.ignored = this.settings.ignored.filter((p) => !samePath(p, ignored))
    }
    this.refreshMissing()
    this.changed()
    return r.games.length
  }

  /** Suppression définitive des images des jeux retirés (délai d'annulation passé). */
  private purgeRemoved(): void {
    const r = this.removed
    if (!r) return
    clearTimeout(r.timer)
    this.removed = null
    for (const { game } of r.games) void Promise.all([removeGameImages(game.id), forgetAnalysis(game.id).catch(() => undefined)]).catch(() => undefined)
  }

  /* ---------- Jeux émulés ---------- */

  /**
   * Jeu de la Bibliothèque qui correspond à ce Fichier de jeu : même fichier, sinon même identifiant de titre
   * sur le même système, sinon (identifiant inconnu) jeu introuvable de même nom de fichier et même taille.
   */
  findEmulated(file: string, info: Pick<EmulatedGame, 'system' | 'titleId' | 'fileSize'>): Game | undefined {
    const emulated = this.data.games.filter((g) => g.emulation?.system === info.system)
    return (
      emulated.find((g) => samePath(g.emulation!.file, file)) ??
      (info.titleId ? emulated.find((g) => g.emulation!.titleId === info.titleId) : undefined) ??
      emulated.find((g) => g.missing && !g.emulation!.titleId && info.fileSize != null && g.emulation!.fileSize === info.fileSize && basename(g.emulation!.file).toLowerCase() === basename(file).toLowerCase())
    )
  }

  /** Ajoute un jeu émulé ; sa Fiche est cherchée ensuite, sur IGDB pour son système (le jeu reste jouable sans). */
  addEmulated(emulation: EmulatedGame, name: string, findFiche = true): Game {
    const game = this.newGame(dirname(emulation.file), basename(emulation.file), emulation.fileSize)
    game.emulation = emulation
    game.customName = name.trim() || basename(emulation.file)
    this.data.games.push(game)
    this.changed()
    if (findFiche) void this.findEmulatedFiche(game.id).catch((err) => console.warn('Fiche du jeu émulé :', err))
    return game
  }

  /** Fiche d'un jeu émulé, cherchée sur IGDB pour son système ; sans résultat sûr, le jeu garde son nom. */
  async findEmulatedFiche(id: string): Promise<void> {
    const g = this.data.games.find((x) => x.id === id)
    if (!g?.emulation || g.fiche) return
    const m = await findMatch(this.settings, g.customName ?? '', { igdbPlatforms: IGDB_PLATFORMS[g.emulation.system] })
    if (!m.match || m.confidence < 80 || !this.data.games.some((x) => x.id === id)) return
    await this.applyMatch(id, m.match)
    g.customName = undefined
    this.changed()
  }

  /** Nouvel emplacement du Fichier de jeu (déplacé ou renommé) : Fiche, sessions et collections sont gardées. */
  relinkEmulated(id: string, file: string, info: Partial<Pick<EmulatedGame, 'format' | 'titleId' | 'version' | 'fileSize'>>): void {
    const g = this.game(id)
    if (!g.emulation) throw new Error('Ce jeu n’est pas un jeu émulé')
    if (info.titleId && g.emulation.titleId && info.titleId !== g.emulation.titleId) throw new Error('Ce fichier contient un autre jeu')
    g.emulation = {
      ...g.emulation,
      file,
      format: info.format ?? g.emulation.format,
      titleId: g.emulation.titleId ?? info.titleId,
      version: info.version ?? g.emulation.version,
      fileSize: info.fileSize ?? g.emulation.fileSize
    }
    g.folder = dirname(file)
    g.exe = basename(file)
    g.sizeBytes = info.fileSize ?? g.sizeBytes
    g.missing = !existsSync(file)
    this.changed()
  }

  /** Version du jeu lue pendant la partie (fenêtre de l'émulateur). */
  setEmulatedVersion(id: string, version: string): void {
    const g = this.data.games.find((x) => x.id === id)
    if (!g?.emulation || g.emulation.version === version) return
    g.emulation = { ...g.emulation, version }
    this.changed()
  }

  /** Réglages d'émulation (chemins des émulateurs, dossiers) : modifiés seulement par le processus principal. */
  setEmulation(patch: Partial<Settings['emulation']>): void {
    this.data.settings = { ...this.data.settings, emulation: { ...this.data.settings.emulation, ...patch } }
    this.changed()
  }

  /* ---------- Export / import ---------- */

  /** Toute la bibliothèque, telle qu'enregistrée sur le disque (sans la partie en cours ni les clés API). */
  exportData(): string {
    return serialize({ ...this.data, activeSession: undefined })
  }

  /** Remplace la bibliothèque par un export ; les clés et dossiers propres à ce PC restent s'ils manquent dans l'export. */
  importData(json: string): number {
    const next = fromRaw(JSON.parse(json))
    next.activeSession = undefined
    for (const key of [...API_KEY_FIELDS, 'downloadFolder', 'updatesFolder'] as const) {
      if (!next.settings[key]) next.settings[key] = this.settings[key]
    }
    next.settings.onboarded = true
    this.data = next
    this.refreshMissing()
    this.changed()
    return next.games.length
  }

  /** Ajoute à la Bibliothèque les jeux installés par les Plateformes activées. Renvoie le nombre d'ajouts. */
  async importPlatforms(): Promise<number> {
    const found = await detectPlatforms(this.settings.importPlatforms)
    const added: { game: Game; steamAppId?: number; name: string }[] = []
    let tagged = false
    for (const p of found) {
      // Jeu déjà ajouté à la main dans ce dossier : il prend l'étiquette de sa Plateforme, son lancement ne change pas.
      const manual = this.data.games.find((g) => !g.platform && isPc(g) && samePath(g.folder, p.folder))
      if (manual) {
        manual.platform = p.platform
        manual.platformId = p.platformId
        tagged = true
        continue
      }
      const known =
        this.data.games.some((g) => (isPc(g) && samePath(g.folder, p.folder)) || (g.platform === p.platform && g.platformId === p.platformId)) ||
        this.settings.ignored.some((x) => samePath(x, p.folder))
      if (known) continue
      const game: Game = {
        ...this.newGame(p.folder, p.exe ?? '', p.sizeBytes),
        platform: p.platform,
        platformId: p.platformId,
        launchUri: p.launchUri,
        args: p.args ?? '',
        customName: p.name
      }
      this.data.games.push(game)
      // Un dossier déjà proposé dans « À valider » est maintenant connu.
      this.data.candidates = this.data.candidates.filter((c) => !samePath(c.folder, p.folder))
      added.push({ game, steamAppId: p.steamAppId, name: p.name })
    }
    if (!added.length) {
      if (tagged) this.changed()
      return 0
    }
    this.changed()
    for (const { game, steamAppId, name } of added) {
      try {
        if (steamAppId) {
          await this.applyMatch(game.id, { source: 'steam', id: steamAppId, title: name, steamAppId })
          game.customName = undefined
        } else {
          const m = await findMatch(this.settings, name)
          if (m.match && m.confidence >= 70) {
            await this.applyMatch(game.id, m.match)
            game.customName = undefined
          }
        }
      } catch (err) {
        console.warn('Fiche introuvable pour', name, err)
      }
      if (game.sizeBytes == null) await this.recomputeSize(game.id)
      this.changed()
    }
    return added.length
  }

  relocate(id: string, folder: string): void {
    const g = this.game(id)
    if (g.emulation) throw new Error('Choisis le fichier du jeu, pas un dossier')
    const exeName = basename(g.exe)
    const exe = existsSync(join(folder, g.exe)) ? g.exe : exeName
    this.updateGame(id, { folder, exe })
  }

  async recomputeSize(id: string): Promise<void> {
    const g = this.game(id)
    // Jeu émulé : le Poids est celui de son seul fichier (le dossier peut contenir d'autres jeux).
    if (g.emulation) {
      const s = await stat(g.emulation.file).catch(() => null)
      if (!s) return
      g.sizeBytes = s.size
      g.sizeAt = Date.now()
      this.changed()
      return
    }
    if (!existsSync(g.folder)) return
    g.sizeBytes = await dirSize(g.folder)
    g.sizeAt = Date.now()
    this.changed()
  }

  /** Présentation mise en forme : déjà gardée, sinon récupérée une fois sur Steam puis enregistrée. */
  /** Description complète d'une Fiche (absente de l'état envoyé à l'interface) ; la version mise en forme de Steam est lue une fois. */
  async description(id: string): Promise<{ html?: string; text?: string }> {
    const g = this.game(id)
    const f = g.fiche
    if (!f) return {}
    // Présentation remplacée (Wikipédia, texte écrit à la main) : celle de Steam est en anglais.
    if (f.descriptionHtml || !f.steamAppId || f.descriptionSource) return { html: f.descriptionHtml, text: f.description }
    const html = await steamAboutHtml(f.steamAppId).catch(() => undefined)
    if (html && g.fiche) {
      g.fiche.descriptionHtml = html
      this.changed()
    }
    return { html, text: f.description }
  }

  /** Prise en charge des manettes, lue une fois sur Steam pour les Fiches qui ne la connaissent pas encore. */
  async controller(id: string): Promise<ControllerSupport | null> {
    const g = this.game(id)
    if (!g.fiche) return null
    // Fiches lues avant l'ajout de la DualSense : relues une fois pour la compléter.
    if (g.fiche.controller && g.fiche.dualsense !== undefined) return g.fiche.controller
    if (!g.fiche.steamAppId) return g.fiche.controller ?? null
    const c = await steamController(g.fiche.steamAppId).catch(() => null)
    if (c && g.fiche) {
      g.fiche.controller = c.support
      g.fiche.dualsense = c.dualsense
      this.changed()
    }
    return c?.support ?? g.fiche.controller ?? null
  }

  /* ---------- Collections ---------- */

  createCollection(name: string, rules?: CollectionRules): string {
    const clean = name.trim()
    if (!clean) throw new Error('Donne un nom à la collection')
    const existing = this.data.collections.find((c) => c.name.toLowerCase() === clean.toLowerCase())
    if (existing) return existing.id
    const id = randomUUID()
    this.data.collections.push(rules ? { id, name: clean, rules: cleanRules(rules) } : { id, name: clean })
    this.changed()
    return id
  }

  renameCollection(id: string, name: string): void {
    const c = this.data.collections.find((x) => x.id === id)
    if (!c || !name.trim()) return
    c.name = name.trim()
    this.changed()
  }

  /** Règles d'une collection automatique. */
  setCollectionRules(id: string, rules: CollectionRules): void {
    const c = this.data.collections.find((x) => x.id === id)
    if (!c?.rules) return
    c.rules = cleanRules(rules)
    this.changed()
  }

  /** Supprime la Collection ; les Jeux qu'elle contenait restent dans la Bibliothèque. */
  deleteCollection(id: string): void {
    this.data.collections = this.data.collections.filter((c) => c.id !== id)
    for (const g of this.data.games) if (g.collectionIds?.includes(id)) g.collectionIds = g.collectionIds.filter((x) => x !== id)
    this.changed()
  }

  /* ---------- Durée pour finir (IGDB) ---------- */

  private ttbBusy = false

  /**
   * Cherche la durée pour finir des jeux qui ne l'ont pas encore (ou dont la recherche date de plus
   * de 30 jours sans résultat). `force` relance la recherche pour ce jeu.
   */
  async fillTimeToBeat(force?: string): Promise<void> {
    if (this.ttbBusy) return
    const month = 30 * 86_400_000
    const todo = this.data.games.filter((g) => g.id === force || !g.ttbCheckedAt || (!g.timeToBeat && Date.now() - g.ttbCheckedAt > month))
    if (!todo.length) return
    this.ttbBusy = true
    try {
      const found = await igdbTimeToBeat(
        this.settings,
        todo.map((g) => ({ key: g.id, title: g.customName || g.fiche?.title || basename(g.folder), steamAppId: g.fiche?.steamAppId, igdbId: g.fiche?.igdbId }))
      )
      if (!found.size) return // pas de clé IGDB : on réessaiera plus tard
      for (const g of todo) {
        g.timeToBeat = found.get(g.id) ?? undefined
        g.ttbCheckedAt = Date.now()
      }
      this.changed()
    } finally {
      this.ttbBusy = false
    }
  }

  /* ---------- Modes de jeu et thèmes (filtres de la Bibliothèque) ---------- */

  private categoriesBusy = false

  /** Complète une fois les modes de jeu et thèmes des Fiches qui ne les ont pas encore. */
  async fillCategories(): Promise<void> {
    if (this.categoriesBusy) return
    const todo = this.data.games.filter((g) => g.fiche && !g.fiche.categoriesAt)
    if (!todo.length) return
    this.categoriesBusy = true
    try {
      const found = await gameCategories(
        this.settings,
        todo.map((g) => ({ key: g.id, title: g.fiche?.title || g.customName || basename(g.folder), steamAppId: g.fiche?.steamAppId, igdbId: g.fiche?.igdbId }))
      )
      for (const g of todo) {
        const c = found.get(g.id)
        if (!c || !g.fiche) continue
        // Les modes déjà lus à la création de la Fiche sont gardés si la recherche n'en trouve pas.
        if (c.modes.length || !g.fiche.modes) g.fiche.modes = c.modes.length ? c.modes : g.fiche.modes ?? []
        g.fiche.themes = c.themes.length ? c.themes : g.fiche.themes ?? []
        g.fiche.categoriesAt = Date.now()
      }
      this.changed()
    } finally {
      this.categoriesBusy = false
    }
  }

  /* ---------- Présentations en français ---------- */

  private frenchBusy = false
  /** Pause entre deux recherches : Wikipédia limite vite les clients sans compte. */
  static FRENCH_PAUSE_MS = 4000

  /**
   * Présentations absentes ou en anglais remplacées une fois par l'introduction de l'article de Wikipédia en
   * français, une Fiche à la fois. Wikipédia indisponible : arrêt, la suite au prochain démarrage.
   */
  async fillFrench(): Promise<void> {
    if (this.frenchBusy) return
    this.frenchBusy = true
    try {
      const tried = new Set<string>()
      for (;;) {
        const g = this.data.games.find((x) => x.fiche && !x.fiche.frenchCheckedAt && !tried.has(x.id) && needsFrench(x.fiche))
        if (!g?.fiche) return
        tried.add(g.id)
        const fiche = g.fiche
        const found = await wikipediaFr(fiche.title || g.customName || basename(g.folder))
        // Fiche remplacée pendant la recherche (autre correspondance choisie) : la nouvelle sera vérifiée à son tour.
        if (this.games.some((x) => x.id === g.id) && g.fiche === fiche) {
          g.fiche = found ? withFrench(fiche, found) : { ...fiche, frenchCheckedAt: Date.now() }
          this.changed()
        } else tried.delete(g.id)
        await new Promise((r) => setTimeout(r, Library.FRENCH_PAUSE_MS))
      }
    } finally {
      this.frenchBusy = false
    }
  }

  /**
   * Jaquettes verticales : un jeu sans jaquette, ou dont la jaquette est une image horizontale (capture, bannière),
   * reçoit la première jaquette verticale proposée par SteamGridDB (clé API nécessaire). Chaque jaquette n'est
   * vérifiée qu'une fois (`portraitCheckedFor`) ; une jaquette choisie plus tard le sera à son tour.
   */
  async fillPortraitCovers(): Promise<number> {
    if (this.portraitBusy || !hasSgdb(this.settings)) return 0
    this.portraitBusy = true
    let fixed = 0
    try {
      for (const g of [...this.data.games]) {
        const f = g.fiche
        if (!f || g.missing || f.portraitCheckedFor === (f.cover ?? '')) continue
        const wide = !f.cover || isWideImage(f.cover)
        const found = wide ? await sgdbAssets(this.settings, 'cover', f.title, f.steamAppId).catch(() => []) : []
        const portrait = found.find((a) => a.width && a.height && a.height > a.width * 1.2)?.url
        // Fiche remplacée pendant la recherche : elle sera vérifiée au prochain passage.
        if (this.data.games.find((x) => x.id === g.id)?.fiche !== f) continue
        if (portrait) {
          try {
            await this.setRemoteImage(g.id, 'cover', portrait)
            fixed++
          } catch {
            // Image injoignable : la jaquette reste telle quelle, nouvel essai quand elle changera.
          }
        }
        const now = this.data.games.find((x) => x.id === g.id)?.fiche
        if (now) now.portraitCheckedFor = now.cover ?? ''
        // Une recherche SteamGridDB par seconde au plus ; le décodage d'une image locale laisse la main entre deux jeux.
        await new Promise((r) => setTimeout(r, wide ? 1200 : 5))
      }
    } finally {
      this.portraitBusy = false
      this.changed()
    }
    return fixed
  }
  private portraitBusy = false

  async timeToBeat(id: string): Promise<TimeToBeat | null> {
    await this.fillTimeToBeat()
    return this.game(id).timeToBeat ?? null
  }

  /* ---------- Sessions de jeu ---------- */

  private heartbeatSavedAt = 0
  /** Début de la portion de partie en cours (après une veille ou une inactivité, la partie repart de là). */
  private segmentStart: number | null = null
  /** Portions déjà enregistrées de la partie en cours (la durée minimale ne vaut que pour une partie entière). */
  private segments = 0

  /**
   * Début d'une Session. `starting` : jeu émulé pas encore affiché, rappelé sans phase à la confirmation (le
   * Temps de jeu part de là : un lancement qui échoue avant ne compte rien).
   */
  sessionStarted(gameId: string, startedAt: number, phase?: 'starting'): void {
    this.running = phase ? { gameId, startedAt, phase } : { gameId, startedAt }
    this.segmentStart = startedAt
    this.segments = 0
    this.data.activeSession = { gameId, startedAt, lastSeenAt: startedAt }
    this.heartbeatSavedAt = startedAt
    this.changed()
  }

  /**
   * Partie interrompue (veille du PC, inactivité) : la portion jouée est enregistrée, la pause n'est pas comptée.
   * Le chronomètre affiché est décalé d'autant pour ne montrer que le temps joué.
   */
  sessionPaused(end: number, resumedAt: number): void {
    const r = this.running
    if (!r || this.segmentStart == null || resumedAt <= end) return
    if (this.recordSession(r.gameId, this.segmentStart, end, false)) this.segments++
    this.segmentStart = resumedAt
    this.running = { gameId: r.gameId, startedAt: r.startedAt + (resumedAt - end) }
    this.data.activeSession = { gameId: r.gameId, startedAt: resumedAt, lastSeenAt: resumedAt }
    this.changed()
  }

  /** Le jeu tourne toujours : la partie en cours est réenregistrée, au plus une fois par minute (sans redessiner l'interface). */
  sessionAlive(at: number): void {
    const s = this.data.activeSession
    if (!s) return
    s.lastSeenAt = at
    if (at - this.heartbeatSavedAt < 60_000) return
    this.heartbeatSavedAt = at
    saveData(this.data)
  }

  /** Fin de partie ; renvoie vrai si du temps de jeu a été compté (faux pour une partie trop courte). */
  sessionEnded(gameId: string, start: number, end: number): boolean {
    const from = this.segmentStart ?? start
    const whole = this.segments === 0
    this.running = null
    this.segmentStart = null
    this.segments = 0
    this.data.activeSession = undefined
    const counted = this.recordSession(gameId, from, end, whole) || !whole
    this.changed()
    // Le Poids change avec les mises à jour du jeu : recalculé au plus une fois par jour, en arrière-plan.
    const g = this.data.games.find((x) => x.id === gameId)
    if (counted && g && Date.now() - (g.sizeAt ?? 0) > 86_400_000) void this.recomputeSize(gameId).catch(() => undefined)
    return counted
  }

  /** Enregistre une Session ; une partie entière plus courte que la durée minimale n'est pas comptée. */
  private recordSession(gameId: string, start: number, end: number, applyMin = true): boolean {
    const g = this.data.games.find((x) => x.id === gameId)
    if (!g || end <= start) return false
    const sec = Math.round((end - start) / 1000)
    if (applyMin && sec < (this.settings.minSessionSec ?? 0)) return false
    g.sessions.push({ start, end })
    g.playtimeSec += sec
    g.lastPlayedAt = end
    g.lastSessionSec = sec
    this.resume(g)
    return true
  }

  /**
   * Parties lancées hors d'AppJeux, retrouvées dans les journaux du jeu : ajoutées au Temps de jeu si elles ne
   * recouvrent aucune Session déjà connue (une partie lancée depuis AppJeux n'est jamais comptée deux fois), ni la
   * partie suivie en ce moment. Renvoie le nombre de Sessions ajoutées.
   */
  addOutsideSessions(gameId: string, found: Session[], source: NonNullable<Session['source']>): number {
    const g = this.data.games.find((x) => x.id === gameId)
    if (!g) return 0
    const min = this.settings.minSessionSec ?? 0
    const r = this.running?.gameId === gameId ? this.running : null
    let added = 0
    for (const { start, end } of found) {
      const sec = Math.round((end - start) / 1000)
      if (!(sec > 0) || sec < min) continue
      if (r && end > r.startedAt) continue
      if (g.sessions.some((s) => s.start < end && start < s.end)) continue
      // Rangée à sa date : la première Session reste la plus ancienne (jeux découverts dans l'année).
      const at = g.sessions.findIndex((s) => s.start > start)
      g.sessions.splice(at < 0 ? g.sessions.length : at, 0, { start, end, source })
      g.playtimeSec += sec
      if (!g.lastPlayedAt || end > g.lastPlayedAt) {
        g.lastPlayedAt = end
        g.lastSessionSec = sec
        this.resume(g)
      }
      added++
    }
    if (added) this.changed()
    return added
  }

  /** Jeu en pause auquel on rejoue : retour au statut déduit du temps de jeu (« En cours »). */
  private resume(g: Game): void {
    if (g.status === 'paused') g.status = undefined
  }

  /** Parties de VALORANT relevées dans ses journaux : seules les nouvelles s'ajoutent. Renvoie leur nombre. */
  addValorantMatches(gameId: string, found: ValorantMatch[]): number {
    const g = this.data.games.find((x) => x.id === gameId)
    if (!g) return 0
    const known = new Set(g.valorantMatches?.map((m) => m.id))
    const fresh = found.filter((m) => !known.has(m.id) && known.add(m.id))
    if (!fresh.length) return 0
    g.valorantMatches = [...(g.valorantMatches ?? []), ...fresh].sort((a, b) => a.end - b.end)
    this.changed()
    return fresh.length
  }

  /** Partie restée ouverte (PC éteint ou AppJeux arrêté en pleine partie) : comptée jusqu'au dernier passage enregistré. */
  private recoverSession(): void {
    const s = this.data.activeSession
    if (!s) return
    this.data.activeSession = undefined
    this.recordSession(s.gameId, s.startedAt, s.lastSeenAt)
    saveData(this.data)
  }
}

/** Règles d'une collection automatique, débarrassées des familles vides. */
function cleanRules(rules: CollectionRules): CollectionRules {
  const sel: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(rules?.sel ?? {})) if (Array.isArray(v) && v.length) sel[k] = v.filter((x) => typeof x === 'string')
  const q = typeof rules?.q === 'string' ? rules.q.trim() : ''
  return q ? { sel, q } : { sel }
}
