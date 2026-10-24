// Manette PS5 (DualSense) en HID, comme le fait Steam : Chromium ne gère ni sa vibration, ni sa
// barre lumineuse, ni ses gâchettes adaptatives, et XInput ne concerne que les manettes Xbox.
//
// Rapport de sortie USB 0x02 (protocole documenté par le pilote Linux hid-playstation), octets
// comptés sans l'identifiant :
//   0 = drapeaux 0 (0x01 vibration compatible | 0x02 sélection haptique | 0x04 gâchette R2 | 0x08 L2)
//   1 = drapeaux 1 (0x04 barre lumineuse) · 2 = moteur droit (léger) · 3 = moteur gauche (fort)
//   10–20 = effet de R2 · 21–31 = effet de L2 · 38 = drapeaux 2 (0x02 réglage lumière | 0x04 vibration v2)
//   41 = réglage lumière · 44–46 = couleur de la barre lumineuse (R, V, B)
// Rapport d'entrée 0x01 : en USB (63 octets), boutons PS à l'octet 9 et batterie à l'octet 52 ; en
// Bluetooth simple (9 octets), bouton PS à l'octet 6, sans batterie.
// Bluetooth : le rapport de sortie 0x31 ferait passer la manette en mode étendu ; Windows ne lirait
// alors plus ses boutons jusqu'à la reconnexion. On n'envoie donc rien en Bluetooth.

const SONY = 0x054c
const USB_REPORT = 0x02
const BT_REPORT = 0x31

interface HidReportInfo {
  reportId: number
  items?: { reportSize: number; reportCount: number }[]
}
interface HidInputEvent extends Event {
  reportId: number
  data: DataView
}
interface HidDevice extends EventTarget {
  vendorId: number
  productName: string
  opened: boolean
  collections: { outputReports?: HidReportInfo[] }[]
  open(): Promise<void>
  sendReport(id: number, data: Uint8Array): Promise<void>
}
interface Hid extends EventTarget {
  getDevices(): Promise<HidDevice[]>
}

export type DualSenseLink = 'usb' | 'bluetooth' | 'none'

const hid = () => (navigator as Navigator & { hid?: Hid }).hid

function outputReport(d: HidDevice, id: number): HidReportInfo | undefined {
  for (const c of d.collections) {
    const r = c.outputReports?.find((x) => x.reportId === id)
    if (r) return r
  }
  return undefined
}

/** Taille (en octets, sans l'identifiant) d'un rapport de sortie, d'après le descripteur HID. */
const reportLength = (r: HidReportInfo) => Math.ceil((r.items ?? []).reduce((n, i) => n + i.reportSize * i.reportCount, 0) / 8)

async function find(): Promise<{ device: HidDevice; link: DualSenseLink } | null> {
  const devices = (await hid()?.getDevices().catch(() => [])) ?? []
  for (const d of devices.filter((x) => x.vendorId === SONY)) {
    if (outputReport(d, USB_REPORT)) return { device: d, link: 'usb' }
    if (outputReport(d, BT_REPORT)) return { device: d, link: 'bluetooth' }
  }
  return null
}

export async function dualSenseLink(): Promise<DualSenseLink> {
  return (await find())?.link ?? 'none'
}

/* ---------------- Connexion et lecture des boutons / de la batterie ---------------- */

export interface DualSenseStatus {
  link: DualSenseLink
  /** Charge en % (USB seulement). */
  battery?: number
  charging?: boolean
}

let status: DualSenseStatus = { link: 'none' }
const statusListeners = new Set<(s: DualSenseStatus) => void>()
const psListeners = new Set<() => void>()
let usb: { device: HidDevice; length: number } | null = null
let connecting: Promise<void> | null = null
const listened = new WeakSet<HidDevice>()

function setStatus(s: DualSenseStatus): void {
  if (s.link === status.link && s.battery === status.battery && s.charging === status.charging) return
  status = s
  statusListeners.forEach((f) => f(s))
}

/** Ouvre la manette (une fois) et écoute ses rapports d'entrée. */
function connect(): Promise<void> {
  connecting ??= (async () => {
    const found = await find()
    if (!found) {
      usb = null
      setStatus({ link: 'none' })
      return
    }
    const { device, link } = found
    if (!device.opened) await device.open()
    if (link === 'usb') {
      usb = { device, length: reportLength(outputReport(device, USB_REPORT)!) || 47 }
      out.lightSetup = true
    }
    setStatus({ ...status, link })
    if (listened.has(device)) return
    listened.add(device)
    let psDown = false
    device.addEventListener('inputreport', (ev) => {
      const { reportId, data } = ev as HidInputEvent
      if (reportId !== 0x01) return
      const long = data.byteLength >= 53
      const ps = long ? (data.getUint8(9) & 0x01) !== 0 : data.byteLength > 6 && (data.getUint8(6) & 0x01) !== 0
      if (ps && !psDown) psListeners.forEach((f) => f())
      psDown = ps
      if (long) {
        const b = data.getUint8(52)
        const state = b >> 4
        setStatus({ link: 'usb', battery: state === 2 ? 100 : Math.min(100, (b & 0x0f) * 10 + 5), charging: state === 1 })
      }
    })
  })()
    .catch(() => undefined)
    .finally(() => (connecting = null))
  return connecting
}

let watching = false
function watch(): void {
  if (watching) return
  watching = true
  void connect()
  const h = hid()
  h?.addEventListener('connect', () => void connect())
  h?.addEventListener('disconnect', () => {
    usb = null
    setStatus({ link: 'none' })
    void connect()
  })
}

/** Suit l'état de la DualSense (liaison, batterie). Renvoie la fonction de désabonnement. */
export function onDualSenseStatus(cb: (s: DualSenseStatus) => void): () => void {
  watch()
  statusListeners.add(cb)
  cb(status)
  return () => statusListeners.delete(cb)
}

/** Appui sur le bouton PS (fonctionne aussi quand un jeu est au premier plan). */
export function onPsButton(cb: () => void): () => void {
  watch()
  psListeners.add(cb)
  return () => psListeners.delete(cb)
}

async function usbDevice(): Promise<{ device: HidDevice; length: number } | null> {
  if (!usb) await connect()
  return usb
}

/* ---------------- Rapports de sortie (USB) ---------------- */
//
// Un seul état de sortie (moteurs, barre lumineuse, gâchette) et un seul envoi à la fois : deux
// rapports envoyés en même temps peuvent être refusés, et si le refusé était l'arrêt des moteurs la
// manette vibrait sans fin. Chaque rapport porte désormais l'état complet, un échec est réessayé, et
// un garde-fou coupe toute vibration qui dure trop longtemps.

const out = {
  strong: 0,
  weak: 0,
  light: null as [number, number, number] | null,
  /** Libère la barre lumineuse de son animation bleue (une fois par connexion). */
  lightSetup: true,
  /** Résistance des gâchettes R2 et L2 (0 = relâchées). */
  right: 0,
  left: 0,
  triggerDirty: false
}
let dirty = false
let writing = false
let motorsStop: ReturnType<typeof setTimeout> | null = null
const MAX_RUMBLE_MS = 1500

function buildFrame(length: number): { data: Uint8Array; sentTrigger: boolean; sentSetup: boolean } {
  const d = new Uint8Array(length)
  d[0] = 0x03 // moteurs toujours renseignés : un rapport perdu est corrigé par le suivant
  d[2] = out.weak
  d[3] = out.strong
  if (length > 38) d[38] = 0x04
  const sentTrigger = out.triggerDirty
  if (sentTrigger) {
    d[0] |= 0x04 | 0x08
    // Effet « résistance continue » (mode 0x01) : position de départ puis force, pour R2 (10–20) et L2 (21–31).
    for (const [at, force] of [
      [10, out.right],
      [21, out.left]
    ] as const) {
      if (force <= 0) continue
      d[at] = 0x01
      d[at + 1] = 0x40 // dès le premier quart de la course
      d[at + 2] = Math.round(Math.min(1, force) * 255)
    }
  }
  const sentSetup = !!out.light && out.lightSetup
  if (out.light && length > 46) {
    d[1] = 0x04
    d[44] = out.light[0]
    d[45] = out.light[1]
    d[46] = out.light[2]
    if (sentSetup) {
      d[38] |= 0x02
      d[41] = 0x02
    }
  }
  return { data: d, sentTrigger, sentSetup }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Envoie l'état courant ; les changements faits pendant un envoi partent juste après, en un seul rapport. */
function flush(): void {
  dirty = true
  if (!writing) void writer()
}

async function writer(): Promise<void> {
  writing = true
  let failures = 0
  try {
    while (dirty) {
      dirty = false
      const u = await usbDevice()
      if (!u) return
      const { data, sentTrigger, sentSetup } = buildFrame(u.length)
      try {
        await u.device.sendReport(USB_REPORT, data)
        failures = 0
        if (sentTrigger) out.triggerDirty = false
        if (sentSetup) out.lightSetup = false
      } catch {
        if (++failures > 6) {
          usb = null // manette débranchée : on la recherchera au prochain appel
          return
        }
        dirty = true
        await sleep(25)
      }
    }
  } finally {
    writing = false
  }
}

function setMotors(strength: number, ms: number): void {
  const strong = Math.round(Math.min(1, Math.max(0, strength)) * 255)
  out.strong = strong
  out.weak = Math.round(strong * 0.8)
  if (motorsStop) clearTimeout(motorsStop)
  motorsStop = setTimeout(
    () => {
      motorsStop = null
      out.strong = 0
      out.weak = 0
      flush()
    },
    Math.min(ms, MAX_RUMBLE_MS)
  )
  flush()
}

/** Coupe tout de suite les moteurs (fenêtre fermée, mode manette quitté…). */
export function dualSenseStop(): void {
  if (motorsStop) clearTimeout(motorsStop)
  motorsStop = null
  if (!out.strong && !out.weak) return
  out.strong = 0
  out.weak = 0
  flush()
}
window.addEventListener('beforeunload', dualSenseStop)
window.addEventListener('blur', dualSenseStop)

/**
 * Impulsion brève pour la navigation : elle remplace la précédente au lieu de s'ajouter à une
 * file, pour qu'un défilement rapide ne fasse pas bourdonner la manette en continu.
 */
export async function dualSensePulse(ms: number, strength: number): Promise<boolean> {
  if (!(await usbDevice())) return false
  setMotors(strength, ms)
  return true
}

/** Fait vibrer une DualSense branchée en USB. Renvoie false si aucune (ou si elle est en Bluetooth). */
export async function dualSenseRumble(ms: number, strength: number): Promise<boolean> {
  if (!(await usbDevice())) return false
  setMotors(strength, ms)
  await sleep(Math.min(ms, MAX_RUMBLE_MS))
  return true
}

/** Couleur de la barre lumineuse. */
export async function dualSenseLight(r: number, g: number, b: number): Promise<boolean> {
  out.light = [r, g, b]
  if (!(await usbDevice())) return false
  flush()
  return true
}

/**
 * Gâchettes adaptatives : résistance continue (`force` 0–1) dès le premier quart de la course, ou relâchées (0).
 * `both` : L2 aussi, sinon R2 seule. Renvoie false sans DualSense branchée en USB.
 */
export async function dualSenseTrigger(force: number, both = false): Promise<boolean> {
  out.right = force
  out.left = both ? force : 0
  out.triggerDirty = true
  if (!(await usbDevice())) return false
  flush()
  return true
}

/** Durcit L2 et R2 quelques secondes pour vérifier les gâchettes adaptatives, et explique un échec. */
export async function testTriggers(toast: (text: string, error?: boolean) => void): Promise<void> {
  if (await dualSenseTrigger(1, true)) {
    toast('Appuie sur L2 et R2 : elles doivent résister pendant 8 secondes')
    setTimeout(() => void dualSenseTrigger(0), 8000)
    return
  }
  const link = await dualSenseLink()
  toast(
    link === 'bluetooth'
      ? 'Ta DualSense est en Bluetooth : branche-la en USB pour les gâchettes adaptatives.'
      : 'Aucune DualSense branchée en USB : les gâchettes adaptatives ne concernent que la manette PS5.',
    true
  )
}
