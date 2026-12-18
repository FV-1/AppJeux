import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fiche } from '@shared/types'
vi.mock('./debugLog', () => ({ debugFetch: vi.fn() }))
import { debugFetch } from './debugLog'
import { cleanExtract, leadOf, looksFrench, needsFrench, pickArticle, wikipediaFr, WikipediaUnavailable, withFrench, type WikiPage } from './frenchText'

const LETHAL_EN =
  'You are a contracted worker for the Company. Your job is to collect scrap from abandoned, industrialized moons to meet the Company\'s profit quota.'
const CELESTE_FR =
  "Aidez Madeline à affronter ses démons intérieurs au cours de son ascension du mont Celeste, dans ce jeu de plateformes ultra relevé, réalisé par les créateurs de TowerFall."

const fiche = (extra: Partial<Fiche> = {}): Fiche => ({ source: 'steam', title: 'Jeu', summary: '', genres: [], developers: [], publishers: [], screenshots: [], ...extra })

describe('looksFrench', () => {
  it('reconnaît un texte français et un texte anglais', () => {
    expect(looksFrench(CELESTE_FR)).toBe(true)
    expect(looksFrench(LETHAL_EN)).toBe(false)
    expect(looksFrench('')).toBe(false)
    expect(looksFrench(undefined)).toBe(false)
  })
  it('ne se laisse pas tromper par les mots qui existent dans les deux langues', () => {
    expect(looksFrench('Plus on avance, plus le jeu a son charme.')).toBe(true)
    expect(looksFrench('Fight on, gather gold or die: an epic tale, but a short one.')).toBe(false)
  })
})

describe('needsFrench', () => {
  it('signale une présentation absente ou surtout en anglais', () => {
    expect(needsFrench(fiche({ summary: LETHAL_EN }))).toBe(true)
    expect(needsFrench(fiche({ source: 'igdb', summary: '' }))).toBe(true)
    // Résumé en français mais présentation longue en anglais : la page reste en anglais.
    expect(needsFrench(fiche({ summary: 'Un jeu de survie.', descriptionHtml: `<p>${LETHAL_EN} ${LETHAL_EN}</p>` }))).toBe(true)
    expect(needsFrench(fiche({ summary: CELESTE_FR, description: CELESTE_FR }))).toBe(false)
  })
  it('laisse les fiches et présentations écrites à la main', () => {
    expect(needsFrench(fiche({ source: 'manual', summary: LETHAL_EN }))).toBe(false)
    expect(needsFrench(fiche({ summary: LETHAL_EN, descriptionSource: 'manual' }))).toBe(false)
    expect(needsFrench(fiche({ summary: LETHAL_EN, descriptionSource: 'wikipedia' }))).toBe(false)
  })
})

// Résultats réels de la recherche de Wikipédia (décembre 2026), raccourcis.
const RAFT: WikiPage[] = [
  { index: 2, title: '2018 en jeu vidéo', description: 'événements liés au jeu vidéo en 2018', extract: "Cet article présente les faits marquants de l'année 2018 concernant le jeu vidéo." },
  { index: 1, title: 'Raft (jeu vidéo)', description: 'jeu vidéo de 2018', extract: 'Raft est un jeu vidéo de type survie.' },
  { index: 3, title: "Marvel's Spider-Man 2", description: 'jeu vidéo de 2023', extract: "Marvel's Spider-Man 2 est un jeu d'action-aventure." }
]

describe('pickArticle', () => {
  it("prend l'article du jeu, même suivi d'une précision entre parenthèses", () => {
    expect(pickArticle('Raft', RAFT)?.title).toBe('Raft (jeu vidéo)')
    expect(pickArticle('R.E.P.O.', [
      { index: 1, title: 'R.E.P.O.', description: 'jeu vidéo de 2025' },
      { index: 2, title: 'N.O.R.E.', description: 'rappeur américain' }
    ])?.title).toBe('R.E.P.O.')
  })
  it("accepte l'article du jeu d'origine pour une édition (« Deluxe », « Remastered »…)", () => {
    expect(pickArticle('Mario Kart 8 Deluxe', [
      { index: 1, title: 'Mario Kart 8', description: 'jeu vidéo de 2014' },
      { index: 2, title: 'Mario Kart', description: 'série de jeux vidéo' }
    ])?.title).toBe('Mario Kart 8')
    expect(pickArticle('Horizon Zero Dawn™ Remastered', [{ index: 1, title: 'Horizon Zero Dawn', description: 'jeu vidéo de 2017' }])?.title).toBe('Horizon Zero Dawn')
  })
  it("refuse une suite, une série, un personnage ou un nom seulement proche", () => {
    expect(pickArticle('Outlast 2', [{ index: 1, title: 'Outlast (jeu vidéo)', description: 'jeu vidéo indépendant de 2013' }])).toBeNull()
    expect(pickArticle('Mario Kart', [{ index: 1, title: 'Mario Kart', description: 'série de jeux vidéo' }])).toBeNull()
    expect(pickArticle('Steve', [{ index: 1, title: 'Steve (Minecraft)', extract: 'Steve est un personnage joueur de Minecraft, un jeu sandbox.' }])).toBeNull()
    expect(pickArticle('Hollow Knight: Silksong', [{ index: 1, title: 'Hollow Knight', description: 'jeu vidéo de 2017' }])).toBeNull()
  })
})

describe('mise en forme', () => {
  it('retire les noms japonais entre parenthèses et sépare les paragraphes', () => {
    expect(cleanExtract('Mario Kart 8 (マリオカート8, Mario Kāto Eito) est un jeu vidéo de course.\nIl sort en 2014 .')).toBe(
      'Mario Kart 8 est un jeu vidéo de course.\n\nIl sort en 2014.'
    )
  })
  it("garde le premier paragraphe comme accroche, réduit à ses premières phrases s'il est long", () => {
    expect(leadOf('Court.\n\nSuite.')).toBe('Court.')
    const long = 'R.E.P.O. (The Retrieve, Extract and Profit Operation) est un jeu vidéo coopératif. ' + 'Phrase de remplissage assez longue pour dépasser. '.repeat(8)
    expect(leadOf(long, 120)).toBe('R.E.P.O. (The Retrieve, Extract and Profit Operation) est un jeu vidéo coopératif.')
  })
})

describe('wikipediaFr', () => {
  const fetch = vi.mocked(debugFetch)
  beforeEach(() => fetch.mockReset())

  it("renvoie l'introduction de l'article en une seule requête", async () => {
    const extract = 'Raft est un jeu vidéo de type survie développé par Redbeet Interactive.\nLe joueur dérive sur un radeau au milieu de l’océan.'
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ query: { pages: [{ index: 1, title: 'Raft (jeu vidéo)', description: 'jeu vidéo de 2018', extract, fullurl: 'https://fr.wikipedia.org/wiki/Raft_(jeu_vid%C3%A9o)' }] } })))
    const t = await wikipediaFr('Raft')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(String(fetch.mock.calls[0][0])).toContain('fr.wikipedia.org/w/api.php')
    expect(decodeURIComponent(String(fetch.mock.calls[0][0]).replace(/\+/g, ' '))).toContain('gsrsearch=Raft jeu vidéo')
    expect(t).toEqual({
      summary: 'Raft est un jeu vidéo de type survie développé par Redbeet Interactive.',
      description: 'Raft est un jeu vidéo de type survie développé par Redbeet Interactive.\n\nLe joueur dérive sur un radeau au milieu de l’océan.',
      url: 'https://fr.wikipedia.org/wiki/Raft_(jeu_vid%C3%A9o)'
    })
  })
  it('renvoie null sans article, et signale Wikipédia indisponible pour réessayer plus tard', async () => {
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ query: { pages: [{ index: 1, title: 'Autre chose', description: 'film' }] } })))
    expect(await wikipediaFr('Jeu inconnu')).toBeNull()
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({})))
    expect(await wikipediaFr('Jeu inconnu')).toBeNull()
    fetch.mockResolvedValueOnce(new Response('Too many requests', { status: 429 }))
    await expect(wikipediaFr('Raft')).rejects.toBeInstanceOf(WikipediaUnavailable)
    fetch.mockRejectedValueOnce(new Error('réseau coupé'))
    await expect(wikipediaFr('Raft')).rejects.toBeInstanceOf(WikipediaUnavailable)
  })
})

describe('withFrench', () => {
  const t = { summary: 'Résumé.', description: 'Résumé.\n\nSuite.', url: 'https://fr.wikipedia.org/wiki/X' }
  it("remplace la présentation anglaise et ne relira plus celle de Steam", () => {
    const f = withFrench(fiche({ summary: LETHAL_EN, description: LETHAL_EN, descriptionHtml: `<p>${LETHAL_EN}</p>` }), t, 42)
    expect(f).toMatchObject({ summary: 'Résumé.', description: 'Résumé.\n\nSuite.', descriptionSource: 'wikipedia', descriptionUrl: t.url, frenchCheckedAt: 42 })
    expect(f.descriptionHtml).toBeUndefined()
  })
  it('garde un résumé déjà en français', () => {
    expect(withFrench(fiche({ summary: CELESTE_FR }), t).summary).toBe(CELESTE_FR)
  })
})
