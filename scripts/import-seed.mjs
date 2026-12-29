import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) {
  console.error('usage : node scripts/import-seed.mjs <catalog_seed_formatted.json>')
  process.exit(1)
}

const { games } = JSON.parse(readFileSync(source, 'utf8'))
const infos = {}
for (const g of games) {
  const info = { title: g.title, addedAt: Date.parse(g.added_at) || undefined }
  if (g.version) info.version = g.version
  if (g.is_vr) info.vr = true
  if (g.is_only_vr) info.vrOnly = true
  if (g.launch_target) info.launch = g.launch_target
  const blocks = (g.instructions_rich ?? []).map(({ k, n, a, r }) => ({ k, n, a, r }))
  while (blocks.length && blocks.at(-1).k === 'gap') blocks.pop()
  if (blocks.length) info.instructions = blocks
  infos[g.id] = info
}

const out = fileURLToPath(new URL('../data/catalogue-infos.json', import.meta.url))
writeFileSync(out, JSON.stringify(infos) + '\n', 'utf8')
console.log(`${Object.keys(infos).length} jeux écrits dans ${out}`)
