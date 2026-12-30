// Ouverture d'un Booster : le paquet tremble puis éclate, les cartes forment un tas. La carte du dessus se
// retourne (rayons, étincelles et secousse selon la rareté) ; on la balaie à gauche ou à droite pour passer à
// la suivante. Les plus rares viennent en dernier. Souris, doigt et clavier en mode bureau ; commandes du mode
// manette sinon.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { KIND_NAMES, PACK_REASONS, RARITIES, RARITY_NAMES, rarityOf, type DrawnCard, type Pack } from '@shared/cards'
import { useApp } from '../lib/app'
import { boosterSound, type BoosterSound } from '../lib/boosterSounds'
import { packTitle } from '../lib/cards'
import { rumble } from '../lib/gamepad'
import { useReducedMotion } from './Media'
import { TradingCard } from './TradingCard'

export interface BoosterCommand {
  key: 'primary' | 'all' | 'left' | 'right' | 'close'
  n: number
}

export interface BoosterOpeningProps {
  /** null : tirage en cours (le paquet attend). */
  result: { pack: Pack; cards: DrawnCard[] } | null
  /** Nom affiché sur le paquet avant le tirage. */
  label: string
  /** Booster en attente présenté (sa raison s'affiche avant le tirage). */
  pack?: Pack
  /** Change à chaque nouveau paquet : on repart du paquet fermé. */
  round?: number
  /** Tirage fait en déchirant le paquet ; sans lui, le paquet attend `result`. */
  onDraw?(): void
  /** Boosters encore en attente après celui-ci. */
  remaining: number
  /** Libellé du bouton « suivant » (Boosters de test : toujours un suivant, sans compte). */
  nextLabel?: string
  error?: string
  onNext(): void
  onClose(): void
  /** Mode manette : commandes à la place du clavier. */
  command?: BoosterCommand | null
  /** Mode manette : légende selon l'étape. */
  onStage?(stage: 'pack' | 'cards' | 'done'): void
}

type Stage = 'pack' | 'burst' | 'stack' | 'summary'

/** Tremblement puis éclat du paquet. */
const BURST_MS = 1100
/** Délai avant que la carte du dessus se retourne seule ; plus long (suspense) pour les plus rares. */
const FLIP_DELAY: Record<string, number> = { common: 350, rare: 450, epic: 750, legendary: 1300 }
const FLY_MS = 420
/** Distance de balayage qui jette la carte. */
const SWIPE_PX = 90
const SPARKS = 14

/** Rang d'une carte pour l'ordre de révélation : rareté, puis holo. */
const weight = (d: DrawnCard) => RARITIES.indexOf(rarityOf(d.card)) * 2 + (d.holo ? 1 : 0)

export function BoosterOpening({ result, label, pack, round, onDraw, remaining, nextLabel, error, onNext, onClose, command, onStage }: BoosterOpeningProps) {
  const canNext = remaining > 0 || !!nextLabel
  const reduced = useReducedMotion()
  const [stage, setStage] = useState<Stage>('pack')
  /** Carte du dessus du tas (indice dans `cards`). */
  const [top, setTop] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [drag, setDrag] = useState(0)
  const [flying, setFlying] = useState<{ i: number; dir: 1 | -1 } | null>(null)
  const [burstDone, setBurstDone] = useState(false)
  const ready = !!result || !!onDraw
  const paquet = round ?? result?.pack.id
  const dragFrom = useRef<{ x: number; moved: boolean } | null>(null)
  const pad = command !== undefined
  const { state } = useApp()
  const play = (kind: BoosterSound) => boosterSound(kind, state.settings.cardsSounds !== false)
  // Vibration de la manette : en mode manette seulement, si elle est activée.
  const shake = (ms: number, strength: number) => {
    if (pad && state.settings.padRumble !== false) void rumble(ms, strength * (state.settings.padRumbleStrength ?? 1))
  }
  // Les plus rares en dernier : le Booster finit sur sa meilleure carte.
  const cards = useMemo(() => (result?.cards ?? []).map((d, i) => ({ d, i })).sort((a, b) => weight(a.d) - weight(b.d) || a.i - b.i).map((x) => x.d), [result])
  const current = cards[top]
  const rarity = current ? rarityOf(current.card) : 'common'

  // Nouveau Booster : on repart du paquet fermé.
  useEffect(() => {
    setStage('pack')
    setTop(0)
    setFlipped(false)
    setFlying(null)
    setBurstDone(false)
  }, [paquet])

  // Paquet éclaté et cartes reçues : le tas apparaît. Un échec du tirage remet le paquet fermé.
  useEffect(() => {
    if (stage === 'burst' && burstDone && result) setStage('stack')
  }, [stage, burstDone, result])
  useEffect(() => {
    if (stage === 'burst' && error) setStage('pack')
  }, [stage, error])

  useEffect(() => onStage?.(stage === 'summary' ? 'done' : stage === 'stack' ? 'cards' : 'pack'), [stage, onStage])

  // Carte du dessus : elle se retourne seule après un instant (montée de tension avant une carte rare).
  useEffect(() => {
    if (stage !== 'stack' || flipped || !current) return
    if (rarity === 'epic' || rarity === 'legendary') play('charge')
    const t = setTimeout(() => setFlipped(true), reduced ? 0 : FLIP_DELAY[rarity])
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, top, flipped, current, rarity, reduced])

  // Carte retournée : son et vibration selon sa rareté.
  useEffect(() => {
    if (stage !== 'stack' || !flipped || !current) return
    play('flip')
    play(`reveal-${rarity}`)
    if (rarity === 'legendary') shake(700, 1)
    else if (rarity === 'epic') shake(280, 0.7)
    else if (current.holo) shake(180, 0.5)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, top, flipped])

  const tear = () => {
    if (!ready || stage !== 'pack') return
    if (!result) onDraw?.()
    setBurstDone(false)
    setStage('burst')
    play('tear')
    shake(250, 0.45)
    setTimeout(() => play('burst'), reduced ? 0 : BURST_MS * 0.55)
    setTimeout(() => setBurstDone(true), reduced ? 0 : BURST_MS)
  }

  /** Jette la carte du dessus (retournée) ; la dernière mène au récapitulatif. */
  const toss = (dir: 1 | -1) => {
    if (stage !== 'stack' || !current) return
    if (!flipped) return setFlipped(true)
    play('swipe')
    setDrag(0)
    setFlying({ i: top, dir })
    setTimeout(() => setFlying((f) => (f?.i === top ? null : f)), FLY_MS)
    if (top + 1 >= cards.length) setStage('summary')
    else {
      setTop(top + 1)
      setFlipped(false)
    }
  }

  const primary = () => {
    if (stage === 'pack') return tear()
    if (stage === 'stack') return toss(1)
    if (stage === 'summary') return canNext ? onNext() : onClose()
  }
  const skip = () => {
    if (stage === 'stack') setStage('summary')
  }

  const actions = useRef({ primary, toss, skip, onClose })
  actions.current = { primary, toss, skip, onClose }
  const lastCommand = useRef(0)
  useEffect(() => {
    if (!command || command.n === lastCommand.current) return
    lastCommand.current = command.n
    const a = actions.current
    if (command.key === 'primary') a.primary()
    else if (command.key === 'all') a.skip()
    else if (command.key === 'close') a.onClose()
    else a.toss(command.key === 'right' ? 1 : -1)
  }, [command])

  useEffect(() => {
    if (pad) return
    const onKey = (e: KeyboardEvent) => {
      const a = actions.current
      if (e.key === 'Escape') a.onClose()
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        e.preventDefault()
        a.primary()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        a.toss(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pad])

  /* ---------- Balayage (souris ou doigt) ---------- */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stage !== 'stack') return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragFrom.current = { x: e.clientX, moved: false }
  }
  const moveDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const from = dragFrom.current
    if (!from || !flipped) return
    const dx = e.clientX - from.x
    if (Math.abs(dx) > 6) from.moved = true
    setDrag(dx)
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    const from = dragFrom.current
    dragFrom.current = null
    if (!from) return
    const dx = e.clientX - from.x
    if (!from.moved) return primary()
    if (Math.abs(dx) >= SWIPE_PX) toss(dx > 0 ? 1 : -1)
    else setDrag(0)
  }

  const title = result ? packTitle(result.cards, result.pack) : label
  const fresh = cards.filter((c) => c.isNew).length
  const left = cards.length - top
  const revealed = stage === 'stack' && flipped && current
  return createPortal(
    <div className={'overlay booster' + (pad ? ' pad' : '') + (revealed ? ` lit r-${rarity}` : '') + (revealed && rarity === 'legendary' && !reduced ? ' quake' : '')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="booster-stage" role="dialog" aria-modal="true" aria-label={`Booster : ${title}`}>
        {(stage === 'pack' || stage === 'burst') && (
          <button
            type="button"
            className={'booster-pack' + (stage === 'burst' ? ' burst' : '') + (ready ? '' : ' waiting')}
            onClick={tear}
            disabled={!ready || stage === 'burst'}
            aria-label={ready ? 'Ouvrir le Booster' : 'Préparation du Booster'}
          >
            <span className="booster-pack-top" />
            <span className="booster-pack-body">
              <span className="booster-pack-brand">AppJeux · Cartes</span>
              <b>{title}</b>
              <small>{result ? PACK_REASONS[result.pack.reason] : error ? 'Booster indisponible' : pack ? PACK_REASONS[pack.reason] : ready ? ' ' : 'Préparation…'}</small>
              <span className="booster-pack-hint">{error ?? (ready ? (pad ? 'A pour ouvrir' : 'Clique pour ouvrir') : '')}</span>
            </span>
            {stage === 'burst' && <span className="booster-flash" aria-hidden="true" />}
          </button>
        )}

        {stage === 'stack' && current && (
          <>
            <p className="booster-counter">
              {top + 1} / {cards.length}
            </p>
            <div className="booster-pile">
              {revealed && (rarity === 'epic' || rarity === 'legendary' || current.holo) && <span className={`booster-rays r-${rarity}`} aria-hidden="true" />}
              {/* Cartes encore dessous, face cachée, légèrement décalées. */}
              {cards.slice(top + 1).map((d, j) => (
                <div key={top + 1 + j} className="booster-under" style={{ ['--k' as string]: Math.min(j + 1, 4), zIndex: 10 - j }}>
                  <TradingCard card={d.card} title={d.title} total={0} reveal hidden />
                </div>
              ))}
              <div
                key={top}
                className={'booster-top' + (drag ? ' dragging' : '') + (flipped ? '' : ' charging r-' + rarity)}
                style={{ transform: drag ? `translateX(${drag}px) rotate(${drag / 14}deg)` : undefined, zIndex: 20 }}
                onPointerDown={down}
                onPointerMove={moveDrag}
                onPointerUp={up}
                onPointerCancel={() => ((dragFrom.current = null), setDrag(0))}
              >
                <TradingCard card={current.card} title={current.title} total={0} reveal holo={current.holo} hidden={!flipped} isNew={current.isNew} className="booster-card" />
                {revealed && !reduced && (rarity !== 'common' || current.holo) && (
                  <span className={`booster-sparks r-${rarity}`} aria-hidden="true">
                    {Array.from({ length: SPARKS }, (_, i) => (
                      <i key={i} style={{ ['--a' as string]: `${(360 / SPARKS) * i}deg`, ['--d' as string]: `${(i % 4) * 60}ms` }} />
                    ))}
                  </span>
                )}
              </div>
              {flying && cards[flying.i] && (
                <div key={'fly' + flying.i} className={'booster-top flying ' + (flying.dir > 0 ? 'right' : 'left')} style={{ zIndex: 30 }} aria-hidden="true">
                  <TradingCard card={cards[flying.i].card} title={cards[flying.i].title} total={0} reveal holo={cards[flying.i].holo} />
                </div>
              )}
            </div>
            <p className="booster-caption" aria-live="polite">
              {revealed ? (
                <>
                  <span className={'tcard-rarity r-' + rarity}>
                    {RARITY_NAMES[rarity]}
                    {current.holo ? ' · holo' : ''}
                  </span>{' '}
                  {current.card.name} · {KIND_NAMES[current.card.kind]}
                </>
              ) : left > 1 ? (
                ' '
              ) : (
                'Dernière carte…'
              )}
            </p>
            {!pad && (
              <div className="row booster-actions">
                <span className="dim">Balaie la carte, ou ← → / Entrée</span>
                <button className="btn btn-sm" onClick={skip}>
                  Tout voir
                </button>
              </div>
            )}
          </>
        )}

        {stage === 'summary' && (
          <>
            <div className="booster-fan">
              {cards.map((d, i) => (
                <TradingCard
                  key={i}
                  card={d.card}
                  title={d.title}
                  total={0}
                  reveal
                  holo={d.holo}
                  isNew={d.isNew}
                  className="booster-card"
                  style={{ ['--i' as string]: i - (cards.length - 1) / 2, animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
            <p className="booster-caption" aria-live="polite">
              {fresh ? `${fresh} nouvelle${fresh > 1 ? 's' : ''} carte${fresh > 1 ? 's' : ''}` : 'Aucune nouvelle carte'}
              {cards.some((c) => c.holo) ? ' · holographique !' : ''}
            </p>
            {!pad && (
              <div className="row booster-actions">
                {canNext && (
                  <button className="btn btn-primary" onClick={onNext} autoFocus>
                    {nextLabel ?? `Ouvrir le suivant (${remaining})`}
                  </button>
                )}
                <button className="btn" onClick={onClose}>
                  Terminer
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
