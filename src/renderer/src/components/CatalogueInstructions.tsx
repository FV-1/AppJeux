import type { ReactNode } from 'react'
import type { RichBlock, RichRun } from '@shared/types'
import { useApp } from '../lib/app'

function Run({ run: [text, format, link] }: { run: RichRun }) {
  const { run } = useApp()
  let node: ReactNode = text
  if (format.includes('i')) node = <em>{node}</em>
  if (format.includes('b')) node = <strong>{node}</strong>
  if (/^https:\/\//.test(link)) node = <a href={link} onClick={e => (e.preventDefault(), run(window.api.openExternal(link)))}>{node}</a>
  return node
}

export function CatalogueInstructions({ blocks }: { blocks: RichBlock[] }) {
  return <div className="catalogue-instructions" style={{ display: 'flex', flexDirection: 'column', gap: 6, lineHeight: 1.55, userSelect: 'text' }}>
    {blocks.map((b, index) => {
      if (b.k === 'gap') return <div key={index} style={{ height: 8 }} />
      const runs = b.r.map((r, i) => <Run key={i} run={r} />)
      const style = { margin: 0, textAlign: (b.a || undefined) as 'center' | undefined, paddingLeft: b.n ? b.n * 18 : undefined }
      if (b.k === 'h') return <h3 key={index} style={style}>{runs}</h3>
      if (b.k === 'li') return <p key={index} style={{ ...style, paddingLeft: 14 + (b.n ?? 0) * 18 }}>• {runs}</p>
      return <p key={index} style={style}>{runs}</p>
    })}
  </div>
}
