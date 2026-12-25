// Jeux à finir et durée restante (d'après les durées IGDB).
import { statusOf, type Game } from '@shared/types'
import { normalizeGenres } from '@shared/genres'
import { playtime } from './format'

/**
 * Jeu sans fin : multijoueur en ligne sans mode solo ni écran partagé (Fall Guys, Valorant), ou massivement
 * multijoueur. Une durée « pour le finir » n'a pas de sens pour lui.
 */
export function isEndless(g: Game): boolean {
  if (normalizeGenres(g.fiche?.genres).includes('Massivement multijoueur')) return true
  const modes = g.fiche?.modes
  if (!modes?.length) return false
  return modes.includes('Multijoueur') && !modes.includes('Solo') && !modes.includes('Écran partagé')
}

/** Durée moyenne pour finir le jeu (secondes), si elle est connue et a un sens pour ce jeu. */
export function finishTotal(g: Game): number | undefined {
  if (isEndless(g)) return undefined
  return g.timeToBeat?.normally ?? g.timeToBeat?.hastily
}

/** Temps restant estimé pour finir le jeu (secondes), si sa durée moyenne est connue. */
export function remaining(g: Game): number | undefined {
  const total = finishTotal(g)
  return total ? Math.max(0, total - g.playtimeSec) : undefined
}

/**
 * Jeux en cours (commencés ou marqués « En cours »), plus ceux d'une collection « À finir » ; ni terminés, ni
 * en pause, ni abandonnés, ni sans fin. Les plus proches de la fin d'abord.
 */
export function toFinish(games: Game[], collections: { id: string; name: string }[]): Game[] {
  const finishIds = new Set(collections.filter((c) => /finir/i.test(c.name)).map((c) => c.id))
  return games
    .filter((g) => {
      if (g.missing) return false
      const s = statusOf(g)
      if (s === 'finished' || s === 'completed' || s === 'dropped' || s === 'paused') return false
      const listed = g.collectionIds?.some((id) => finishIds.has(id))
      return listed || (s === 'playing' && !isEndless(g))
    })
    .sort((a, b) => (remaining(a) ?? Infinity) - (remaining(b) ?? Infinity) || (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
}

const ASK_AFTER = 30 * 86_400_000

/**
 * Jeu « En cours » auquel on n'a plus touché depuis un mois : l'Accueil demande s'il est terminé ou en pause. Pas pour
 * un jeu sans fin ni un simple essai (moins d'une demi-heure). Le dernier joué d'abord : c'est celui dont on se souvient.
 */
export function statusToAsk(games: Game[], runningId?: string, now = Date.now()): Game | undefined {
  return games
    .filter((g) => !g.missing && g.id !== runningId && statusOf(g) === 'playing' && !isEndless(g) && g.playtimeSec >= 1800)
    .filter((g) => g.lastPlayedAt && now - Math.max(g.lastPlayedAt, g.statusAskedAt ?? 0) > ASK_AFTER)
    .sort((a, b) => b.lastPlayedAt! - a.lastPlayedAt!)[0]
}

export function remainingText(g: Game): string {
  const r = remaining(g)
  if (r == null) return g.playtimeSec ? `${playtime(g.playtimeSec)} de jeu` : 'Pas commencé'
  if (r === 0) return 'Durée moyenne atteinte'
  if (r < 1800) return 'Presque fini'
  return `Encore ≈ ${playtime(r)}`
}
