import entries from '../../catalogue_nxarchive_enrichi.json'
import type { DiscoverDetails, DiscoverItem } from '@shared/types'

// Cle distincte : une version PC du meme titre ne doit jamais recevoir un fichier Switch.
export const nxTitle = (title: string) => `${title} · Nintendo Switch`
export const nxEntries = entries
export const nxItems: DiscoverItem[] = entries.map(e => ({ title: nxTitle(e.title), name: e.title, system: 'switch', notFound: true, otherChecked: true, cover: e.imageUrl, genres: e.info.Genre?.split(',').map(s => s.trim()) ?? [] }))
export function nxDetails(title: string): DiscoverDetails | undefined {
  const e = entries.find(e => nxTitle(e.title) === title)
  if (!e) return
  const info = e.info as Record<string, string | undefined>
  const file = e.files.find(f => f.type === 'base') as { size?: number } | undefined
  return { system: 'switch', onSteam: false, source: 'nxarchive', name: e.title, summary: '',
    downloadBytes: file?.size,
    platforms: ['Nintendo Switch'], genres: info.Genre?.split(',').map(s => s.trim()) ?? [], categories: [],
    developers: info.Developer ? [info.Developer] : [], publishers: info.Publisher ? [info.Publisher] : [],
    releaseDate: info['Release Date'], languages: info.Languages, header: e.imageUrl, cover: e.imageUrl,
    screenshots: [], trailers: [], free: false, comingSoon: false }
}
