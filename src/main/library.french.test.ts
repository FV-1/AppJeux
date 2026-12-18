import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn(), wiki: vi.fn() }))
vi.mock('./store', () => ({
  loadData: mocks.load,
  saveData: mocks.save,
  saveNow: async () => {},
  serialize: (d: unknown) => JSON.stringify(d),
  fromRaw: (raw: unknown) => raw
}))
vi.mock('./debugLog', () => ({ debugFetch: vi.fn() }))
vi.mock('./images', () => ({}))
vi.mock('./coverTheme', () => ({ forgetAnalysis: async () => undefined }))
vi.mock('./frenchText', async (original) => ({ ...(await original<typeof import('./frenchText')>()), wikipediaFr: mocks.wiki }))
import { debugFetch } from './debugLog'
import { WikipediaUnavailable } from './frenchText'
import { Library } from './library'

const EN = 'You are a contracted worker for the Company. Your job is to collect scrap from the moons.'
const FR = 'Aidez Madeline à affronter ses démons intérieurs au cours de son ascension du mont Celeste.'
const fiche = (title: string, extra = {}) => ({ source: 'steam', title, summary: '', genres: [], developers: [], publishers: [], screenshots: [], ...extra })
const game = (id: string, f: unknown) => ({ id, folder: `C:\\Jeux\\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [], fiche: f })
const data = () => ({
  version: 1,
  collections: [],
  candidates: [],
  settings: { ignored: [], cardsEnabled: false },
  games: [
    game('lethal', fiche('Lethal Company', { steamAppId: 1966720, summary: EN, description: EN, descriptionHtml: `<p>${EN}</p>` })),
    game('celeste', fiche('Celeste', { summary: FR, description: FR })),
    game('inconnu', fiche('Jeu introuvable', { source: 'igdb', summary: EN })),
    game('deja', fiche('Déjà cherché', { summary: EN, frenchCheckedAt: 1 })),
    game('manuel', fiche('Écrit à la main', { source: 'manual', summary: EN }))
  ]
})
const wiki = { summary: 'Lethal Company est un jeu vidéo d’horreur coopératif.', description: 'Lethal Company est un jeu vidéo d’horreur coopératif.\n\nSuite.', url: 'https://fr.wikipedia.org/wiki/Lethal_Company' }

beforeEach(() => {
  vi.clearAllMocks()
  Library.FRENCH_PAUSE_MS = 0
})

describe('Présentations en français', () => {
  it('cherche sur Wikipédia seulement les présentations en anglais pas encore vérifiées', async () => {
    mocks.load.mockReturnValue(data())
    mocks.wiki.mockImplementation(async (title: string) => (title === 'Lethal Company' ? wiki : null))
    const library = new Library()
    await library.fillFrench()
    expect(mocks.wiki.mock.calls.map((c) => c[0])).toEqual(['Lethal Company', 'Jeu introuvable'])
    expect(library.game('lethal').fiche).toMatchObject({ summary: wiki.summary, description: wiki.description, descriptionSource: 'wikipedia', descriptionUrl: wiki.url })
    expect(library.game('lethal').fiche?.descriptionHtml).toBeUndefined()
    // Pas d'article : noté, pour ne pas le redemander à chaque démarrage.
    expect(library.game('inconnu').fiche).toMatchObject({ summary: EN })
    expect(library.game('inconnu').fiche?.frenchCheckedAt).toBeGreaterThan(0)
    expect(library.game('celeste').fiche?.frenchCheckedAt).toBeUndefined()
    expect(mocks.save).toHaveBeenCalled()
    await library.fillFrench()
    expect(mocks.wiki).toHaveBeenCalledTimes(2)
  })

  it('s’arrête si Wikipédia refuse, et reprend au démarrage suivant', async () => {
    mocks.load.mockReturnValue(data())
    mocks.wiki.mockRejectedValueOnce(new WikipediaUnavailable('429'))
    const library = new Library()
    await expect(library.fillFrench()).rejects.toBeInstanceOf(WikipediaUnavailable)
    expect(mocks.wiki).toHaveBeenCalledTimes(1)
    expect(library.game('lethal').fiche?.frenchCheckedAt).toBeUndefined()
    mocks.wiki.mockResolvedValue(null)
    await library.fillFrench()
    expect(mocks.wiki.mock.calls.map((c) => c[0])).toEqual(['Lethal Company', 'Lethal Company', 'Jeu introuvable'])
  })

  it('ne relit plus la présentation anglaise de Steam une fois remplacée', async () => {
    mocks.load.mockReturnValue(data())
    mocks.wiki.mockResolvedValue(wiki)
    const library = new Library()
    await library.fillFrench()
    expect(await library.description('lethal')).toEqual({ html: undefined, text: wiki.description })
    expect(debugFetch).not.toHaveBeenCalled()
  })
})
