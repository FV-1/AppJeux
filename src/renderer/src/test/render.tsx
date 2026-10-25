// Rendu d'un écran avec l'état de l'appli et une Api factice (tests de l'interface, environnement jsdom).
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { AppState, Fiche, Game, Settings } from '@shared/types'
import { AppProvider } from '../lib/app'
import { DownloadsProvider } from '../lib/downloads'

export { fakeApi } from './api'

/** Jeu de test ; sa Fiche est complétée de valeurs vides. */
export const game = (id: string, { fiche, ...patch }: Omit<Partial<Game>, 'fiche'> & { fiche?: Partial<Fiche> } = {}): Game =>
  ({
    id, folder: `C:\Jeux\${id}`, exe: 'jeu.exe', args: '', cwd: '', runAsAdmin: false, watchProcess: '', actions: [], favorite: false, addedAt: 0, playtimeSec: 0, sessions: [],
    fiche: { source: 'steam', title: id, summary: '', developers: [], publishers: [], genres: [], screenshots: [], ...fiche },
    ...patch
  }) as Game

export const appState = (patch: Partial<AppState> = {}, settings: Partial<Settings> = {}): AppState =>
  ({
    update: { current: '0.0.0' },
    steam: { games: [] },
    collections: [],
    games: [],
    candidates: [],
    running: null,
    scanning: false,
    themeProgress: null,
    ...patch,
    settings: { accent: '#6b4eff', libraryView: 'grid', coverSize: 'medium', libraryFolders: [], wishlist: [], wishlistSeen: {}, importPlatforms: {}, ...settings }
  }) as unknown as AppState

export function renderWithApp(ui: ReactNode, state: AppState) {
  return render(
    <AppProvider initial={state}>
      <DownloadsProvider>{ui}</DownloadsProvider>
    </AppProvider>
  )
}
