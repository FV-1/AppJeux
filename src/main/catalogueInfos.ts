import type { CatalogueInfo } from '@shared/types'
import infos from '../../data/catalogue-infos.json'

const key = (title: string) => title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

const byId = new Map(Object.entries(infos as unknown as Record<string, CatalogueInfo>))
const byTitle = new Map([...byId.values()].map(info => [key(info.title), info]))

export const catalogueInfo = (title: string): CatalogueInfo | undefined => byTitle.get(key(title))

export function launchHint(sourceId: string): string | undefined {
  if (sourceId.startsWith('nx:')) return undefined
  return byId.get(sourceId.split(':')[0])?.launch
}
