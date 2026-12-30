// Mode manette : onglet Cartes (album, Série, carte agrandie, ouverture des Boosters). BigPicture envoie les
// touches (`command`) ; ce composant tient sa propre sélection et annonce sa légende.
import { useEffect, useRef, useState } from 'react'
import { CARD_KINDS, craftCost, KIND_PLURALS, ownedCount, PACK_SECONDS, rarityOf, type CardDef, type CardKind } from '@shared/cards'
import type { PadAction } from '../lib/gamepad'
import type { LegendItem } from '../lib/padLegend'
import { useApp } from '../lib/app'
import { minutes, useBoosterFlow, useCardsAlbum, useGameCards } from '../lib/cards'
import { BoosterOpening, type BoosterCommand } from './BoosterOpening'
import { CardZoom, SeriesTile, TradingCard } from './TradingCard'

const SERIES_COLS = 5
const CARD_COLS = 7

export interface PadCardsCommand {
  key: PadAction
  n: number
}

/** Déplacement dans une grille de `cols` colonnes, borné à la liste. */
function move(i: number, a: PadAction, cols: number, n: number): number {
  const step = a === 'left' ? -1 : a === 'right' ? 1 : a === 'up' ? -cols : a === 'down' ? cols : 0
  return Math.max(0, Math.min(n - 1, i + step))
}

export function PadCards({
  command,
  onExit,
  onModal,
  onLegend,
  play
}: {
  command: PadCardsCommand | null
  onExit(): void
  /** Booster ou carte agrandie ouverts : toutes les touches leur reviennent (pas de changement d'onglet). */
  onModal(open: boolean): void
  onLegend(items: LegendItem[]): void
  play(kind: 'move' | 'select' | 'back' | 'tab'): void
}) {
  const { state, run, toast, game } = useApp()
  const testMode = !!state.settings.cardsTestMode
  const { album, reload } = useCardsAlbum()
  const stats = album?.stats ?? { owned: 0, total: 0, holos: 0, complete: 0, duplicatesDust: 0 }
  const flow = useBoosterFlow(album, reload)
  const [seriesId, setSeriesId] = useState<string | null>(null)
  const [index, setIndex] = useState(0)
  const [cardIndex, setCardIndex] = useState(0)
  const [zoom, setZoom] = useState<{ card: CardDef; flipped: boolean } | null>(null)
  /** View / Create appuyé une fois : le prochain appui recycle les doublons. */
  const [recycleArmed, setRecycleArmed] = useState(false)
  const [boosterCmd, setBoosterCmd] = useState<BoosterCommand | null>(null)
  const [stage, setStage] = useState<'pack' | 'cards' | 'done'>('pack')
  const [kind, setKind] = useState<CardKind | null>(null)
  const { data: opened } = useGameCards(seriesId)
  const series = opened?.series
  const owned = opened?.owned ?? {}
  // LT RT : une famille à la fois (Personnages, Armes…) dans les grandes Séries.
  const kinds = series ? CARD_KINDS.filter((k) => series.cards.some((c) => c.kind === k)) : []
  const visible = series ? series.cards.filter((c) => !kind || c.kind === kind) : []
  const list = album?.series ?? []
  const remaining = flow.test ? 1 : (album?.packs ?? []).filter((p) => p.id !== (flow.result?.pack.id ?? flow.pack?.id)).length

  useEffect(() => onModal(flow.open || !!zoom), [flow.open, zoom, onModal])
  // Onglet quitté (fiche ouverte, mode manette fermé) : BigPicture ne doit pas rester bloqué sur une fenêtre disparue.
  useEffect(() => () => onModal(false), [onModal])
  // La carte choisie reste à l'écran en glissant (le saut d'une rangée d'un coup paraissait saccadé) ; en ouvrant ou en
  // quittant une Série, la place se reprend d'un coup. La marge au-dessus vient de scroll-padding (cards.css).
  const shownSeries = useRef(seriesId)
  useEffect(() => {
    const jump = shownSeries.current !== seriesId
    shownSeries.current = seriesId
    document.querySelector('.pad-cards-viewport .focus')?.scrollIntoView({ block: 'nearest', behavior: jump ? 'auto' : 'smooth' })
  }, [index, cardIndex, seriesId, kind])

  const sendBooster = (key: BoosterCommand['key']) => setBoosterCmd((c) => ({ key, n: (c?.n ?? 0) + 1 }))
  const openBooster = () => {
    // Mode test : sans Booster en attente, un Booster de test (illimité, rien n'est gardé).
    if (!album?.packs.length && testMode) {
      play('select')
      const title = seriesId ? album?.series.find((s) => s.gameId === seriesId)?.title : undefined
      return flow.startTest(seriesId ? { gameId: seriesId } : {}, `Test · ${title ?? 'Booster général'}`)
    }
    if (!album?.packs.length) return toast('Aucun booster à ouvrir')
    play('select')
    flow.start(seriesId ? album.packs.find((p) => p.gameId === seriesId) : undefined)
  }
  const claim = async () => {
    play('select')
    if (await run(window.api.cardsClaimDaily())) toast('Booster du jour ajouté')
  }
  const recycle = async () => {
    play('select')
    const dust = await run(window.api.cardsRecycle())
    toast(dust ? `Doublons recyclés : +${dust} de Poussière` : 'Aucun doublon à recycler')
  }

  const handlers = useRef<(a: PadAction) => void>(() => undefined)
  handlers.current = (a) => {
    if (a !== 'select') setRecycleArmed(false)
    if (flow.open) {
      const keys: Partial<Record<PadAction, BoosterCommand['key']>> = { a: 'primary', x: 'all', left: 'left', right: 'right', b: 'close' }
      if (keys[a]) sendBooster(keys[a]!)
      if (a === 'b') play('back')
      return
    }
    if (zoom && series) {
      const has = owned[zoom.card.id]
      if (a === 'a' && has) {
        play('select')
        setZoom({ ...zoom, flipped: !zoom.flipped })
      } else if (a === 'x' && !has && (album?.dust ?? 0) >= craftCost(rarityOf(zoom.card))) {
        play('select')
        void run(window.api.cardsCraft(zoom.card.id)).then(() => toast(`${zoom.card.name} fabriquée`))
      } else if (a === 'b') {
        play('back')
        setZoom(null)
      } else if (a === 'left' || a === 'right') {
        // Carte voisine sans refermer la vue agrandie.
        const i = move(cardIndex, a, CARD_COLS, visible.length)
        if (i !== cardIndex) play('move')
        setCardIndex(i)
        setZoom({ card: visible[i], flipped: false })
      }
      return
    }
    if (a === 'x') return openBooster()
    if (a === 'y' && album?.daily) return void claim()
    if (a === 'select' && stats.duplicatesDust) {
      // Recycler tous les doublons ne se fait pas sur un seul appui : une seconde fois pour confirmer.
      if (!recycleArmed) {
        play('select')
        setRecycleArmed(true)
        return toast(`Appuie encore pour recycler tes doublons (+${stats.duplicatesDust} de Poussière)`)
      }
      setRecycleArmed(false)
      return void recycle()
    }
    if (seriesId) {
      if (a === 'b') {
        play('back')
        setSeriesId(null)
      } else if (a === 'a' && visible[cardIndex]) {
        play('select')
        setZoom({ card: visible[cardIndex], flipped: false })
      } else if (['left', 'right', 'up', 'down'].includes(a)) {
        play('move')
        setCardIndex((i) => move(i, a, CARD_COLS, visible.length))
      } else if ((a === 'lt' || a === 'rt') && kinds.length > 1) {
        play('tab')
        const all: (CardKind | null)[] = [null, ...kinds]
        setKind(all[(all.indexOf(kind) + (a === 'rt' ? 1 : -1) + all.length) % all.length])
        setCardIndex(0)
      }
      return
    }
    if (a === 'b') {
      play('back')
      onExit()
    } else if (a === 'a' && list[index]) {
      play('select')
      setSeriesId(list[index].gameId)
      setKind(null)
      setCardIndex(0)
    } else if (['left', 'right', 'up', 'down'].includes(a) && list.length) {
      play('move')
      setIndex((i) => move(i, a, SERIES_COLS, list.length))
    }
  }

  const last = useRef(0)
  useEffect(() => {
    if (!command || command.n === last.current) return
    last.current = command.n
    handlers.current(command.key)
  }, [command])

  const zoomOwned = zoom ? owned[zoom.card.id] : undefined
  const legendKey = JSON.stringify([flow.test, flow.open, stage, remaining, !!zoom, !!zoomOwned, zoom?.flipped, !!series, testMode, kinds.length > 1, album?.daily, !!stats.duplicatesDust, !!album?.packs.length, recycleArmed])
  useEffect(() => {
    const common: LegendItem[] = [
      ...(album?.packs.length ? ([['x', 'X', `Ouvrir un booster (${album.packs.length})`]] as LegendItem[]) : testMode ? ([['x', 'X', 'Booster de test']] as LegendItem[]) : []),
      ...(album?.daily ? ([['y', 'Y', 'Booster du jour']] as LegendItem[]) : []),
      ...(stats.duplicatesDust ? ([['lr', 'View', recycleArmed ? 'Confirmer le recyclage' : `Recycler (+${stats.duplicatesDust})`]] as LegendItem[]) : [])
    ]
    if (flow.open)
      onLegend(
        stage === 'pack'
          ? [['a', 'A', 'Ouvrir'], ['b', 'B', 'Fermer']]
          : stage === 'cards'
            ? [['a', 'A', 'Carte suivante'], ['x', 'X', 'Tout voir'], ['b', 'B', 'Fermer']]
            : [['a', 'A', flow.test ? 'Autre booster de test' : remaining ? `Suivant (${remaining})` : 'Terminer'], ['b', 'B', 'Fermer']]
      )
    else if (zoom)
      onLegend([...(zoomOwned ? ([['a', 'A', zoom.flipped ? 'Voir la face' : 'Retourner']] as LegendItem[]) : ([['x', 'X', 'Fabriquer']] as LegendItem[])), ['lr', '← →', 'Cartes'], ['b', 'B', 'Retour']])
    else if (series) onLegend([['a', 'A', 'Agrandir'], ...(kinds.length > 1 ? ([['lr', 'LT RT', 'Famille']] as LegendItem[]) : []), ...common, ['b', 'B', 'Album']])
    else onLegend([['a', 'A', 'Voir la série'], ...common])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legendKey])

  return (
    <section className="bp-lib pad-cards fade-in">
      <div className="bp-lib-head">
        <h1>{series ? series.title : 'Cartes'}</h1>
        <span className="muted">
          {series
            ? `${kind ? `${KIND_PLURALS[kind]} · ` : ''}${ownedCount(series, owned)}/${series.cards.length} cartes${series.archived ? ' · archivée' : ` · ${minutes(series.progressSec)} / ${minutes(PACK_SECONDS)} avant le prochain booster`}`
            : `${stats.owned} / ${stats.total} cartes · ${stats.complete} série${stats.complete > 1 ? 's' : ''} complète${stats.complete > 1 ? 's' : ''}`}
        </span>
        <span className="bp-lib-current">
          ✦ {album?.dust ?? 0} Poussière{album?.packs.length ? ` · ${album.packs.length} booster${album.packs.length > 1 ? 's' : ''} à ouvrir` : ''}
        </span>
      </div>
      <div className="bp-lib-viewport pad-cards-viewport">
        {!album ? (
          <p className="muted">Chargement de l'album…</p>
        ) : seriesId && !series ? (
          <p className="muted">Chargement de la série…</p>
        ) : series ? (
          <div className="cards-grid pad" style={{ gridTemplateColumns: `repeat(${CARD_COLS}, minmax(0, 1fr))` }}>
            {visible.map((c, i) => (
              <TradingCard key={c.id} card={c} title={series.title} total={series.cards.length} owned={owned[c.id]} focus={i === cardIndex} />
            ))}
          </div>
        ) : list.length ? (
          <div className="cards-album pad" style={{ gridTemplateColumns: `repeat(${SERIES_COLS}, minmax(0, 1fr))` }}>
            {list.map((s, i) => (
              <SeriesTile key={s.gameId} series={s} focus={i === index} eager />
            ))}
          </div>
        ) : (
          <p className="muted">{album.building ? `Préparation des séries de cartes…${album.buildProgress ? ` ${album.buildProgress.done} / ${album.buildProgress.total} jeux` : ''}` : 'Ton album est vide : joue, ajoute un jeu ou récupère le booster du jour.'}</p>
        )}
      </div>
      {zoom && series && (
        <CardZoom card={zoom.card} title={series.title} total={series.cards.length} owned={zoomOwned} summary={game(series.gameId)?.fiche?.summary} dust={album?.dust ?? 0} flipped={zoom.flipped} onClose={() => setZoom(null)} pad />
      )}
      {flow.open && <BoosterOpening result={flow.result} label={flow.label} pack={flow.pack} round={flow.round} onDraw={flow.draw} error={flow.error} remaining={remaining} onNext={flow.next} onClose={flow.close} command={boosterCmd} onStage={setStage} />}
    </section>
  )
}
