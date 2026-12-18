// Visuels animés (SteamGridDB) : décoder une image animée en continu coûte cher, et une même jaquette
// s'affiche à beaucoup d'endroits. On montre donc partout un aperçu fixe (première image, allégée),
// et l'animation seulement là où on la regarde : survol, sélection, bannière de la Fiche.
import { useEffect, useState } from 'react'
import type { Game, VisualKind } from '@shared/types'

/** Largeur de l'aperçu fixe : assez pour l'affichage le plus grand où il sert. */
const POSTER_WIDTH: Record<VisualKind, number> = { cover: 420, hero: 1280, logo: 640 }

const pending = new Set<string>()

async function makePoster(gameId: string, kind: VisualKind, src: string): Promise<void> {
  const key = `${gameId}:${kind}:${src}`
  if (pending.has(key)) return
  pending.add(key)
  try {
    const blob = await (await fetch(src)).blob()
    const frame = await createImageBitmap(blob) // première image de l'animation
    const w = Math.min(POSTER_WIDTH[kind], frame.width)
    const h = Math.round((frame.height * w) / frame.width)
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.drawImage(frame, 0, 0, w, h)
    frame.close()
    const out = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 })
    await window.api.savePoster(gameId, kind, new Uint8Array(await out.arrayBuffer()))
  } catch (err) {
    console.warn('Aperçu fixe impossible', err)
  }
}

/**
 * Adresse d'un visuel à afficher : l'original s'il doit bouger (`animate`) ou s'il n'est pas animé,
 * sinon son aperçu fixe (fabriqué une fois, à la première demande).
 */
export function visual(g: Game, kind: VisualKind, animate = false): string | undefined {
  const src = g.fiche?.[kind]
  if (!src || animate || !g.fiche?.animated?.[kind]) return src
  const poster = g.fiche.posters?.[kind]
  if (poster) return poster
  void makePoster(g.id, kind, src)
  return src
}

/** Bannière (ou à défaut jaquette), fixe ou animée. */
export const heroOf = (g: Game, animate = false) => visual(g, 'hero', animate) ?? visual(g, 'cover', animate)

/* ---------------- Clarté des images ---------------- */

export type Light = { light: number; dark: number } | null
const lights = new Map<string, Light>()
const lightsPending = new Map<string, Promise<void>>()

function measure(urls: string[]): Promise<void> {
  const todo = urls.filter((u) => !lights.has(u) && !lightsPending.has(u))
  if (todo.length) {
    // Erreur, même immédiate (appel absent) : les images sont traitées comme illisibles, sans casser l'affichage.
    const p = Promise.resolve()
      .then(() => window.api.imageLight(todo))
      .then(
        (r) => todo.forEach((u, i) => lights.set(u, r?.[i] ?? null)),
        () => todo.forEach((u) => lights.set(u, null))
      )
      .finally(() => todo.forEach((u) => lightsPending.delete(u)))
    todo.forEach((u) => lightsPending.set(u, p))
  }
  return Promise.all(urls.map((u) => lightsPending.get(u))).then(() => undefined)
}

/**
 * Clarté de quelques images, mesurée une fois par le processus principal et gardée pendant la session :
 * `undefined` tant que la mesure n'est pas revenue, `null` si l'image n'a pas pu être lue.
 */
export function useLights(urls: (string | undefined)[]): (Light | undefined)[] {
  const list = urls.filter((u): u is string => !!u)
  const key = list.join('\n')
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!key) return
    let alive = true
    const wanted = key.split('\n')
    if (wanted.every((u) => lights.has(u))) return
    void measure(wanted).then(() => alive && redraw((n) => n + 1))
    return () => {
      alive = false
    }
  }, [key])
  return urls.map((u) => (u ? lights.get(u) : null))
}

/** Logo à éclairer d'un halo : plus d'un tiers de ses pixels visibles sont sombres (invisibles sur une bannière sombre). */
export const isDarkLogo = (l: Light | undefined) => !!l && l.dark > 0.33

/** Visuel presque noir : on lui préfère une capture nettement plus claire quand il y en a une. */
const DARK_VISUAL = 0.25

/**
 * Bannière d'un jeu pour une petite carte (« Joués récemment ») : si elle est presque noire, la plus claire de ses
 * premières captures. `undefined` tant que le choix n'est pas fait (pour ne pas changer d'image sous les yeux).
 */
export function useBrightHero(g: Game): string | undefined {
  const hero = heroOf(g)
  const shots = (g.fiche?.screenshots ?? []).filter((s) => s !== hero).slice(0, 3)
  const [h] = useLights([hero])
  const dark = !!h && h.light < DARK_VISUAL && shots.length > 0
  const shotLights = useLights(dark ? shots : [])
  if (!hero) return undefined
  if (h === undefined) return undefined
  if (!dark) return hero
  if (shotLights.some((l) => l === undefined)) return undefined
  let best = hero
  let bestLight = h!.light
  shots.forEach((s, i) => {
    const l = shotLights[i]
    if (l && l.light > bestLight + 0.08) {
      best = s
      bestLight = l.light
    }
  })
  return best
}

/* Un visuel animé pèse souvent plusieurs dizaines de Mo. Affiché pendant qu'il arrive, il est relu en entier à chaque
   morceau reçu : l'interface gèle par à-coups, et tout est perdu si la souris ou la sélection repart avant la fin.
   On le charge donc à part, sans l'afficher, et on ne le montre qu'une fois complet. Le chargement va jusqu'au bout
   même si on ne le regarde plus, et les derniers visuels chargés restent en mémoire pour réapparaître aussitôt. */
const loaded = new Map<string, HTMLImageElement>()
const loading = new Map<string, Promise<void>>()
const KEEP_LOADED = 6

function preload(src: string): Promise<void> {
  let p = loading.get(src)
  if (!p) {
    const img = new Image()
    img.decoding = 'async'
    p = new Promise<void>((resolve) => {
      img.onload = () => {
        loaded.set(src, img)
        if (loaded.size > KEEP_LOADED) loaded.delete(loaded.keys().next().value!)
        resolve()
      }
      img.onerror = () => resolve()
    }).finally(() => loading.delete(src))
    loading.set(src, p)
    img.src = src
  }
  return p
}

/**
 * Comme `visual`, pour un composant : l'aperçu fixe tant que le visuel animé demandé (`animate`) n'est pas chargé
 * en entier à part, puis l'animation.
 */
export function useVisual(g: Game | undefined, kind: VisualKind, animate: boolean): string | undefined {
  const still = g ? visual(g, kind) : undefined
  const moving = g && animate ? visual(g, kind, true) : undefined
  const wanted = moving && moving !== still ? moving : undefined
  const [, setLoaded] = useState(0)
  useEffect(() => {
    if (!wanted || loaded.has(wanted)) return
    let alive = true
    void preload(wanted).then(() => alive && setLoaded((n) => n + 1))
    return () => {
      alive = false
    }
  }, [wanted])
  return wanted && loaded.has(wanted) ? wanted : still
}

/** Comme `heroOf`, pour un composant : bannière (ou à défaut jaquette), animée seulement une fois chargée. */
export function useHero(g: Game | undefined, animate: boolean): string | undefined {
  return useVisual(g, g && visual(g, 'hero') ? 'hero' : 'cover', animate)
}

/**
 * Valeur qui ne change qu'après être restée stable `ms` millisecondes : pendant une navigation rapide,
 * on n'anime (donc ne charge) pas chaque jaquette survolée, seulement celle où l'on s'arrête.
 */
export function useSettled<T>(value: T, ms = 800): T | undefined {
  const [settled, setSettled] = useState<T>()
  useEffect(() => {
    setSettled(undefined)
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return settled
}
