// Gestion de l'espace disque : une mosaïque où chaque jeu a une case à la taille de son Poids ; on choisit ceux
// dont on se sépare, et l'espace récupéré s'affiche avant de désinstaller.
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { coverSrcSet } from '@shared/thumbs'
import type { Game } from '@shared/types'
import { useApp } from '../lib/app'
import { ago, displayName, hue, size } from '../lib/format'
import { useHardware } from '../components/FicheParts'
import { Icon } from '../components/Icon'
import { mosaic } from '../lib/mosaic'
import { visual } from '../lib/visual'
import { uninstallGame, uninstallPrompt } from '../lib/uninstall'
import { confirmAction } from '../components/Dialog'

type Filter = 'all' | 'never' | 'played'
const FILTERS: [Filter, string][] = [
  ['all', 'Tous'],
  ['never', 'Jamais lancés'],
  ['played', 'Déjà joués']
]
const GAP = 6

const driveOf = (g: Game) => g.folder.slice(0, 2).toUpperCase()
const bytes = (list: Game[]) => list.reduce((n, g) => n + (g.sizeBytes ?? 0), 0)
const lastPlay = (g: Game) => (g.lastPlayedAt ? `Joué ${ago(g.lastPlayedAt).toLowerCase()}` : 'Jamais lancé')

export function Storage() {
  const { state, go, run, toast } = useApp()
  const hw = useHardware(true)
  const [filter, setFilter] = useState<Filter>('all')
  const [sel, setSel] = useState<string[]>([])
  /** Désinstallation de plusieurs jeux en cours : un désinstalleur à la fois, le suivant attend un clic. */
  const [chain, setChain] = useState(false)
  const games = useMemo(() => state.games.filter((g) => !g.missing), [state.games])
  const list = useMemo(() => games.filter((g) => filter === 'all' || (filter === 'never') === !g.lastPlayedAt), [games, filter])

  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1200)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => el.clientWidth && setWidth(el.clientWidth)
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const height = Math.round(Math.min(720, Math.max(480, width * 0.5)))
  const tiles = useMemo(() => mosaic(list, (g) => g.sizeBytes ?? 0, width, height + GAP), [list, width, height])

  // Dans l'ordre des clics ; un jeu parti de la Bibliothèque sort de lui-même du choix.
  const picked = sel.map((id) => games.find((g) => g.id === id)).filter((g): g is Game => !!g)
  // Un Jeu émulé ne se désinstalle pas : AppJeux ne supprime jamais son fichier.
  const removable = picked.filter((g) => !g.emulation)
  const emulated = picked.length - removable.length
  const toggle = (id: string) => {
    setChain(false)
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }
  const clear = () => {
    setSel([])
    setChain(false)
  }

  const uninstall = async () => {
    const [g, ...rest] = removable
    if (!g) return
    if (!chain) {
      const ok = await confirmAction(
        rest.length
          ? {
              title: 'Désinstaller',
              message: `Désinstaller ${removable.length} jeux ?`,
              detail: `${removable.map(displayName).join(', ')}. ${size(bytes(removable))} libérés. Les désinstalleurs s'ouvrent l'un après l'autre, à ton rythme.`,
              confirm: 'Désinstaller',
              tone: 'danger'
            }
          : { ...uninstallPrompt(g), confirm: 'Désinstaller', tone: 'danger' }
      )
      if (!ok) return
    }
    const r = await run(uninstallGame(g))
    if (!r) return
    toast(r.text, r.error)
    setSel((s) => s.filter((id) => id !== g.id))
    setChain(rest.length > 0)
  }

  const one = picked.length === 1 ? picked[0] : undefined
  const text = !picked.length
    ? 'Clique sur les jeux dont tu veux te séparer.'
    : chain
      ? `Termine la désinstallation en cours, puis passe à ${displayName(removable[0])}.`
      : [removable.length && `${removable.length > 1 ? `${removable.length} jeux choisis` : displayName(removable[0])}, ${size(bytes(removable))} à récupérer`, emulated && `${emulated} jeu${emulated > 1 ? 'x' : ''} émulé${emulated > 1 ? 's' : ''} à supprimer à la main`]
          .filter(Boolean)
          .join(' · ')

  return (
    <div className="page storage-page">
      <div className="page-head">
        <div>
          <h1>Espace disque</h1>
          <div className="sub">
            {games.length} jeu{games.length > 1 ? 'x' : ''} installé{games.length > 1 ? 's' : ''}, {size(bytes(games))}
          </div>
        </div>
      </div>

      {hw && (
        <div className="disk-cards">
          {hw.disks.map((d) => {
            const on = (l: Game[]) => bytes(l.filter((g) => driveOf(g) === d.mount.toUpperCase())) / 1024 ** 3
            const used = d.totalGb - d.freeGb
            const mine = Math.min(used, on(games))
            const freed = Math.min(mine, on(removable))
            const part = (n: number) => ({ width: `${(n / Math.max(1, d.totalGb)) * 100}%` })
            return (
              <div key={d.mount} className="disk-card">
                <div className="row between">
                  <b>
                    Disque {d.mount}
                    {d.ssd === true ? ' · SSD' : d.ssd === false ? ' · HDD' : ''}
                  </b>
                  <span className={'disk-free' + (d.freeGb + freed < d.totalGb * 0.1 ? ' bad-text' : '')}>
                    <b>{Math.round(d.freeGb + freed)} Go</b> libres sur {d.totalGb} Go
                  </span>
                </div>
                <div className="disk-bar">
                  <i className="games" style={part(mine - freed)} />
                  <i className="freed" style={part(freed)} />
                  <i className="other" style={part(used - mine)} />
                </div>
                <div className="disk-legend">
                  <span className="legend-dot games">Jeux {Math.round(mine)} Go</span>
                  <span className="legend-dot other">Autres fichiers {Math.round(used - mine)} Go</span>
                  {freed > 0 && <span className="legend-dot freed">À récupérer {Math.round(freed)} Go</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="row between wrap">
        <span className="muted">Plus un jeu prend de place, plus sa case est grande.</span>
        <div className="seg" role="group" aria-label="Filtres">
          {FILTERS.map(([k, label]) => (
            <button key={k} className={'seg-tab' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div ref={box} className="mosaic" style={{ height: list.length ? height : undefined }}>
        {tiles.map(({ item: g, x, y, w, h }) => {
          const on = sel.includes(g.id)
          const cover = visual(g, 'cover')
          const name = displayName(g)
          const labelled = (w > 96 && h > 96) || !cover
          const big = w > 170 && h > 170
          const about = `${name}, ${size(g.sizeBytes)}, ${lastPlay(g).toLowerCase()}`
          return (
            <button
              key={g.id}
              className={'mosaic-tile' + (on ? ' on' : '') + (big ? ' big' : '')}
              style={{ left: `${(x / width) * 100}%`, top: y, width: `calc(${(w / width) * 100}% - ${GAP}px)`, height: h - GAP, ['--h' as string]: hue(name) }}
              aria-pressed={on}
              aria-label={about}
              title={about}
              onClick={() => toggle(g.id)}
            >
              {cover && <img src={cover} srcSet={coverSrcSet(cover)} sizes={`${Math.ceil(Math.max(w, (h * 2) / 3))}px`} alt="" decoding="async" draggable={false} />}
              {labelled && (
                <span className="mosaic-label">
                  <b>{size(g.sizeBytes)}</b>
                  <span>{name}</span>
                  {big && <small>{lastPlay(g)}</small>}
                </span>
              )}
              {on && (
                <span className="mosaic-check">
                  <Icon name="check" size={16} />
                </span>
              )}
            </button>
          )
        })}
        {!list.length && (
          <div className="empty">
            <strong>Aucun jeu dans cette catégorie</strong>
          </div>
        )}
      </div>

      {games.length > 0 && (
        <div className="storage-bar" role="status">
          <span className="grow">{text}</span>
          {picked.length > 0 && (
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn btn-ghost" onClick={clear}>
                {chain ? 'Arrêter là' : 'Annuler'}
              </button>
              {one && !chain && (
                <>
                  <button className="btn" onClick={() => go({ page: 'game', id: one.id })}>
                    Voir la fiche
                  </button>
                  <button className="btn" onClick={() => run(window.api.openFolder(one.folder))}>
                    <Icon name="folder" size={16} /> Dossier
                  </button>
                </>
              )}
              {removable.length > 0 && (
                <button className="btn btn-danger" onClick={() => void uninstall()}>
                  <Icon name="trash" size={16} /> {chain ? 'Désinstaller le suivant' : 'Désinstaller'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
