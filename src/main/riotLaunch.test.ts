import { describe, expect, it } from 'vitest'
import type { Game } from '@shared/types'
import { launchRiotGame, parseLockfile, riotLaunchTarget, type RiotLaunchDeps } from './riotLaunch'

/** Fiche VALORANT réelle (2026-12-15) : ajoutée à la main avant l'import Riot, elle garde VALORANT.exe. */
const valorantManuel = {
  folder: 'D:\\Riot Games\\VALORANT\\live',
  exe: 'VALORANT.exe',
  args: '',
  platform: 'riot',
  platformId: 'valorant.live'
} as Pick<Game, 'folder' | 'exe' | 'args' | 'platform' | 'platformId' | 'launchUri'>

describe('riotLaunchTarget', () => {
  it('confie au Riot Client une fiche Riot ajoutée à la main (VALORANT.exe lancé seul est refusé par Windows)', () => {
    expect(riotLaunchTarget(valorantManuel)).toEqual({ product: 'valorant', patchline: 'live' })
  })
  it('vaut aussi pour une fiche importée (exe = Riot Client) et pour le PBE', () => {
    const importe = { ...valorantManuel, exe: 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe', platformId: 'league_of_legends.pbe' }
    expect(riotLaunchTarget(importe)).toEqual({ product: 'league_of_legends', patchline: 'pbe' })
  })
  it('ignore les autres Plateformes et un identifiant illisible', () => {
    expect(riotLaunchTarget({ ...valorantManuel, platform: 'steam' })).toBeNull()
    expect(riotLaunchTarget({ ...valorantManuel, platform: undefined })).toBeNull()
    expect(riotLaunchTarget({ ...valorantManuel, platformId: 'valorant' })).toBeNull()
    expect(riotLaunchTarget({ ...valorantManuel, platformId: undefined })).toBeNull()
  })
})

describe('parseLockfile', () => {
  it('lit le port et le mot de passe du Riot Client', () => {
    expect(parseLockfile('Riot Client:19468:51290:secret-123:https')).toEqual({ port: 51290, password: 'secret-123' })
  })
  it('refuse un fichier vide ou incomplet', () => {
    expect(parseLockfile('')).toBeNull()
    expect(parseLockfile('Riot Client:19468')).toBeNull()
    expect(parseLockfile('Riot Client:1:pas-un-port:x:https')).toBeNull()
  })
})

/** Riot Client simulé : `script` donne, appel après appel, ce que répond son API (statut ou erreur réseau). */
function fakeClient(opts: { open: boolean; startsAfter?: number; script?: (number | 'refused')[] }) {
  let now = 0
  let open = opts.open
  let startedAt: number | null = null
  const script = [...(opts.script ?? [200])]
  const calls: string[] = []
  const deps: RiotLaunchDeps = {
    clientPath: async () => 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe',
    readLockfile: async () => {
      if (!open && startedAt != null && now - startedAt >= (opts.startsAfter ?? 3000)) open = true
      return open ? 'Riot Client:1:51290:pw:https' : null
    },
    spawnClient: async (exe, args) => {
      calls.push(`spawn ${exe} ${args.join(' ')}`)
      startedAt = now
    },
    post: async (port, _password, path) => {
      calls.push(`POST ${port} ${path}`)
      const next = script.length > 1 ? script.shift()! : script[0]
      if (next === 'refused') throw new Error('connect ECONNREFUSED')
      return next
    },
    sleep: async (ms) => {
      now += ms
    },
    now: () => now
  }
  return { deps, calls }
}

const target = { product: 'valorant', patchline: 'live' }
const PLAY = 'POST 51290 /product-launcher/v1/products/valorant/patchlines/live'

describe('launchRiotGame', () => {
  it('client déjà ouvert : demande directement le lancement, sans rouvrir le client', async () => {
    const { deps, calls } = fakeClient({ open: true })
    expect(await launchRiotGame(target, deps)).toBe('launched')
    expect(calls).toEqual([PLAY])
  })

  it('client fermé : l’ouvre sur le jeu, attend son API puis lance le jeu', async () => {
    const { deps, calls } = fakeClient({ open: false, startsAfter: 4000 })
    expect(await launchRiotGame(target, deps)).toBe('launched')
    expect(calls[0]).toBe('spawn C:\\Riot Games\\Riot Client\\RiotClientServices.exe --launch-product=valorant --launch-patchline=live')
    expect(calls.slice(1)).toEqual([PLAY])
  })

  it('connexion ou mise à jour en cours : réessaie jusqu’à ce que le client accepte', async () => {
    const { deps, calls } = fakeClient({ open: true, script: [401, 409, 200] })
    expect(await launchRiotGame(target, deps)).toBe('launched')
    expect(calls).toEqual([PLAY, PLAY, PLAY])
  })

  it('lockfile resté après un arrêt brutal (API muette) : rouvre le client', async () => {
    const { deps, calls } = fakeClient({ open: true, script: ['refused', 200] })
    expect(await launchRiotGame(target, deps)).toBe('launched')
    expect(calls).toEqual([PLAY, 'spawn C:\\Riot Games\\Riot Client\\RiotClientServices.exe --launch-product=valorant --launch-patchline=live', PLAY])
  })

  it('cas réel du 2026-12-15 : 1re demande trop lente (le jeu démarre quand même), puis 423 « déjà lancé » = lancé', async () => {
    const { deps, calls } = fakeClient({ open: false, startsAfter: 1500, script: ['refused', 423] })
    expect(await launchRiotGame(target, deps)).toBe('launched')
    expect(calls.filter((c) => c.startsWith('spawn'))).toHaveLength(1)
    expect(calls.filter((c) => c === PLAY)).toHaveLength(2)
  })

  it('le client ne répond jamais : abandonne au bout du délai, sans boucler sans fin', async () => {
    const { deps, calls } = fakeClient({ open: true, script: [401] })
    expect(await launchRiotGame(target, deps, 30_000)).toBe('timeout')
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.length).toBeLessThan(40)
  })

  it('Riot Client introuvable : erreur claire', async () => {
    const { deps } = fakeClient({ open: false })
    deps.clientPath = async () => null
    await expect(launchRiotGame(target, deps)).rejects.toThrow('Riot Client introuvable')
  })
})
