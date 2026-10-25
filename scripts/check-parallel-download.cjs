// Test réseau local, à lancer avec electron scripts/check-parallel-download.cjs.
const { app, session, BrowserWindow } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'appjeux-parallel-'))
app.setPath('userData', folder)
const baseline = process.argv.includes('--baseline')
const gofile = process.argv.includes('--gofile')
app.on('window-all-closed', () => {})
app.commandLine.appendSwitch(baseline ? 'disable-features' : 'enable-features', 'ParallelDownloading')
const content = Buffer.alloc(24 * 1024 * 1024)
for (let i = 0; i < content.length; i++) content[i] = (i * 31 + (i >>> 16)) % 251
const requests = []
const server = http.createServer((req, res) => {
  requests.push(req.headers.range || 'full')
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
  const start = range ? Number(range[1]) : 0
  const end = range?.[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1
  const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', ETag: '"parallel-check"', 'Last-Modified': 'Wed, 21 Oct 2026 00:00:00 GMT' }
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${content.length}`
  res.writeHead(range ? 206 : 200, headers)
  let offset = start
  const timer = setInterval(() => {
    const next = Math.min(offset + 65536, end + 1)
    res.write(content.subarray(offset, next)); offset = next
    if (offset > end) { clearInterval(timer); res.end() }
  }, 40)
  res.on('close', () => clearInterval(timer))
})
const timeout = setTimeout(() => { console.error('Timeout'); server.closeAllConnections(); app.exit(2) }, gofile ? 180000 : 55000)
app.whenReady().then(async () => {
  try {
    let remote
    if (gofile) {
      remote = require('../data/liens_extraits_clean.json').find(entry => entry.titre === 'Paddle Paddle Paddle')
      const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      await window.loadURL('https://gofile.io/d/' + new URL(remote.hosterUrl).pathname.split('/').pop())
      await new Promise(resolve => setTimeout(resolve, 4000))
      window.destroy()
      session.defaultSession.webRequest.onSendHeaders((details) => {
        if (details.url.includes('/download/')) requests.push(details.requestHeaders.Range || details.requestHeaders.range || 'full')
      })
    } else await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const target = path.join(folder, 'transfer.bin')
    const started = Date.now()
    await new Promise((resolve, reject) => {
      session.defaultSession.once('will-download', (_event, item) => {
        item.setSavePath(target)
        if (item.getMimeType().includes('text/html')) { item.cancel(); reject(new Error('GoFile returned HTML')); return }
        item.once('done', (_event, state) => state === 'completed' ? resolve() : reject(new Error(state)))
      })
      session.defaultSession.downloadURL(remote ? remote.fichiers[0].directDownloadUrl : `http://127.0.0.1:${server.address().port}/transfer.bin`)
    })
    const hash = value => createHash('sha256').update(value).digest('hex')
    const milliseconds = Date.now() - started
    const received = fs.readFileSync(target)
    if (gofile) assert.equal(received.length, remote.fichiers[0].taille)
    else {
      assert.equal(hash(received), hash(content))
      assert.equal(requests.some(value => value.startsWith('bytes=')), !baseline, 'Mode de transfert inattendu')
    }
    console.log(JSON.stringify({ result: 'OK', mode: baseline ? 'before' : 'after', scenario: gofile ? 'real GoFile, complete file, prepared Electron session' : 'local server limited to 64 KiB per 40 ms per connection', bytes: received.length, milliseconds, requests, sha256: hash(received) }))
    clearTimeout(timeout); server.closeAllConnections(); server.close()
    // Seul le dossier temporaire créé pour ce test est supprimé.
    try { fs.rmSync(target, { force: true }) } catch { /* Fichier encore ouvert par Chromium. */ }
    app.exit(0)
  } catch (error) { console.error(error); server.closeAllConnections(); app.exit(1) }
})
