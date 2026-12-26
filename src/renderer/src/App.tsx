import { lazy, Suspense, useEffect, useRef, type ComponentType } from 'react'
import { useApp } from './lib/app'
import { requestGuide, setDeadzone, useGamepad } from './lib/gamepad'
import { onPsButton } from './lib/dualsense'
import { Sidebar, TitleBar } from './components/Chrome'
import { UpdateBanner } from './components/UpdateBanner'
import { Ambiance } from './components/Ambiance'
import { DialogHost } from './components/Dialog'
import { PopupHost } from './components/Popups'
import { Home } from './pages/Home'
import { useUiZoom } from './lib/zoom'

// Les autres écrans sont chargés à leur première ouverture : le démarrage n'analyse que l'Accueil.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = <M, K extends keyof M>(load: () => Promise<M>, name: K) => lazy(() => load().then((m) => ({ default: m[name] as M[K] & ComponentType<any> })))
const loadLibrary = () => import('./pages/Library')
const loadGamePage = () => import('./pages/GamePage')
const BigPicture = page(() => import('./pages/BigPicture'), 'BigPicture')
const Discover = page(() => import('./pages/Discover'), 'Discover')
const DiscoverGame = page(() => import('./pages/DiscoverGame'), 'DiscoverGame')
const DownloadsPage = page(() => import('./pages/Downloads'), 'DownloadsPage')
const FreeGamesPage = page(() => import('./pages/FreeGames'), 'FreeGamesPage')
const GamePage = page(loadGamePage, 'GamePage')
const Library = page(loadLibrary, 'Library')
const Settings = page(() => import('./pages/Settings'), 'Settings')
const Storage = page(() => import('./pages/Storage'), 'Storage')
const Validate = page(() => import('./pages/Validate'), 'Validate')
const Welcome = page(() => import('./pages/Welcome'), 'Welcome')
const DebugPage = page(() => import('./pages/Debug'), 'DebugPage')
const Stats = page(() => import('./pages/Stats'), 'Stats')
const CardsPage = page(() => import('./pages/Cards'), 'CardsPage')

export function App() {
  const { state, route, bigPicture, setBigPicture, toast } = useApp()
  // Taille de l'interface selon l'écran : TV en mode manette, réglage « Taille de l'interface » en mode bureau.
  useUiZoom(bigPicture, (bigPicture ? state.settings.padUiScale : state.settings.uiScale) ?? 0)
  // Le bouton ☰ (Start) de la manette ouvre le mode manette depuis n'importe quel écran.
  const padConnected = useGamepad((a) => (a === 'start' || a === 'menu') && setBigPicture(true), !bigPicture)
  useEffect(() => {
    if (padConnected && !bigPicture) toast('Manette détectée : appuie sur ☰ pour passer en mode manette')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [padConnected])
  useEffect(() => {
    setDeadzone(state.settings.padDeadzone)
  }, [state.settings.padDeadzone])
  // Bouton PS / Xbox : ramène AppJeux (même pendant une partie) et ouvre le menu rapide du mode manette.
  const inPadMode = useRef(bigPicture)
  inPadMode.current = bigPicture
  useEffect(() => {
    const onGuide = () => {
      if (!requestGuide()) return
      if (!inPadMode.current) setBigPicture(true)
    }
    const offXbox = window.api.onPadGuide(onGuide)
    const offPs = onPsButton(() => {
      void window.api.focusApp()
      onGuide()
    })
    // Ouvert au démarrage de Windows en mode manette.
    void window.api.startupPadMode().then((on) => on && setBigPicture(true))
    // Bibliothèque et Fiche, les écrans les plus ouverts, sont préparés une fois l'appli au repos.
    const idle = window.requestIdleCallback(() => void Promise.all([loadLibrary(), loadGamePage()]).catch(() => undefined), { timeout: 4000 })
    return () => {
      offXbox()
      offPs()
      window.cancelIdleCallback(idle)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="shell">
      {bigPicture && (
        <Suspense fallback={null}>
          <BigPicture onExit={() => setBigPicture(false)} />
        </Suspense>
      )}
      <PopupHost />
      <DialogHost />
      <TitleBar />
      <div className="body">
        {!state.settings.onboarded ? (
          <Suspense fallback={null}>
            <Welcome />
          </Suspense>
        ) : (
          <>
            <Sidebar />
            <main className="main">
              <Ambiance />
              <UpdateBanner />
              <Suspense fallback={null}>
                {route.page === 'home' && <Home />}
                {route.page === 'library' && <Library key={route.collectionId ?? 'all'} query={route.query} collectionId={route.collectionId} preset={route.sort || route.sel ? { sort: route.sort, sel: route.sel } : undefined} />}
                {route.page === 'game' && <GamePage id={route.id} />}
                {route.page === 'validate' && <Validate />}
                {route.page === 'storage' && <Storage />}
                {route.page === 'discover' && <Discover />}
                {route.page === 'free' && <FreeGamesPage />}
                {route.page === 'freeGame' && <DiscoverGame key={route.offer.id} title={route.offer.title} offer={route.offer} />}
                {route.page === 'downloads' && <DownloadsPage />}
                {route.page === 'debug' && <DebugPage />}
                {route.page === 'stats' && <Stats />}
                {route.page === 'cards' && <CardsPage key={route.gameId ?? 'album'} gameId={route.gameId} />}
                {route.page === 'discoverGame' && <DiscoverGame key={route.appId ?? route.title} appId={route.appId} title={route.title} />}
                {route.page === 'steamGame' && <DiscoverGame key={'steam-' + route.appId} appId={route.appId} title={route.title} owned />}
                {route.page === 'settings' && <Settings section={route.section} />}
              </Suspense>
            </main>
          </>
        )}
      </div>
    </div>
  )
}
