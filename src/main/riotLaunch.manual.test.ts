// Lance VRAIMENT VALORANT par le Riot Client (ouvre le client s'il est fermé), désactivé par défaut :
//   $env:APPJEUX_TEST_RIOT_LAUNCH = '1'; npx vitest run src/main/riotLaunch.manual.test.ts
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { launchRiotGame, systemRiotDeps } from './riotLaunch'

const running = (name: string) => execFileSync('tasklist', ['/fo', 'csv', '/nh'], { encoding: 'utf8' }).toLowerCase().includes(`"${name.toLowerCase()}"`)

describe.runIf(process.env['APPJEUX_TEST_RIOT_LAUNCH'] === '1')('Lancement Riot réel', () => {
  it('VALORANT démarre (VALORANT-Win64-Shipping.exe) en moins de 2 minutes', async () => {
    const t0 = Date.now()
    const result = await launchRiotGame({ product: 'valorant', patchline: 'live' }, systemRiotDeps(), 120_000)
    console.log('résultat :', result, `après ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    expect(result).toBe('launched')
    for (let i = 0; i < 60 && !running('VALORANT-Win64-Shipping.exe'); i++) await new Promise((r) => setTimeout(r, 1000))
    console.log('jeu vu après', `${((Date.now() - t0) / 1000).toFixed(1)} s`)
    expect(running('VALORANT-Win64-Shipping.exe')).toBe(true)
  }, 200_000)
})
