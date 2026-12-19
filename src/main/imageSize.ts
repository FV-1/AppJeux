// Proportions d'une image enregistrée (jaquette horizontale ou verticale), lues par Electron.
import { existsSync } from 'node:fs'
import { nativeImage } from 'electron'
import { localPathOf } from './images'

/** Image locale plus large que haute (au-delà de 5 %). Image distante, absente ou illisible : non. */
export function isWideImage(url: string): boolean {
  const path = localPathOf(url)
  if (!path || !existsSync(path)) return false
  const { width, height } = nativeImage.createFromPath(path).getSize()
  return width > 0 && width > height * 1.05
}
