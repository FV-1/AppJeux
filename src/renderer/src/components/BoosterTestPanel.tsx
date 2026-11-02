// Mode test des cartes (activé dans Debug) : Boosters illimités, d'un jeu ou généraux, avec une dernière carte
// forcée pour revoir chaque effet. Par défaut, rien n'est ajouté à la collection.
import { useState } from 'react'
import { RARITIES, RARITY_NAMES, type Rarity, type SeriesSummary, type TestPackOptions } from '@shared/cards'
import { useApp } from '../lib/app'

type Force = '' | Rarity | 'holo' | 'legendary-holo'

const FORCES: [Force, string][] = [
  ['', 'Tirage normal'],
  ...RARITIES.slice(1).map((r): [Force, string] => [r, `Dernière carte ${RARITY_NAMES[r].toLowerCase()}`]),
  ['holo', 'Dernière carte holo'],
  ['legendary-holo', 'Légendaire holo']
]

export function BoosterTestPanel({ series, onOpen }: { series: SeriesSummary[]; onOpen(options: TestPackOptions, label: string): void }) {
  const { run } = useApp()
  const [gameId, setGameId] = useState('')
  const [force, setForce] = useState<Force>('')
  const [keep, setKeep] = useState(false)
  const playable = series.filter((s) => !s.archived)
  const open = () => {
    const options: TestPackOptions = {
      ...(gameId ? { gameId } : {}),
      ...(force === 'holo' ? { holo: true } : force === 'legendary-holo' ? { rarity: 'legendary', holo: true } : force ? { rarity: force } : {}),
      keep
    }
    onOpen(options, `Test · ${gameId ? (playable.find((s) => s.gameId === gameId)?.title ?? 'Booster du jeu') : 'Booster général'}`)
  }
  return (
    <section className="cards-test" aria-label="Boosters de test">
      <span className="cards-test-tag">MODE TEST</span>
      <select className="input" aria-label="Booster" value={gameId} onChange={(e) => setGameId(e.target.value)}>
        <option value="">Booster général</option>
        {playable.map((s) => (
          <option key={s.gameId} value={s.gameId}>
            {s.title} ({s.total} cartes)
          </option>
        ))}
      </select>
      <select className="input" aria-label="Dernière carte" value={force} onChange={(e) => setForce(e.target.value as Force)}>
        {FORCES.map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      <label className="cards-test-keep">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Garder les cartes
      </label>
      <button className="btn btn-primary btn-sm" onClick={open}>
        Ouvrir un booster de test
      </button>
      <button className="btn btn-sm btn-ghost" title="Désactiver le mode test" onClick={() => run(window.api.updateSettings({ cardsTestMode: false }))}>
        Quitter le mode test
      </button>
    </section>
  )
}
