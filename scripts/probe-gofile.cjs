const { app, BrowserWindow, session } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const catalogue = require('../data/liens_extraits_clean.json')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'appjeux-gofile-probe-')))
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const deadline = setTimeout(() => { console.error('GoFile timeout'); app.exit(2) }, 60000)
app.whenReady().then(async () => {
  const results = []
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    for (const title of ['Paddle Paddle Paddle', 'Low-Budget Repairs']) {
      const source = catalogue.find(entry => entry.titre === title)
      const id = new URL(source.hosterUrl).pathname.split('/').pop()
      let pageError
      await Promise.race([window.loadURL(`https://gofile.io/d/${id}`).catch(error => { pageError = error.message }), wait(12000)])
      await wait(4000)
      const cookies = await session.defaultSession.cookies.get({ domain: 'gofile.io', name: 'accountToken' })
      const response = await session.defaultSession.fetch(source.fichiers[0].directDownloadUrl, { headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(10000) })
      const result = { title, sessionReady: cookies.some(cookie => !!cookie.value), status: response.status, type: response.headers.get('content-type'), range: response.headers.get('content-range'), pageError }
      await response.body?.cancel()
      results.push(result); console.log(JSON.stringify(result))
    }
    fs.writeFileSync(path.join(__dirname, '../rapports/probe-gofile.json'), JSON.stringify(results, null, 2))
    clearTimeout(deadline); window.destroy(); app.exit(0)
  } catch (error) { console.error(error.message); window.destroy(); app.exit(1) }
})
