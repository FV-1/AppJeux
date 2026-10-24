// Overlay des statistiques en jeu : petite fenêtre transparente toujours au premier plan, traversée par les clics,
// qui ne prend jamais le focus (le jeu garde le clavier et la manette). Page autonome sans framework, mise à jour
// une fois par seconde ; les mesures (compteurs de Windows, PresentMon pour les FPS) ne tournent que pendant
// l'affichage.
//
// Limite : une fenêtre ne peut pas passer devant un jeu en plein écran exclusif ; elle s'affiche devant les jeux
// en fenêtré et en plein écran fenêtré (sans bordure).
import { BrowserWindow, screen } from 'electron'
import { freemem, totalmem } from 'node:os'
import type { OverlayItemKey, OverlayItemSetting, Settings } from '@shared/types'
import type { FpsMeter, FpsSample } from './fps'
import { statsQuery, statsRunning, statsWatch, type LiveStats } from './xinput'

const WIDTH = 340
const HEIGHT = 560
const MARGIN = 18
const FPS_ITEMS: OverlayItemKey[] = ['fps', 'frametime', 'fpsMinMax', 'fpsAvg', 'fpsLows']

export interface OverlayDeps {
  settings: () => Settings
  /** Partie en cours : nom affiché et début de la Session. */
  session: () => { name: string; startedAt: number } | null
  /** Programmes du jeu en cours (vide sans partie). */
  processes: () => Promise<{ pid: number; name: string }[]>
  /** Batterie de la manette Xbox, si une est branchée sans fil. */
  battery: () => Promise<{ type: number; level: number } | null>
  fps: FpsMeter
  /** Session Windows autorisée à mesurer les FPS et PresentMon présent. */
  fpsReady: () => Promise<{ installed: boolean; allowed: boolean }>
}

/** Ce que reçoit la page à chaque seconde. */
export interface OverlayFrame extends Partial<LiveStats> {
  game?: string
  sessionSec?: number
  clock: string
  ramUsed: number
  ramTotal: number
  battery?: number
  fps?: FpsSample
  /** Pourquoi les FPS manquent : à activer dans les Paramètres, en attente d'images, droits refusés. */
  fpsNote?: string
  items: Record<OverlayItemKey, OverlayItemSetting>
  layout: Settings['overlayLayout']
  corner: Settings['overlayPosition']
  scale: number
  opacity: number
}

export class Overlay {
  private win: BrowserWindow | null = null
  private timer: NodeJS.Timeout | null = null
  private ticks = 0
  private busy = false
  private batteryPct: number | undefined
  private fpsReady: { installed: boolean; allowed: boolean } = { installed: false, allowed: false }
  visible = false

  constructor(private deps: OverlayDeps) {}

  toggle(): boolean {
    if (this.visible) this.hide()
    else this.show()
    return this.visible
  }

  show(): void {
    if (this.visible) return
    this.visible = true
    const w = this.window()
    this.place(w)
    // showInactive : le jeu garde le focus ; « screen-saver » passe devant les fenêtres toujours au premier plan.
    w.setAlwaysOnTop(true, 'screen-saver')
    w.showInactive()
    void statsRunning(true)
    void this.deps.fpsReady().then((r) => (this.fpsReady = r), () => undefined)
    this.ticks = 0
    void this.tick()
    this.timer = setInterval(() => void this.tick(), 1000)
  }

  hide(): void {
    if (!this.visible) return
    this.visible = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.win?.hide()
    this.deps.fps.stop()
    void statsRunning(false)
    void statsWatch([])
  }

  /** Réglages changés : appliqués tout de suite si l'overlay est affiché. */
  refresh(): void {
    if (this.visible && this.win) {
      this.place(this.win)
      void this.deps.fpsReady().then((r) => (this.fpsReady = r), () => undefined)
      void this.tick()
    }
  }

  destroy(): void {
    this.hide()
    this.win?.destroy()
    this.win = null
  }

  private window(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    const w = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      // « toolbar » : absente d'Alt+Tab sous Windows.
      type: 'toolbar',
      paintWhenInitiallyHidden: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
    })
    w.setIgnoreMouseEvents(true)
    w.setVisibleOnAllWorkspaces(true)
    void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE))
    this.win = w
    return w
  }

  /** Coin choisi de l'écran où se trouve la souris (dans un jeu : l'écran du jeu), à la taille demandée. */
  private place(w: BrowserWindow): void {
    const s = this.deps.settings()
    const scale = Math.min(1.6, Math.max(0.8, s.overlayScale || 1))
    const width = Math.round((s.overlayLayout === 'line' ? 900 : WIDTH) * scale)
    const height = Math.round((s.overlayLayout === 'line' ? 60 : HEIGHT) * scale)
    const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const corner = s.overlayPosition
    const x = corner.endsWith('left') ? a.x + MARGIN : a.x + a.width - width - MARGIN
    const y = corner.startsWith('top') ? a.y + MARGIN : a.y + a.height - height - MARGIN
    w.setBounds({ x: Math.round(x), y: Math.round(y), width, height })
  }

  private async tick(): Promise<void> {
    if (!this.visible || this.busy || !this.win) return
    this.busy = true
    try {
      const s = this.deps.settings()
      const session = this.deps.session()
      const wantFps = FPS_ITEMS.some((k) => s.overlayItems[k]?.show)
      // Programmes du jeu revus toutes les 5 s : un jeu peut relancer son exécutable (lanceur puis jeu).
      if (this.ticks % 5 === 0) {
        const procs = session ? await this.deps.processes().catch(() => []) : []
        await statsWatch(procs.map((p) => p.pid))
        if (wantFps && this.fpsReady.installed && this.fpsReady.allowed && procs.length) this.deps.fps.start(procs.map((p) => p.name))
        else this.deps.fps.stop()
      }
      if (this.ticks % 10 === 0 && s.overlayItems.battery?.show) {
        const b = await this.deps.battery().catch(() => null)
        this.batteryPct = b && b.type > 1 ? Math.round((b.level / 3) * 100) : undefined
      }
      this.ticks++
      const fps = this.deps.fps.sample() ?? undefined
      const fpsNote = !wantFps || fps
        ? undefined
        : !session
          ? 'pendant une partie'
          : !this.fpsReady.installed || this.deps.fps.state === 'denied' || !this.fpsReady.allowed
            ? 'à activer : Paramètres › Overlay'
            : 'en attente du jeu'
      const stats = await statsQuery()
      const frame: OverlayFrame = {
        ...(stats ?? {}),
        game: session?.name,
        sessionSec: session ? Math.floor((Date.now() - session.startedAt) / 1000) : undefined,
        clock: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        ramUsed: totalmem() - freemem(),
        ramTotal: totalmem(),
        battery: this.batteryPct,
        fps,
        fpsNote,
        items: s.overlayItems,
        layout: s.overlayLayout,
        corner: s.overlayPosition,
        scale: Math.min(1.6, Math.max(0.8, s.overlayScale || 1)),
        opacity: Math.min(1, Math.max(0, s.overlayOpacity ?? 0.74))
      }
      if (this.visible && this.win && !this.win.isDestroyed()) await this.win.webContents.executeJavaScript(`render(${JSON.stringify(frame)})`, false).catch(() => undefined)
    } finally {
      this.busy = false
    }
  }
}

/** Page de l'overlay : HTML, CSS et script en ligne, rien à charger. */
const PAGE = String.raw`<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; background: transparent; overflow: hidden; user-select: none; }
  body { display: flex; font: 600 12.5px/1.3 'Segoe UI Variable Text', 'Segoe UI', sans-serif; color: #f1f3f8; }
  body.top-left { align-items: flex-start; justify-content: flex-start; }
  body.top-right { align-items: flex-start; justify-content: flex-end; }
  body.bottom-left { align-items: flex-end; justify-content: flex-start; }
  body.bottom-right { align-items: flex-end; justify-content: flex-end; }
  #root { transform-origin: top left; }
  body.top-right #root { transform-origin: top right; } body.bottom-left #root { transform-origin: bottom left; } body.bottom-right #root { transform-origin: bottom right; }
  .panel { width: 310px; padding: 12px 14px; border-radius: 14px; background: rgba(11, 13, 18, var(--bg)); }
  .head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #5be0a4; flex: none; }
  .dot.idle { background: #9aa3b5; }
  .name { flex: 1; min-width: 0; font-weight: 700; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .muted { color: #9aa3b5; }
  .num { font-variant-numeric: tabular-nums; }
  .row { display: grid; grid-template-columns: 52px 1fr auto; align-items: center; gap: 8px; margin-top: 7px; }
  .row.graph { grid-template-columns: 52px 1fr 92px; }
  .label { color: #9aa3b5; font-size: 11px; font-weight: 800; letter-spacing: .8px; }
  .value { text-align: right; white-space: nowrap; }
  .value small { color: #9aa3b5; font-weight: 600; }
  .big { font-size: 22px; font-weight: 800; letter-spacing: -.5px; }
  .big small { font-size: 11px; letter-spacing: .5px; margin-left: 3px; }
  svg { width: 100%; height: 26px; display: block; }
  .bar { height: 5px; border-radius: 3px; background: rgba(255, 255, 255, .08); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 3px; background: #8f7bff; }
  .ok { color: #5be0a4; } .warn { color: #f7c467; } .bad { color: #ff8fa3; }
  .note { color: #9aa3b5; font-size: 11px; font-weight: 600; }
  .line { display: flex; align-items: center; gap: 14px; padding: 7px 14px; border-radius: 10px; white-space: nowrap; font-size: 13px; background: rgba(11, 13, 18, var(--bg)); }
  .line b { font-weight: 800; }
  .line .k { color: #9aa3b5; font-size: 11px; font-weight: 800; letter-spacing: .6px; margin-right: 4px; }
  .foot { display: flex; justify-content: space-between; gap: 10px; margin-top: 9px; font-size: 11px; color: #9aa3b5; }
</style></head>
<body class="top-left"><div id="root"></div>
<script>
  const hist = { cpu: [], gpu: [] }
  const N = 60
  const pct = (v) => (v == null || v < 0 ? '—' : Math.round(v) + ' %')
  const go = (b) => (b / 1024 ** 3).toFixed(1).replace('.', ',') + ' Go'
  const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : v.toFixed(d || 0).replace('.', ','))
  const tone = (v) => (v >= 90 ? 'bad' : v >= 70 ? 'warn' : 'ok')
  const hms = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0') }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  function spark(list, color, max, count) {
    const n = count || N
    const top = Math.max(max || 0, ...list, 1)
    const pts = list.map((v, i) => ((i + n - list.length) * (100 / (n - 1))).toFixed(1) + ',' + (25 - Math.max(0, Math.min(top, v)) / top * 23).toFixed(1)).join(' ')
    return '<svg viewBox="0 0 100 26" preserveAspectRatio="none"><polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>'
  }
  function push(list, v) { if (v == null || v < 0) return; list.push(v); if (list.length > N) list.shift() }
  function row(label, cls, mode, graph, value) {
    return '<div class="row' + (mode === 'graph' ? ' graph' : '') + '"><span class="label">' + label + '</span>' + (mode === 'graph' ? graph : '<span></span>') + '<span class="value num ' + (cls || '') + '">' + value + '</span></div>'
  }
  window.render = (d) => {
    document.body.className = d.corner
    document.body.style.setProperty('--bg', d.opacity)
    const root = document.getElementById('root')
    root.style.transform = 'scale(' + d.scale + ')'
    push(hist.cpu, d.cpu); push(hist.gpu, d.gpu)
    const it = d.items, f = d.fps, on = (k) => it[k] && it[k].show
    const gameCpu = d.game && d.gameCpu != null ? ' <small>jeu ' + Math.round(d.gameCpu) + ' %</small>' : ''
    const gameGpu = d.game && d.gameGpu != null ? ' <small>jeu ' + Math.round(d.gameGpu) + ' %</small>' : ''
    if (d.layout === 'line') {
      const parts = []
      if (on('session') && d.game) parts.push('<span class="muted num">' + hms(d.sessionSec) + '</span>')
      else if (on('clock')) parts.push('<span class="muted num">' + d.clock + '</span>')
      if (on('fps')) parts.push('<span><span class="k">FPS</span><b class="num">' + (f ? fmt(f.fps) : '—') + '</b></span>')
      if (on('frametime') && f) parts.push('<span><span class="k">MS</span><b class="num">' + fmt(f.frametime, 1) + '</b></span>')
      if (on('fpsLows') && f) parts.push('<span><span class="k">1 %</span><b class="num">' + fmt(f.low1) + '</b></span>')
      if (on('cpu')) parts.push('<span><span class="k">CPU</span><b class="num ' + tone(d.cpu) + '">' + pct(d.cpu) + '</b></span>')
      if (on('gpu')) parts.push('<span><span class="k">GPU</span><b class="num ' + tone(d.gpu) + '">' + pct(d.gpu) + '</b></span>')
      if (on('vram') && d.vram) parts.push('<span><span class="k">VRAM</span><b class="num">' + go(d.vram) + '</b></span>')
      if (on('ram')) parts.push('<span><span class="k">RAM</span><b class="num">' + go(d.ramUsed) + '</b></span>')
      root.innerHTML = '<div class="line">' + parts.join('') + '</div>'
      return
    }
    let html = '<div class="panel">'
    const time = on('session') && d.game ? hms(d.sessionSec) : on('clock') ? d.clock : ''
    html += '<div class="head"><span class="dot' + (d.game ? '' : ' idle') + '"></span><span class="name">' + esc(d.game || 'Aucune partie en cours') + '</span><span class="muted num">' + time + '</span></div>'
    if (on('fps')) {
      const value = f ? '<span class="big">' + fmt(f.fps) + '<small>FPS</small></span>' : '— <small>' + (d.fpsNote || '') + '</small>'
      html += row('FPS', '', f ? it.fps.mode : 'text', f ? spark(f.fpsHistory, '#8f7bff', 60) : '', value)
    }
    if (on('frametime') && f) html += row('FRAME', '', it.frametime.mode, spark(f.frametimes, '#f7c467', 33.4, 120), fmt(f.frametime, 1) + ' <small>ms</small>')
    if (on('fpsMinMax') && f) html += row('MIN/MAX', '', 'text', '', fmt(f.min) + ' <small>/</small> ' + fmt(f.max))
    if (on('fpsAvg') && f) html += row('MOY.', '', 'text', '', fmt(f.avg) + ' <small>FPS</small>')
    if (on('fpsLows') && f) html += row('LOWS', '', 'text', '', fmt(f.low1) + ' <small>1 %</small> · ' + fmt(f.low01) + ' <small>0,1 %</small>')
    if (on('cpu')) html += row('CPU', tone(d.cpu), it.cpu.mode, spark(hist.cpu, '#8f7bff', 100), pct(d.cpu) + gameCpu)
    if (on('gpu')) html += row('GPU', tone(d.gpu), it.gpu.mode, spark(hist.gpu, '#5be0a4', 100), pct(d.gpu) + gameGpu)
    if (on('vram') && d.vram) html += row('VRAM', '', 'text', '', go(d.vram))
    if (on('ram')) html += '<div class="row graph"><span class="label">RAM</span><div class="bar"><i style="width:' + (d.ramUsed / d.ramTotal * 100).toFixed(0) + '%"></i></div><span class="value num">' + go(d.ramUsed) + ' <small>/ ' + Math.round(d.ramTotal / 1024 ** 3) + '</small></span></div>'
    if (on('gameRam') && d.game && d.gameRam) html += row('JEU', '', 'text', '', go(d.gameRam) + ' <small>RAM</small>')
    const foot = [on('clock') && on('session') && d.game ? d.clock : '', on('battery') && d.battery != null ? 'Manette ' + d.battery + ' %' : ''].filter(Boolean)
    if (foot.length) html += '<div class="foot"><span>' + foot[0] + '</span><span>' + (foot[1] || '') + '</span></div>'
    root.innerHTML = html + '</div>'
  }
</script></body></html>`
