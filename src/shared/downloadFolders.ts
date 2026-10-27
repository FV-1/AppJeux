import type { Settings } from './types'

export const switchGamesFolder = (settings: Pick<Settings, 'emulation'>): string => settings.emulation?.folders.find(f => f.system === 'switch')?.path ?? ''
export const downloadFolderFor = (settings: Pick<Settings, 'emulation' | 'downloadFolder'>, sourceId: string): string => sourceId.startsWith('nx:') ? switchGamesFolder(settings) : settings.downloadFolder
