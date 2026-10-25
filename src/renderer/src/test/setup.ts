// Tests de l'interface (jsdom) : certains modules lisent window.api dès leur import.
import { fakeApi } from './api'

if (typeof window !== 'undefined') {
  fakeApi()
  // Absent de jsdom : exécuté au tour suivant.
  window.requestIdleCallback ??= ((fn: IdleRequestCallback) => setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 50 }), 0) as unknown as number)
  window.cancelIdleCallback ??= (id: number) => clearTimeout(id)
}
