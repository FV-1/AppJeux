// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { appState, fakeApi, game, renderWithApp } from '../test/render'
import { BigPicture } from './BigPicture'

beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); Element.prototype.scrollBy = vi.fn(); vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const key = (value: string) => fireEvent.keyDown(window, { key: value })
/** Laisse React finir le rendu et rebrancher l'écouteur clavier (effet) avant un appui : sinon la touche peut se perdre sur une machine lente. */
const settle = () => act(async () => {})
const games = () => [
  game('doom', { customName: 'DOOM', playtimeSec: 7200, lastPlayedAt: Date.now(), sessions: [{ start: Date.now() - 3600_000, end: Date.now() }], fiche: { controller: 'full' } }),
  game('mario', { customName: 'Super Mario Odyssey', emulation: { system: 'switch', emulatorId: 'eden', file: 'C:\\Switch\\mario.nsp', format: 'nsp' } })
]
function open(tasks: DownloadTask[] = [], overrides: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) {
  const api = fakeApi({ downloadList: async () => structuredClone(tasks), ...overrides })
  const state = appState({ games: games() }, { padSounds: false, padRumble: false, padScreensaver: 0, padLightbar: false, padTriggers: false, heroVideo: false, padGlyphs: 'xbox', padDeadzone: 0.5, padUiScale: 0, ...settings })
  const rendered = renderWithApp(<BigPicture onExit={vi.fn()} />, state)
  return { api, ...rendered }
}
const nav = () => within(screen.getByRole('navigation', { name: 'Onglets' }))
/** Textes de la légende des boutons, en bas de l'écran. */
const legend = (root: HTMLElement) => [...root.querySelectorAll('.bp-legend > span')].map((x) => x.lastChild?.textContent?.trim())
const task = (patch: Partial<DownloadTask> = {}): DownloadTask => ({ id: 'doom-transfer', sourceId: 'nx:doom-2016-switch-nsp:0', title: 'DOOM (2016) · Nintendo Switch', name: 'doom.nsp', path: 'C:\\Switch\\doom.nsp', received: 50, total: 100, speed: 0, status: 'cancelled', ...patch })

describe('Mode manette : menus, navigation et actions', () => {
  it('allège la navbar et donne accès à une rangée Switch sur l’accueil', () => {
    const { baseElement } = open()
    expect(nav().getByRole('button', { name: 'Paramètres' }).textContent).toBe('')
    expect(nav().getByRole('button', { name: 'Téléchargements' }).querySelector('svg')).toBeTruthy()
    expect(nav().getByRole('button', { name: 'Statistiques' }).textContent).toBe('')
    key('ArrowDown')
    expect(baseElement.querySelector('.bp-row.on h2')?.textContent).toContain('Nintendo Switch')
    expect(baseElement.querySelector('.bp-spot')?.textContent).toContain('Super Mario Odyssey')
  })

  it('range les paramètres comme sur la console : catégories, puis rubriques à gauche et réglages à droite', () => {
    const { baseElement, api } = open()
    fireEvent.click(nav().getByRole('button', { name: 'Paramètres' }))
    expect(screen.queryByText('Zone morte des sticks')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Manettes' }))
    expect(screen.getByText('Zone morte des sticks')).toBeTruthy()
    expect(screen.queryByText('Vibrations de la manette')).toBeNull()
    key('ArrowDown')
    expect(screen.getByText('Vibrations de la manette')).toBeTruthy()
    key('ArrowRight')
    expect(baseElement.querySelector('.bp-set-row.focus')?.textContent).toContain('Vibrations de la manette')
    key('Escape')
    key('Escape')
    expect(baseElement.querySelector('.bp-set-cat.focus')?.textContent).toContain('Manettes')
    key('ArrowDown')
    key('Enter')
    // Son : la sortie audio et le volume de Windows d'abord, comme sur la console ; le volume se règle avec ← →.
    expect(screen.getByText('Périphérique de sortie')).toBeTruthy()
    key('ArrowRight')
    key('ArrowDown')
    expect(baseElement.querySelector('.bp-set-row.focus')?.textContent).toContain('Volume')
    key('ArrowRight')
    expect(api.volume).toHaveBeenCalledWith('set', 55)
    key('Escape')
    key('ArrowDown')
    expect(screen.getByText('Style des sons')).toBeTruthy()
    key('Escape')
    key('ArrowUp')
    key('Enter')
    expect(baseElement.querySelector('.bp-set-section.focus')?.textContent).toBe('Vibrations')
  })

  it('une valeur se choisit dans une liste ouverte sur la valeur actuelle', () => {
    const { api } = open()
    fireEvent.click(nav().getByRole('button', { name: 'Paramètres' }))
    fireEvent.click(screen.getByRole('button', { name: 'Manettes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Zone morte des sticks : 50 %' }))
    const list = screen.getByRole('listbox', { name: 'Zone morte des sticks' })
    expect(within(list).getByRole('option', { selected: true }).textContent).toBe('50 %')
    key('ArrowDown')
    key('Enter')
    expect(api.updateSettings).toHaveBeenCalledWith({ padDeadzone: 0.65 })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('ouvre les statistiques du jeu avec X et A sans lancer le jeu ni changer ses favoris', () => {
    const { api } = open()
    fireEvent.click(nav().getByRole('button', { name: 'Statistiques' }))
    expect(screen.queryByText('Jouer')).toBeNull()
    key('f')
    expect(screen.getByRole('dialog', { name: 'Statistiques de DOOM' })).toBeTruthy()
    expect(screen.getByText('Session moyenne')).toBeTruthy()
    key('Escape')
    expect(screen.queryByRole('dialog')).toBeNull()
    key('Enter')
    expect(screen.getByRole('dialog', { name: 'Statistiques de DOOM' })).toBeTruthy()
    expect(api.launch).not.toHaveBeenCalled()
    expect(api.updateGame).not.toHaveBeenCalled()
  })

  it('relance DOOM arrêté avec A, et donne accès au nettoyage de l’historique avec Y', async () => {
    const { api, baseElement } = open([task()])
    fireEvent.click(nav().getByRole('button', { name: 'Téléchargements' }))
    // Les commandes sont dans la légende seulement : plus de pastilles Jouer / Effacer l'historique en double.
    await waitFor(() => expect(legend(baseElement)).toEqual(['Relancer', 'Effacer l’historique']))
    expect(screen.queryByRole('button', { name: 'Effacer l’historique' })).toBeNull()
    await settle()
    key('Enter')
    await waitFor(() => expect(api.downloadAction).toHaveBeenCalledWith('doom-transfer', 'restart'))
    await waitFor(() => expect(baseElement.querySelector('.bp-options[aria-busy]')).toBeNull())
    await settle()
    // Effacer tout l'historique se confirme : un premier Y ne fait que le demander.
    key('i')
    await waitFor(() => expect(legend(baseElement)).toContain('Confirmer l’effacement'))
    expect(api.downloadClearHistory).not.toHaveBeenCalled()
    await settle()
    key('i')
    await waitFor(() => expect(api.downloadClearHistory).toHaveBeenCalledOnce())
  })

  it('Bibliothèque : B dans la barre de filtres redescend dans la grille, un second B ramène à l’Accueil', () => {
    const { baseElement } = open()
    const tab = () => baseElement.querySelector('.bp-tab.on')?.textContent
    for (let i = 0; i < 6 && tab() !== 'Bibliothèque'; i++) key('e')
    expect(tab()).toBe('Bibliothèque')
    key('ArrowUp')
    expect(baseElement.querySelector('.bp-lib-chip.focus')).toBeTruthy()
    key('Escape')
    expect(baseElement.querySelector('.bp-lib-chip.focus')).toBeNull()
    expect(tab()).toBe('Bibliothèque')
    key('Escape')
    expect(tab()).toBe('Accueil')
  })

  it('Bibliothèque : L2 / R2 hors du tri par nom passent en A → Z en le disant, sans revenir en haut', async () => {
    const { baseElement } = open()
    const tab = () => baseElement.querySelector('.bp-tab.on')?.textContent
    for (let i = 0; i < 6 && tab() !== 'Bibliothèque'; i++) key('e')
    key('s')
    await waitFor(() => expect(legend(baseElement)).toContain('Tri : Joués récemment'))
    key('PageDown')
    await waitFor(() => expect(legend(baseElement)).toContain('Tri : Nom'))
    expect(screen.getByText('Bibliothèque triée par nom pour aller de lettre en lettre')).toBeTruthy()
  })

  it('Découvrir (thème classique) : un téléchargement demande un second appui sur A', async () => {
    const items = [{ title: 'Forza', appId: 1, genres: ['Course automobile'], modes: ['Solo'] }]
    const { api, baseElement } = open([], {
      discoverState: async () => ({ items, resolved: 1, detailed: 1, withSteam: 1, total: 1, busy: false }),
      downloadSources: async () => [{ id: 'forza:0', title: 'Forza', name: 'Forza', bytes: 1024 ** 3, direct: true }]
    }, { padTheme: 'classique' })
    const tab = () => baseElement.querySelector('.bp-tab.on')?.textContent
    for (let i = 0; i < 6 && tab() !== 'Découvrir'; i++) key('e')
    await waitFor(() => expect(legend(baseElement)[0]).toBe('Télécharger'))
    await settle()
    key('Enter')
    await waitFor(() => expect(legend(baseElement)[0]).toBe('Confirmer le téléchargement'))
    expect(api.downloadStart).not.toHaveBeenCalled()
    // Une autre touche annule la demande.
    await settle()
    key('ArrowRight')
    await waitFor(() => expect(legend(baseElement)[0]).toBe('Télécharger'))
    await settle()
    key('Enter')
    await settle()
    key('Enter')
    await waitFor(() => expect(api.downloadStart).toHaveBeenCalledWith('forza:0'))
  })

  it('sans téléchargement, pas de bouton grisé : seulement le message', async () => {
    const { baseElement } = open([])
    fireEvent.click(nav().getByRole('button', { name: 'Téléchargements' }))
    await screen.findByText(/Aucun téléchargement/)
    expect(baseElement.querySelector('.bp-download-controls')).toBeNull()
  })

  it('applique pause, reprise et arrêt confirmé sans envoyer deux commandes pendant une attente', async () => {
    const tasks = [task({ status: 'downloading', speed: 10 })]
    let release!: () => void
    const { api } = open(tasks, { downloadAction: async (_id: string, command: string) => {
      if (command === 'pause') { await new Promise<void>(resolve => { release = resolve }); tasks[0].status = 'paused' }
      if (command === 'resume') tasks[0].status = 'downloading'
      if (command === 'cancel') tasks[0].status = 'cancelled'
    } })
    fireEvent.click(nav().getByRole('button', { name: 'Téléchargements' }))
    const idle = () => waitFor(() => expect(document.querySelector('.bp-options[aria-busy]')).toBeNull())
    await waitFor(() => expect(legend(document.body)[0]).toBe('Pause'))
    key('Enter'); key('Enter')
    expect(api.downloadAction).toHaveBeenCalledOnce()
    release()
    await waitFor(() => expect(legend(document.body)[0]).toBe('Reprendre'))
    await idle()
    key('Enter')
    await waitFor(() => expect(legend(document.body)[0]).toBe('Pause'))
    await idle()
    key('f')
    expect(api.downloadAction).toHaveBeenCalledTimes(2)
    key('f')
    await waitFor(() => expect(legend(document.body)[0]).toBe('Relancer'))
    expect(api.downloadAction.mock.calls).toEqual([['doom-transfer', 'pause'], ['doom-transfer', 'resume'], ['doom-transfer', 'cancel']])
  })
})

describe('Mode manette : thème PS5', () => {
  // Album des cartes : DOOM a une Série (3 cartes sur 12), Super Mario Odyssey n'en a pas.
  const album = { series: [{ gameId: 'doom', title: 'DOOM', archived: false, progressSec: 0, total: 12, owned: 3, complete: false }], stats: {}, packs: [], dust: 0, opened: 0, daily: false }
  const ps5 = (albumCall: () => Promise<unknown> = async () => album) =>
    open([], { controllerPlan: async () => ({ plan: { mode: 'auto', warnings: [] } }), cardsAlbum: albumCall }, { padTheme: 'ps5' })
  const progress = (root: HTMLElement) => root.querySelector('.ps5-card.progress, .ps5-card')?.textContent
  const trophy = (root: HTMLElement) => [...root.querySelectorAll('.ps5-pills > span')].map((x) => x.textContent?.trim())

  it('montre la progression des cartes et la coupe dès l’arrivée sur un jeu, jamais le temps de jeu d’abord', async () => {
    let loaded!: () => void
    const { baseElement } = ps5(() => new Promise((r) => (loaded = () => r(album))))
    // Album pas encore lu : ni cartes ni pastilles, plutôt qu'un temps de jeu remplacé ensuite par la progression.
    expect(baseElement.querySelector('.ps5-card')).toBeNull()
    expect(baseElement.querySelector('.ps5-pills')).toBeNull()
    loaded()
    await waitFor(() => expect(progress(baseElement)).toContain('25 %'))
    expect(progress(baseElement)).toContain('3 / 12 cartes')
    expect(trophy(baseElement)).toEqual(['25 %', '2 h'])
    // Le jeu suivant s'affiche tout de suite avec ses propres chiffres : pas de Série, donc le temps de jeu et pas de coupe.
    key('ArrowRight')
    expect(progress(baseElement)).toContain('Jamais joué')
    expect(trophy(baseElement)).toEqual(['Jamais joué'])
    key('ArrowLeft')
    expect(progress(baseElement)).toContain('25 %')
  })

  it('présente l’Accueil en rangée de tuiles, le dernier jeu joué en premier, avec la tuile Bibliothèque au bout', () => {
    const { baseElement } = ps5()
    expect(baseElement.querySelector('.bp.theme-ps5')).toBeTruthy()
    // Le nom du jeu choisi, sous la rangée, avec sa plateforme en badge comme sur la console.
    const name = () => baseElement.querySelector('.ps5-tile-name > span')?.textContent
    expect(name()).toBe('DOOM')
    expect(baseElement.querySelector('.ps5-play')?.textContent).toBe('Jouer')
    key('ArrowRight')
    expect(name()).toBe('Super Mario Odyssey')
    expect(baseElement.querySelector('.ps5-tile-name .ps5-badge')?.textContent).toBe('Nintendo Switch')
    key('ArrowRight')
    expect(name()).toBe('Bibliothèque de jeux')
    key('Enter')
    expect(baseElement.querySelector('.bp-lib .ps5-tile.focus')).toBeTruthy()
  })

  it('A sur une tuile lance le jeu ; ↓ puis → choisit « … » qui ouvre les actions ; B remonte à la rangée', async () => {
    const { api, baseElement } = ps5()
    key('ArrowDown')
    expect(baseElement.querySelector('.ps5-play.focus')).toBeTruthy()
    key('ArrowRight')
    expect(baseElement.querySelector('.ps5-more.focus')).toBeTruthy()
    key('Enter')
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(api.launch).not.toHaveBeenCalled()
    key('Escape')
    key('Escape')
    expect(baseElement.querySelector('.ps5-home.zone-tiles')).toBeTruthy()
    key('Enter')
    await waitFor(() => expect(api.launch).toHaveBeenCalledWith('doom'))
  })

  it('la carte « À propos du jeu » ouvre son propre écran, dont on ne sort que par Retour', async () => {
    const { api, baseElement } = ps5()
    await waitFor(() => expect(baseElement.querySelector('.ps5-card')).toBeTruthy())
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowRight')
    expect(baseElement.querySelector('.ps5-card.focus')?.textContent).toContain('À propos du jeu')
    key('Enter')
    expect(baseElement.querySelector('.ps5-cv.kind-about')).toBeTruthy()
    // Pas d'onglets de fiche : LB / RB ne mènent ni à une autre carte ni à un autre onglet, A ne lance pas le jeu.
    expect(baseElement.querySelector('.bp-fiche')).toBeNull()
    key('e')
    key('q')
    key('Enter')
    expect(baseElement.querySelector('.ps5-cv.kind-about')).toBeTruthy()
    expect(baseElement.querySelector('.bp-tab.on')?.textContent).toBe('Accueil')
    expect(api.launch).not.toHaveBeenCalled()
    expect(baseElement.querySelector('.bp-legend')?.textContent).toContain('Retour')
    expect(baseElement.querySelector('.bp-legend')?.textContent).not.toContain('Jouer')
    key('Escape')
    expect(baseElement.querySelector('.ps5-cv')).toBeNull()
    expect(baseElement.querySelector('.ps5-card.focus')?.textContent).toContain('À propos du jeu')
  })

  it('« Voir la fiche complète » ouvre l’écran « À propos du jeu », à l’Accueil comme dans la Bibliothèque, jamais l’ancienne fiche', () => {
    const { baseElement } = ps5()
    const toFiche = () => {
      for (let i = 0; i < 8 && baseElement.querySelector('.ps5-menu .bp-action.focus')?.textContent !== 'Voir la fiche complète'; i++) key('ArrowDown')
      key('Enter')
    }
    key('ArrowDown')
    key('ArrowRight')
    key('Enter')
    toFiche()
    expect(baseElement.querySelector('.ps5-cv.kind-about')).toBeTruthy()
    expect(baseElement.querySelector('.bp-fiche')).toBeNull()
    key('Escape')
    expect(baseElement.querySelector('.ps5-cv')).toBeNull()
    key('Escape')
    key('e')
    expect(baseElement.querySelector('.bp-tab.on')?.textContent).toBe('Bibliothèque')
    key('i')
    toFiche()
    expect(baseElement.querySelector('.ps5-cv.kind-about')).toBeTruthy()
    expect(baseElement.querySelector('.bp-fiche')).toBeNull()
    key('Escape')
    expect(baseElement.querySelector('.ps5-cv')).toBeNull()
    expect(baseElement.querySelector('.bp-tab.on')?.textContent).toBe('Bibliothèque')
  })

  it('Découvrir : ↑ ouvre les genres et façons de jouer, A ouvre la fiche du jeu au lieu de le télécharger', async () => {
    const items = [
      { title: 'Forza', appId: 1, genres: ['Course automobile', 'Sport'], modes: ['Solo', 'Multijoueur'] },
      { title: 'Celeste', appId: 2, genres: ['Aventure', 'Violence'], modes: ['Solo'] }
    ]
    const details = { name: 'Forza', summary: 'Des voitures.', genres: ['Course automobile'], categories: ['Solo'], developers: ['Playground'], publishers: ['Xbox'], screenshots: ['1.jpg'], trailers: [], free: false, comingSoon: false, onSteam: true, source: 'steam' }
    const { api, baseElement } = open([], { discoverState: async () => ({ items, resolved: 2, detailed: 2, withSteam: 2, total: 2, busy: false }), discoverDetails: async () => details, controllerPlan: async () => ({ plan: { mode: 'auto', warnings: [] } }), cardsAlbum: async () => album }, { padTheme: 'ps5' })
    key('e')
    key('e')
    await waitFor(() => expect(baseElement.querySelectorAll('.bp-card')).toHaveLength(2))
    const chips = () => [...baseElement.querySelectorAll('.bp-lib-chip')].map((x) => x.textContent)
    // Les avertissements de contenu de Steam (Violence) ne sont pas des genres.
    expect(chips()).toEqual(['Tout le catalogue', 'Liste de souhaits', 'Solo', 'Multijoueur', 'Aventure', 'Course automobile', 'Sport'])
    expect(legend(baseElement)[0]).toBe('Voir la fiche')
    key('ArrowUp')
    for (let i = 0; i < 8 && baseElement.querySelector('.bp-lib-chip.focus')?.textContent !== 'Course automobile'; i++) key('ArrowRight')
    key('Enter')
    expect(baseElement.querySelectorAll('.bp-card')).toHaveLength(1)
    expect(baseElement.querySelector('.bp-lib-chip.on')?.textContent).toBe('Course automobile')
    key('ArrowDown')
    key('Enter')
    expect(baseElement.querySelector('.ps5-cv.kind-store')).toBeTruthy()
    await waitFor(() => expect(baseElement.querySelector('.ps5-st-about')?.textContent).toContain('Des voitures.'))
    expect(api.discoverDetails).toHaveBeenCalledWith(1)
    expect(api.downloadStart).not.toHaveBeenCalled()
    expect(legend(baseElement)).toEqual(['Voir sur Steam', 'Ajouter à ma liste', 'Retour'])
    key('Escape')
    expect(baseElement.querySelector('.ps5-cv')).toBeNull()
    expect(baseElement.querySelector('.bp-tab.on')?.textContent).toBe('Découvrir')
  })

  it('le menu « … » ne répète pas Jouer, et B depuis les collections revient sur « Collections »', () => {
    const { baseElement } = ps5()
    key('ArrowDown')
    key('ArrowRight')
    key('Enter')
    const lines = () => [...baseElement.querySelectorAll('.ps5-menu .bp-action')].map((x) => x.textContent ?? '')
    expect(lines()[0]).toContain('Ajouter aux favoris')
    expect(lines().some((l) => /^Jouer/.test(l))).toBe(false)
    key('ArrowDown')
    key('Enter')
    expect(baseElement.querySelector('.ps5-menu .bp-action.focus')?.textContent).not.toContain('Collections')
    key('Escape')
    expect(baseElement.querySelector('.ps5-menu .bp-action.focus')?.textContent).toContain('Collections')
  })

  it('☰ ouvre les options du jeu choisi et les referme ; le bouton PS (touche M) ouvre le centre de contrôle', () => {
    const { baseElement } = ps5()
    const options = () => screen.queryByRole('menu', { name: /^Options de / })
    const cc = () => screen.queryByRole('menu', { name: 'Centre de contrôle' })
    expect(legend(baseElement)).toEqual(['Jouer', 'Actions', 'Ajouter aux favoris', 'Menu'])
    key('F10')
    expect(options()).toBeTruthy()
    expect(cc()).toBeNull()
    key('F10')
    expect(options()).toBeNull()
    key('m')
    expect(cc()).toBeTruthy()
    key('m')
    expect(cc()).toBeNull()
    // Sur la tuile Bibliothèque, aucun jeu choisi : ☰ ouvre le menu rapide.
    for (let i = 0; i < 12; i++) key('ArrowRight')
    expect(legend(baseElement)).toEqual(['Ouvrir la Bibliothèque', 'Menu'])
    key('F10')
    expect(cc()).toBeTruthy()
  })

  it('ouvre le centre de contrôle en bas : ← → choisit une icône, le menu Alimentation s’ouvre en liste', () => {
    const { baseElement } = ps5()
    key('m')
    const cc = screen.getByRole('menu', { name: 'Centre de contrôle' })
    expect(cc.querySelector('.ps5-cc-icon.focus')?.getAttribute('aria-label')).toBe('Reprendre')
    for (let i = 0; i < 4; i++) key('ArrowRight')
    expect(cc.querySelector('.ps5-cc-icon.focus')?.getAttribute('aria-label')).toBe('Alimentation')
    key('Enter')
    expect(baseElement.querySelector('.ps5-cc-line.focus')?.textContent).toBe('Mettre en veille')
    expect(baseElement.querySelector('.ps5-cc-icon.open')?.getAttribute('aria-label')).toBe('Alimentation')
    key('Escape')
    key('Escape')
    expect(screen.queryByRole('menu', { name: 'Centre de contrôle' })).toBeNull()
  })

describe('BigPicture : tirage au sort', () => {
  it('s’ouvre en plein écran ; A tire au sort, puis Jouer, Voir la fiche ou Relancer ; B revient sur la roue puis ferme', async () => {
    // Animations réduites : le tirage tombe tout de suite, sans les 5 s de roue.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList)
    const { api, baseElement } = open([], { gameDescription: async () => ({ text: 'Un jeu.' }) })
    key('m')
    for (let i = 0; i < 20 && !baseElement.querySelector('.bp-menu .focus')?.textContent?.includes('Tirage au sort'); i++) key('ArrowDown')
    key('Enter')
    const lottery = () => baseElement.querySelector('.pad-lottery')
    expect(lottery()).toBeTruthy()
    expect(baseElement.querySelector('.modal.lottery')).toBeNull()
    await waitFor(() => expect(legend(baseElement)).toEqual(['Tirer au sort', 'Tirage', 'Fermer']))
    expect(lottery()?.querySelectorAll('.pl-item').length).toBeGreaterThan(0)
    key('Enter')
    await waitFor(() => expect(lottery()?.querySelector('.pl-result h1')).toBeTruthy())
    const name = lottery()!.querySelector('.pl-result h1')!.textContent
    expect(['DOOM', 'Super Mario Odyssey']).toContain(name)
    await waitFor(() => expect(legend(baseElement)).toEqual(['Jouer', 'Relancer', 'Voir la fiche', 'Retour']))
    key('ArrowRight')
    expect(lottery()?.querySelector('.pl-actions .focus')?.textContent).toBe('Voir la fiche')
    await waitFor(() => expect(legend(baseElement)).toEqual(['Voir la fiche', 'Relancer', 'Retour']))
    // B : retour sur la roue, sans fermer.
    key('Escape')
    expect(lottery()?.querySelector('.pl-wheel')).toBeTruthy()
    key('Enter')
    await waitFor(() => expect(lottery()?.querySelector('.pl-result h1')).toBeTruthy())
    const second = lottery()!.querySelector('.pl-result h1')!.textContent
    // Y : la fiche du jeu tiré, même s'il n'est pas le jeu choisi à l'Accueil.
    key('i')
    expect(lottery()).toBeNull()
    expect(baseElement.querySelector('.bp-tab.on')?.textContent).toBe('Accueil')
    await waitFor(() => expect(baseElement.querySelector('.bp-fiche')?.textContent).toContain(second))
    expect(api.launch).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

})
