// Éléments communs aux pages de jeu (Bibliothèque et Découvrir) : matériel du PC et Config requise.
import { useEffect, useState } from 'react'
import type { HardwareInfo, RequirementRow, Requirements } from '@shared/types'
import { checkForRow, formatRatio, kindOf, verdict, type CheckKind, type Confidence, type Level, type Verdict } from '@shared/compat'
import { Icon } from './Icon'

let hwCache: Promise<HardwareInfo> | null = null
let hwValue: HardwareInfo | null = null

/** Matériel du PC, détecté une seule fois par session. */
const hwListeners = new Set<(h: HardwareInfo) => void>()

/** Relit l'espace libre des disques (après un téléchargement, une désinstallation) et prévient les écrans ouverts. */
export function refreshDisks(): Promise<HardwareInfo> {
  return window.api.hardware(true).then((h) => {
    hwValue = h
    for (const fn of hwListeners) fn(h)
    return h
  })
}

/** Matériel du PC ; `fresh` : relit l'espace libre des disques à l'ouverture (page Stockage). */
export function useHardware(fresh = false): HardwareInfo | null {
  // Déjà connu : affiché dès le premier rendu, sans second passage.
  const [hw, setHw] = useState<HardwareInfo | null>(hwValue)
  useEffect(() => {
    hwListeners.add(setHw)
    if (fresh) void refreshDisks().catch(() => undefined)
    else if (!hwValue) {
      hwCache ??= window.api.hardware().then((h) => (hwValue = h))
      void hwCache.then(setHw)
    }
    return () => {
      hwListeners.delete(setHw)
    }
  }, [fresh])
  return hw
}

/** Disque à comparer au stockage requis : celui du jeu s'il est connu, sinon celui qui a le plus de place. */
function diskFor(hw: HardwareInfo, drive?: string) {
  const d = drive ? hw.disks.find((x) => x.mount.toUpperCase() === drive.slice(0, 2).toUpperCase()) : undefined
  return d ?? [...hw.disks].sort((a, b) => b.freeGb - a.freeGb)[0]
}

export const LEVEL_TEXT: Record<Level, { label: string; short: string; cls: string; icon: string }> = {
  rec: { label: 'Ton PC atteint la config recommandée', short: 'Recommandée', cls: 'ok', icon: '✓' },
  min: { label: 'Ton PC atteint seulement le minimum', short: 'Minimum', cls: 'warn', icon: '!' },
  below: { label: 'Ton PC est en dessous du minimum', short: 'Insuffisant', cls: 'bad', icon: '✕' },
  unknown: { label: 'Config requise trop vague pour juger', short: 'Non évaluable', cls: 'none', icon: '?' }
}

const CONFIDENCE_TEXT: Record<Confidence, string> = {
  high: 'Fiabilité élevée : processeur et carte graphique identifiés des deux côtés.',
  medium: 'Fiabilité moyenne : une partie des exigences est vague (nombre de cœurs, mémoire vidéo…).',
  low: 'Fiabilité faible : les exigences ne citent aucun modèle comparable.'
}

const KIND_TEXT: Record<CheckKind, string> = {
  gpu: 'Carte graphique',
  vram: 'Mémoire vidéo',
  cpu: 'Processeur',
  ram: 'Mémoire vive',
  storage: 'Espace disque',
  ssd: 'Type de disque',
  os: 'Windows',
  directx: 'DirectX'
}

/** Verdict « Ton PC peut-il le faire tourner ? ». `installed` : l'espace disque n'est pas évalué. */
export function usePcVerdict(req: Requirements | undefined, opts: { drive?: string; installed?: boolean }): Verdict | null {
  const hw = useHardware()
  if (!req || !hw) return null
  const disk = diskFor(hw, opts.drive)
  const o = opts.installed ? { installed: true, ssd: disk?.ssd } : { freeGb: disk?.freeGb, ssd: disk?.ssd }
  // La Config requise est analysée une fois : chaque mise à jour de l'état redessine toutes les jaquettes.
  const key = JSON.stringify([req, o])
  let v = verdicts.get(key)
  if (!v) {
    if (verdicts.size > 2000) verdicts.clear()
    v = verdict(req, hw, o)
    verdicts.set(key, v)
  }
  return v
}

/** Verdicts déjà calculés (le matériel ne change pas pendant la session). */
const verdicts = new Map<string, Verdict>()

export function VerdictBadge({ level }: { level: Level }) {
  const t = LEVEL_TEXT[level]
  return (
    <span className={'verdict ' + t.cls}>
      <span className="verdict-icon">{t.icon}</span>
      {t.short}
    </span>
  )
}

/** Ce que le PC a, pour une ligne de la Config requise. */
function mine(label: string, hw: HardwareInfo | null, drive?: string): string {
  if (!hw) return '…'
  const kind = kindOf(label)
  if (kind === 'cpu') return hw.cpu.replace(/\s+/g, ' ').trim() + (hw.cpuCores ? ` · ${hw.cpuCores} cœurs` : '')
  if (kind === 'ram') return `${hw.ramGb} Go`
  if (kind === 'gpu') return hw.gpu + (hw.vramGb ? ` · ${hw.vramGb} Go` : '')
  if (kind === 'directx') return 'Selon ta carte graphique'
  if (kind === 'storage') {
    const d = diskFor(hw, drive)
    return d ? `${d.freeGb} Go libres sur ${d.mount}${d.ssd === true ? ' (SSD)' : d.ssd === false ? ' (HDD)' : ''}` : '—'
  }
  if (kind === 'os') return hw.os
  return '—'
}

/** Détail du verdict, composant par composant. */
function VerdictDetails({ v }: { v: Verdict }) {
  return (
    <ul className="verdict-details">
      {v.checks.map((c) => (
        <li key={c.kind}>
          <span className={'verdict-icon ' + LEVEL_TEXT[c.level].cls}>{LEVEL_TEXT[c.level].icon}</span>
          <span className="vd-kind">{KIND_TEXT[c.kind]}</span>
          <span className="vd-have">{c.have}</span>
          <span className="vd-need">
            {c.min && <span>Min. : {c.min}</span>}
            {c.rec && <span>Reco. : {c.rec}</span>}
            {!c.min && !c.rec && <span className="dim">Non précisé</span>}
          </span>
          <span className="vd-ratio">
            {c.ratio != null ? (
              <span className={c.ratio >= 1 ? 'up' : 'down'} title="Puissance de ton PC par rapport à l'exigence minimale">
                {formatRatio(c.ratio)}
              </span>
            ) : c.confidence === 'medium' ? (
              <span className="dim" title="Jugé sur une exigence générique (cœurs, fréquence)">
                ≈
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Config requise minimale / recommandée, avec la colonne « Ton PC » et le verdict détaillé. */
export function RequirementsTable({ req, drive, installed, openDetails = false }: { req: Requirements; drive?: string; installed?: boolean; openDetails?: boolean }) {
  const hw = useHardware()
  const v = usePcVerdict(req, { drive, installed })
  const [details, setDetails] = useState(openDetails)
  const labels: string[] = []
  for (const r of [...req.minimum, ...req.recommended]) if (!labels.includes(r.label)) labels.push(r.label)
  const val = (rows: RequirementRow[], label: string) => rows.find((r) => r.label === label)?.value ?? '—'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {v && (
        <div className={'verdict-banner ' + LEVEL_TEXT[v.level].cls}>
          <div className="row" style={{ gap: 14 }}>
            <span className="verdict-icon big">{LEVEL_TEXT[v.level].icon}</span>
            <span className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <b>{LEVEL_TEXT[v.level].label}</b>
              <span className="muted" style={{ fontSize: 13 }}>
                {CONFIDENCE_TEXT[v.confidence]}
              </span>
            </span>
            <button className="btn btn-sm" aria-expanded={details} onClick={() => setDetails(!details)}>
              Pourquoi ce verdict ?
              <Icon name="chevron" size={15} className={details ? 'flip' : ''} />
            </button>
          </div>
          {details && <VerdictDetails v={v} />}
        </div>
      )}
      <div className="req-box">
        <table className="req selectable">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Minimale</th>
              <th scope="col">Recommandée</th>
              <th scope="col" className="me">
                Ton PC
              </th>
            </tr>
          </thead>
          <tbody>
            {labels.map((label) => {
              const c = v ? checkForRow(v, label) : undefined
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{val(req.minimum, label)}</td>
                  <td>{val(req.recommended, label)}</td>
                  <td className="me">
                    {label === 'Note' ? (
                      ''
                    ) : (
                      <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                        {c && c.level !== 'unknown' && (
                          <span className={'verdict-icon ' + LEVEL_TEXT[c.level].cls} title={LEVEL_TEXT[c.level].short}>
                            {LEVEL_TEXT[c.level].icon}
                          </span>
                        )}
                        <span>{mine(label, hw, drive)}</span>
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
