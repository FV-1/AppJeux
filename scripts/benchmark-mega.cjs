// Réseau MEGA réel : trois paires de transferts, même préfixe de 32 Mio.
const { File } = require('megajs')
const { Writable } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const catalogue = require('../data/liens_extraits_clean.json')
const source = catalogue.find(entry => entry.id === '214')
const size = 32 * 1024 * 1024
const results = []
const deadline = setTimeout(() => { console.error('Timeout global MEGA'); process.exit(2) }, 240000)
;(async () => {
  const file = File.fromURL(source.hosterUrl)
  await file.loadAttributes()
  for (let trial = 1; trial <= 3; trial++) {
    for (const mode of trial % 2 ? ['before', 'after'] : ['after', 'before']) {
      const options = mode === 'before' ? { maxConnections: 4 } : { maxConnections: 8, initialChunkSize: 1048576, chunkSizeIncrement: 1048576, maxChunkSize: 4194304 }
      const hash = createHash('sha256')
      let bytes = 0
      const started = performance.now()
      await pipeline(file.download({ ...options, end: size - 1 }), new Writable({
        highWaterMark: mode === 'after' ? 1048576 : 65536,
        write(chunk, _encoding, done) { bytes += chunk.length; hash.update(chunk); done() }
      }), { signal: AbortSignal.timeout(60000) })
      if (bytes !== size) throw Error('Taille reçue incorrecte')
      const result = { trial, mode, bytes, milliseconds: Math.round(performance.now() - started), sha256: hash.digest('hex') }
      results.push(result)
      fs.writeFileSync(path.join(__dirname, '../rapports/benchmark-mega.json'), JSON.stringify({ source: source.titre, partial: true, notes: 'Same decrypted 32 MiB prefix. No disk write, extraction or execution. Partial transfer cannot verify full-file MEGA MAC.', results }, null, 2))
      console.log(JSON.stringify(result))
      if (result.sha256 !== results[0].sha256) throw Error('Contenu différent entre essais')
    }
  }
})().then(() => { clearTimeout(deadline); process.exit(0) }, error => { console.error(error.message); process.exit(1) })
