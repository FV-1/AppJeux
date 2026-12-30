import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

import { mergeUnlocks, parseEmulatorSave, parseSteamXml, summarize } from './achievements'

const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><playerstats>
	<privacyState>public</privacyState>
	<achievements>
		<achievement closed="1">
			<iconClosed><![CDATA[https://cdn/a-on.jpg]]></iconClosed>
			<iconOpen><![CDATA[https://cdn/a-off.jpg]]></iconOpen>
			<name><![CDATA[Lifted From the Deep]]></name>
			<apiname><![CDATA[catch_fish_rod_1]]></apiname>
			<description><![CDATA[Catch 250 fish using rods.]]></description>
			<unlockTimestamp>1798238808</unlockTimestamp>
		</achievement>
		<achievement closed="0">
			<iconClosed><![CDATA[https://cdn/b-on.jpg]]></iconClosed>
			<iconOpen><![CDATA[https://cdn/b-off.jpg]]></iconOpen>
			<name><![CDATA[Fin & fortune]]></name>
			<apiname><![CDATA[sell_all]]></apiname>
			<description></description>
		</achievement>
	</achievements>
</playerstats>`

describe('Succès Steam (XML de Steam Community)', () => {
  it('lit les succès, débloqués avec leur date', () => {
    const list = parseSteamXml(xml)
    expect(list).toEqual([
      { id: 'catch_fish_rod_1', name: 'Lifted From the Deep', description: 'Catch 250 fish using rods.', icon: 'https://cdn/a-on.jpg', iconLocked: 'https://cdn/a-off.jpg', unlocked: true, unlockedAt: 1798238808000 },
      { id: 'sell_all', name: 'Fin & fortune', icon: 'https://cdn/b-on.jpg', iconLocked: 'https://cdn/b-off.jpg', unlocked: false }
    ])
    expect(summarize(list, 1)).toMatchObject({ total: 2, unlocked: 1 })
  })

  it('explique un profil privé ; un jeu sans succès donne une liste vide', () => {
    expect(() => parseSteamXml('<response><privacyState>private</privacyState><error><![CDATA[This profile is private.]]></error></response>')).toThrow(/Profil Steam privé/)
    expect(() => parseSteamXml('<response><error><![CDATA[Requested stats not found.]]></error></response>')).toThrow(/ne donne pas/)
    expect(parseSteamXml('<playerstats><achievements></achievements></playerstats>')).toEqual([])
  })
})

describe('Succès d’un émulateur Steam (Goldberg, GSE)', () => {
  it('garde seulement les succès obtenus', () => {
    const unlocks = parseEmulatorSave({ finishFirstMission: { earned: true, earned_time: 1633338211 }, levelTen: { earned: false, earned_time: 0 }, secret: { earned: true } })
    expect([...unlocks]).toEqual([
      ['finishFirstMission', 1633338211000],
      ['secret', undefined]
    ])
    expect(parseEmulatorSave(null).size).toBe(0)
  })

  it('coche les débloqués dans la liste du jeu et ajoute ceux qu’elle ne connaît pas', () => {
    const list = parseSteamXml(xml).map((a) => ({ ...a, unlocked: false, unlockedAt: undefined }))
    const merged = mergeUnlocks(list, new Map([['sell_all', 5000], ['hidden_boss', undefined]]))
    expect(merged.map((a) => [a.id, a.unlocked, a.unlockedAt])).toEqual([
      ['catch_fish_rod_1', false, undefined],
      ['sell_all', true, 5000],
      ['hidden_boss', true, undefined]
    ])
    expect(merged[2].name).toBe('Hidden boss')
  })
})

describe('Suivi des succès', () => {
  it('automatique pour un jeu Steam, au choix de la fiche sinon', async () => {
    const { achievementsOn } = await import('@shared/types')
    expect(achievementsOn({}, 'steam')).toBe(true)
    expect(achievementsOn({ achievementsTracked: false }, 'steam')).toBe(false)
    expect(achievementsOn({}, 'emulator')).toBe(false)
    expect(achievementsOn({ achievementsTracked: true }, 'emulator')).toBe(true)
    expect(achievementsOn({ achievementsTracked: true }, null)).toBe(false)
  })
})
