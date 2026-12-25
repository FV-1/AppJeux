import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }))
vi.mock('./store', () => ({ loadData: mocks.load, saveData: mocks.save, saveNow: async () => {} }))
vi.mock('./sources', () => ({}))
import { Library } from './library'

const game = (id: string) => ({ id, folder: `C:\Jeux\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [] })
const data = (activeSession?: unknown) => ({ games: [game('a')], candidates: [], collections: [], settings: {}, activeSession })

beforeEach(() => vi.clearAllMocks())

describe('Partie en cours enregistrée', () => {
  it('récupère au démarrage une partie restée ouverte, jusqu’au dernier passage', () => {
    mocks.load.mockReturnValue(data({ gameId: 'a', startedAt: 1_000, lastSeenAt: 3_601_000 }))
    const library = new Library()
    expect(library.game('a').playtimeSec).toBe(3600)
    expect(library.game('a').sessions).toEqual([{ start: 1_000, end: 3_601_000 }])
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toBeUndefined()
  })

  it('ne compte rien si le jeu n’a jamais été vu', () => {
    mocks.load.mockReturnValue(data({ gameId: 'a', startedAt: 1_000, lastSeenAt: 1_000 }))
    expect(new Library().game('a').sessions).toEqual([])
  })

  it('réenregistre la partie au plus une fois par minute et l’efface à la fin', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.sessionStarted('a', 0)
    const saves = mocks.save.mock.calls.length
    library.sessionAlive(30_000)
    expect(mocks.save.mock.calls.length).toBe(saves)
    library.sessionAlive(65_000)
    expect(mocks.save.mock.calls.length).toBe(saves + 1)
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toEqual({ gameId: 'a', startedAt: 0, lastSeenAt: 65_000 })
    library.sessionEnded('a', 0, 70_000)
    expect(mocks.save.mock.calls.at(-1)?.[0].activeSession).toBeUndefined()
    expect(library.game('a').playtimeSec).toBe(70)
  })

  it('jeu émulé : le temps compte depuis la confirmation, rien n’est compté sans elle', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.sessionStarted('a', 0, 'starting')
    expect(library.running).toEqual({ gameId: 'a', startedAt: 0, phase: 'starting' })
    // Émulateur ouvert 20 s avant que le jeu ne s'affiche.
    library.sessionStarted('a', 20_000)
    expect(library.running).toEqual({ gameId: 'a', startedAt: 20_000 })
    library.sessionAlive(90_000)
    library.sessionEnded('a', 0, 100_000)
    expect(library.game('a').playtimeSec).toBe(80)
    expect(library.game('a').sessions).toEqual([{ start: 20_000, end: 100_000 }])
    // Lancement jamais confirmé (fin au point de départ) : aucune Session.
    library.sessionStarted('a', 200_000, 'starting')
    expect(library.sessionEnded('a', 200_000, 200_000)).toBe(false)
    expect(library.game('a').sessions).toHaveLength(1)
  })

  it('AppJeux arrêté avant la confirmation d’un jeu émulé : aucune durée inventée au redémarrage', () => {
    mocks.load.mockReturnValue(data({ gameId: 'a', startedAt: 5_000, lastSeenAt: 5_000 }))
    expect(new Library().game('a').playtimeSec).toBe(0)
  })
})

describe('Parties lancées hors d’AppJeux (journaux Riot)', () => {
  const M = 60_000

  it('ajoute les parties inconnues à leur date, sans recompter une partie lancée depuis AppJeux', () => {
    mocks.load.mockReturnValue({ ...data(), settings: { minSessionSec: 60 } })
    const library = new Library()
    library.sessionStarted('a', 100 * M)
    library.sessionEnded('a', 100 * M, 160 * M)
    const added = library.addOutsideSessions('a', [
      { start: 10 * M, end: 70 * M }, // avant : ajoutée en tête
      { start: 99 * M, end: 161 * M }, // la partie lancée depuis AppJeux, vue dans les journaux : ignorée
      { start: 200 * M, end: 200 * M + 30_000 }, // plus courte que la durée minimale
      { start: 300 * M, end: 390 * M } // après : ajoutée
    ], 'riot')
    expect(added).toBe(2)
    const g = library.game('a')
    expect(g.sessions).toEqual([
      { start: 10 * M, end: 70 * M, source: 'riot' },
      { start: 100 * M, end: 160 * M },
      { start: 300 * M, end: 390 * M, source: 'riot' }
    ])
    expect(g.playtimeSec).toBe((60 + 60 + 90) * 60)
    expect(g.lastPlayedAt).toBe(390 * M)
    expect(g.lastSessionSec).toBe(90 * 60)
    expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ games: [g] }))
  })

  it('relire les mêmes journaux n’ajoute rien de plus', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    const found = [{ start: 10 * M, end: 70 * M }]
    expect(library.addOutsideSessions('a', found, 'riot')).toBe(1)
    const saves = mocks.save.mock.calls.length
    expect(library.addOutsideSessions('a', found, 'riot')).toBe(0)
    expect(mocks.save.mock.calls.length).toBe(saves)
    expect(library.game('a').playtimeSec).toBe(3600)
  })

  it('ne touche pas à la partie suivie en ce moment', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.sessionStarted('a', 100 * M)
    expect(library.addOutsideSessions('a', [{ start: 101 * M, end: 130 * M }], 'riot')).toBe(0)
    expect(library.game('a').sessions).toEqual([])
  })

  it('jeu en pause auquel on rejoue : il repasse « En cours »', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    library.updateGame('a', { status: 'paused' })
    library.addOutsideSessions('a', [{ start: 10 * M, end: 70 * M }], 'riot')
    expect(library.game('a').status).toBeUndefined()
  })

  it('parties de VALORANT : seules les nouvelles s’ajoutent, dans l’ordre', () => {
    mocks.load.mockReturnValue(data())
    const library = new Library()
    const m = (id: string, end: number) => ({ id, start: end - 1, end, map: 'Jam', mode: 'Bomb' })
    expect(library.addValorantMatches('a', [m('2', 20)])).toBe(1)
    expect(library.addValorantMatches('a', [m('1', 10), m('2', 20)])).toBe(1)
    expect(library.game('a').valorantMatches?.map((x) => x.id)).toEqual(['1', '2'])
    expect(library.addValorantMatches('a', [m('1', 10)])).toBe(0)
  })
})
