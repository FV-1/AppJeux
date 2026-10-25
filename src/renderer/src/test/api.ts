import { vi } from 'vitest'

/**
 * Api factice : chaque appel non fourni renvoie une promesse vide (une liste vide pour LISTS), chaque abonnement (on…) une fonction de
 * désabonnement. Les appels restent observables : `api.updateSettings.mock.calls`…
 */
/** Appels qui renvoient une liste : vide par défaut. */
const LISTS = ['downloadList', 'downloadSources', 'audioOutputs', 'gameTrailers', 'search']

export function fakeApi(overrides: Record<string, unknown> = {}) {
  const made: Record<string, ReturnType<typeof vi.fn>> = {}
  const api = new Proxy(made, {
    get: (target, name: string) =>
      (target[name] ??= vi.fn(
        name in overrides ? (overrides[name] as (...a: unknown[]) => unknown) : name.startsWith('on') ? () => () => undefined : LISTS.includes(name) ? async () => [] : async () => undefined
      ))
  })
  ;(window as unknown as { api: unknown }).api = api
  return api as Record<string, ReturnType<typeof vi.fn>>
}
