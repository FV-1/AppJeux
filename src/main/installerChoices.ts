import { existsSync, readFileSync, rmSync } from 'node:fs'

export interface InstallerChoices { padStartup?: boolean }

export function takeInstallerChoices(file: string): InstallerChoices | null {
  if (!existsSync(file)) return null
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? { padStartup: (value as InstallerChoices).padStartup === true } : null
  } catch {
    return null
  } finally {
    rmSync(file, { force: true })
  }
}
