import { contextBridge, ipcRenderer } from 'electron'

// Cette fenêtre ne reçoit ni l'API du launcher, ni accès aux fichiers ou aux programmes.
contextBridge.exposeInMainWorld('launchScreen', {
  dismiss: () => ipcRenderer.send('launch-screen-dismiss'),
  ready: () => ipcRenderer.send('launch-screen-ready'),
  onState: (callback: (state: 'waiting' | 'leaving') => void) => {
    ipcRenderer.on('launch-screen-state', (_event, state: unknown) => {
      if (state === 'waiting' || state === 'leaving') callback(state)
    })
  }
})
