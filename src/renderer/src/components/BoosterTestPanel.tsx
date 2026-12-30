// Mode test des cartes (activé dans Debug) : Boosters illimités, d'un jeu ou généraux, avec une dernière carte
// forcée pour revoir chaque effet. Par défaut, rien n'est ajouté à la collection. « + 1 booster » en ajoute un
// vrai aux Boosters à ouvrir, pour essayer le compteur.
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
  const { run, toast } = useApp()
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
    onOpen(options, `Test · ${name}`)
  }
  const name = gameId ? (playable.find((s) => s.gameId === gameId)?.title ?? 'Booster du jeu') : 'Booster général'
  const add = () => void run(window.api.cardsDebug('add', gameId)).then(() => toast(gameId ? `Booster de ${name} ajouté` : 'Booster général ajouté'))
  return (
    <section className="cards-test" aria-label="Boosters de test">
      <header className="cards-test-head">
        <span className="cards-test-tag">MODE TEST</span>
        <p>Boosters illimités pour revoir les effets. Rien ne rejoint ta collection, sauf si tu gardes les cartes.</p>
        <button className="btn btn-sm btn-ghost" onClick={() => run(window.api.updateSettings({ cardsTestMode: false }))}>
          Quitter le mode test
        </button>
      </header>
      <div className="cards-test-body">
        <label className="cards-test-field">
          <span>Booster</span>
          <select className="input" value={gameId} onChange={(e) => setGameId(e.target.value)}>
            <option value="">Booster général</option>
            {playable.map((s) => (
              <option key={s.gameId} value={s.gameId}>
                {s.title} ({s.total} cartes)
              </option>
            ))}
          </select>
        </label>
        <label className="cards-test-field">
          <span>Dernière carte</span>
          <select className="input" value={force} onChange={(e) => setForce(e.target.value as Force)}>
            {FORCES.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="cards-test-keep">
          <input type="checkbox" className="toggle" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Garder les cartes
        </label>
        <div className="cards-test-actions">
          <button className="btn btn-sm" title="Ajoute un vrai booster de ce choix à tes boosters à ouvrir" onClick={add}>
            + 1 booster
          </button>
          <button className="btn btn-primary btn-sm" onClick={open}>
            Ouvrir un booster de test
          </button>
        </div>
      </div>
    </section>
  )
}
