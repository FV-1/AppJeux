import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

import { parseLoginUsers, parseOwnedGames } from './steamLibrary'

describe('parseLoginUsers', () => {
  it('prend le dernier compte connecté', () => {
    const vdf = `"users"
{
	"76561190000000001"
	{
		"AccountName"		"ancien"
		"MostRecent"		"0"
	}
	"76561199101226639"
	{
		"AccountName"		"actuel"
		"MostRecent"		"1"
	}
}`
    expect(parseLoginUsers(vdf)).toBe('76561199101226639')
  })
  it('se rabat sur le premier compte, ou rien', () => {
    expect(parseLoginUsers('"users" { "76561190000000001" { "AccountName" "seul" } }')).toBe('76561190000000001')
    expect(parseLoginUsers('')).toBeNull()
  })
})

describe('parseOwnedGames', () => {
  it('garde les jeux nommés, du plus joué au moins joué, temps en minutes et date en millisecondes', () => {
    const games = parseOwnedGames({ response: { game_count: 3, games: [
      { appid: 730, name: 'Counter-Strike 2', playtime_forever: 10 },
      { appid: 1172470, name: 'Apex Legends', playtime_forever: 1200, rtime_last_played: 1700000000 },
      { appid: 5 }
    ] } })
    expect(games).toEqual([
      { appId: 1172470, name: 'Apex Legends', playtimeMin: 1200, lastPlayed: 1700000000000 },
      { appId: 730, name: 'Counter-Strike 2', playtimeMin: 10, lastPlayed: undefined }
    ])
  })
  it('renvoie une liste vide pour une réponse sans jeux', () => {
    expect(parseOwnedGames({ response: {} })).toEqual([])
    expect(parseOwnedGames(null)).toEqual([])
  })
})
