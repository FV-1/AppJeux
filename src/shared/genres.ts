// Genres en français pour tous les jeux : Steam les donne déjà en français, IGDB en anglais. Les
// mentions qui ne sont pas des genres (accès anticipé, gratuit) sont retirées des filtres et étiquettes.

const IGDB_GENRES: Record<string, string> = {
  Adventure: 'Aventure',
  Indie: 'Indépendant',
  Simulator: 'Simulation',
  Strategy: 'Stratégie',
  'Real Time Strategy (RTS)': 'Stratégie',
  'Turn-based strategy (TBS)': 'Stratégie',
  'Role-playing (RPG)': 'RPG',
  Racing: 'Course automobile',
  Sport: 'Sport',
  Shooter: 'Tir',
  Platform: 'Plateformes',
  Puzzle: 'Réflexion',
  Fighting: 'Combat',
  Music: 'Musique',
  Tactical: 'Tactique',
  "Hack and slash/Beat 'em up": 'Beat them all',
  'Point-and-click': 'Point & click',
  'Visual Novel': 'Visual novel',
  'Card & Board Game': 'Cartes et plateau',
  'Quiz/Trivia': 'Quiz',
  Pinball: 'Flipper',
  Arcade: 'Arcade',
  MOBA: 'MOBA'
}

/** Façons de jouer, d'après les fonctionnalités Steam (« Solo », « JcJ en ligne », « Coop en ligne »…). */
export const PLAY_MODES = ['Solo', 'Multijoueur', 'Coop'] as const

export function playModes(categories: string[] | undefined): string[] {
  const c = (categories ?? []).map((x) => x.toLowerCase())
  return PLAY_MODES.filter((m) =>
    m === 'Solo' ? c.some((x) => x === 'solo' || x === 'single-player') : m === 'Coop' ? c.some((x) => /coop|co-op/.test(x)) : c.some((x) => /multijoueur|multi-player|multiplayer|jcj|pvp|mmo/.test(x))
  )
}

// Steam range aussi parmi les genres des avertissements de contenu (Violence, Gore…) : ce ne sont pas des genres.
const NOT_GENRES = new Set(['accès anticipé', 'early access', 'gratuit', 'free to play', 'free-to-play', 'violence', 'violent', 'gore', 'nudité', 'nudity', 'contenu sexuel', 'sexual content'])

/** Genres traduits, sans doublon ni mention qui n'est pas un genre. */
export function normalizeGenres(genres: string[] | undefined): string[] {
  const out = new Set<string>()
  for (const g of genres ?? []) {
    const name = IGDB_GENRES[g] ?? g
    if (!NOT_GENRES.has(name.toLowerCase())) out.add(name)
  }
  return [...out]
}
