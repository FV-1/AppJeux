import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = { '@shared': resolve(__dirname, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared }
  },
  preload: {
    resolve: { alias: shared },
    build: { rollupOptions: { input: { index: resolve(__dirname, 'src/preload/index.ts'), launch: resolve(__dirname, 'src/preload/launch.ts') } } }
  },
  renderer: {
    resolve: { alias: { ...shared, '@': resolve(__dirname, 'src/renderer/src') } },
    plugins: [react()],
    // Interface minifiée et découpée par écran : moins de code à analyser au démarrage.
    // Le processus principal reste lisible pour les piles d'erreurs du Journal (Debug).
    build: { minify: true, cssMinify: true, reportCompressedSize: false }
  }
})
