import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { withSteamPlaytime } from './steamPlaytime'

describe('Temps de jeu Steam', () => {
  const game = (playtimeSec: number) => ({ id: 'a', platform: 'steam', platformId: '10', playtimeSec, lastPlayedAt: 5 }) as Game
  const owned = [{ appId: 10, name: 'Jeu', playtimeMin: 120, lastPlayed: 9 }]

  it('prend le temps Steam comme total quand il est plus grand', () => {
    expect(withSteamPlaytime([game(600)], owned, true)[0]).toMatchObject({ playtimeSec: 7200, appPlaytimeSec: 600, steamPlaytimeSec: 7200, lastPlayedAt: 9 })
  })

  it('garde le temps d’AppJeux si le réglage est coupé ou s’il est plus grand', () => {
    expect(withSteamPlaytime([game(600)], owned, false)[0]).toMatchObject({ playtimeSec: 600, steamPlaytimeSec: 7200 })
    expect(withSteamPlaytime([game(9000)], owned, true)[0]).toMatchObject({ playtimeSec: 9000, steamPlaytimeSec: 7200 })
  })
})
