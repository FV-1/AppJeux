// Jeux à finir et durée restante (d'après les durées IGDB).
import type { Game } from '@shared/types'
import { playtime } from './format'

/** Temps restant estimé pour finir le jeu (secondes), si sa durée moyenne est connue. */
export function remaining(g: Game): number | undefined {
  const total = g.timeToBeat?.normally ?? g.timeToBeat?.hastily
  return total ? Math.max(0, total - g.playtimeSec) : undefined
}

/** Jeux commencés et pas terminés, plus ceux d'une collection « À finir » ; les plus proches de la fin d'abord. */
export function toFinish(games: Game[], collections: { id: string; name: string }[]): Game[] {
  const finishIds = new Set(collections.filter((c) => /finir/i.test(c.name)).map((c) => c.id))
  return games
    .filter((g) => !g.missing && !g.finished && (g.playtimeSec > 0 || g.collectionIds?.some((id) => finishIds.has(id))))
    .sort((a, b) => (remaining(a) ?? Infinity) - (remaining(b) ?? Infinity) || (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
}

export function remainingText(g: Game): string {
  const r = remaining(g)
  if (r == null) return g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Pas commencé'
  if (r === 0) return 'Durée moyenne atteinte'
  if (r < 1800) return 'Presque fini'
  return `Encore ≈ ${playtime(r)}`
}
