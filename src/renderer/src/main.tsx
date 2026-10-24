// Seuls les sous-ensembles latins sont déclarés : les autres alphabets ne servent pas à l'interface.
import '@fontsource/sora/latin-600.css'
import '@fontsource/sora/latin-700.css'
import '@fontsource/sora/latin-800.css'
import '@fontsource/manrope/latin-400.css'
import '@fontsource/manrope/latin-500.css'
import '@fontsource/manrope/latin-600.css'
import '@fontsource/manrope/latin-700.css'
import '@fontsource/manrope/latin-800.css'
import '@fontsource/manrope/latin-ext-400.css'
import '@fontsource/manrope/latin-ext-500.css'
import '@fontsource/manrope/latin-ext-600.css'
import '@fontsource/manrope/latin-ext-700.css'
import '@fontsource/manrope/latin-ext-800.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AppProvider } from './lib/app'
import { DownloadsProvider } from './lib/downloads'

const root = createRoot(document.getElementById('root')!)

window.api.getState().then((initial) =>
  root.render(
    <StrictMode>
      <AppProvider initial={initial}>
        <DownloadsProvider><App /></DownloadsProvider>
      </AppProvider>
    </StrictMode>
  )
)
