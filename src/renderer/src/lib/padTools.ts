// Mode manette : ce que partagent les onglets (envoi d'une commande, message, sons) pour réagir à une touche.
import type { useApp } from './app'
import type { PadStyle } from './gamepad'
import type { Sfx } from './sfx'

export interface PadTools {
  run: ReturnType<typeof useApp>['run']
  toast: ReturnType<typeof useApp>['toast']
  /** Son d'interface et son retour haptique. */
  play: (k: Sfx) => void
  style: PadStyle
}
