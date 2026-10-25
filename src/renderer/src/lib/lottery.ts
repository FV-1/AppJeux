// Tirages proposés par la loterie des jeux de la Bibliothèque (Bibliothèque, Accueil, mode manette).
import { PLATFORM_NAMES, statusOf, type Game } from '@shared/types'
import type { LotteryEntry, LotteryPool } from '../components/Lottery'
import { displayName, playtime } from './format'
import { heroOf, visual } from './visual'

const lotteryEntry = (g: Game): LotteryEntry => ({
  id: g.id,
  title: displayName(g),
  cover: visual(g, 'cover'),
  fallback: heroOf(g),
  meta: [g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Jamais joué', g.platform ? PLATFORM_NAMES[g.platform] : undefined].filter(Boolean).join(' · ')
})

/** Tirages proposés : la vue affichée, puis des raccourcis par statut et les favoris. Les Jeux introuvables en sont exclus. */
export function lotteryPools(shown: Game[], all: Game[], shownLabel: string): LotteryPool[] {
  const ok = all.filter((g) => !g.missing)
  return [
    { key: 'shown', label: shownLabel, entries: shown.filter((g) => !g.missing).map(lotteryEntry) },
    { key: 'never', label: 'À jouer', entries: ok.filter((g) => statusOf(g) === 'todo').map(lotteryEntry) },
    { key: 'started', label: 'En cours', entries: ok.filter((g) => statusOf(g) === 'playing').map(lotteryEntry) },
    { key: 'fav', label: 'Favoris', entries: ok.filter((g) => g.favorite).map(lotteryEntry) }
  ]
}
