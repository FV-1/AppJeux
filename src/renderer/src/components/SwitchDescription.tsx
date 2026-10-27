import type { DiscoverDetails } from '@shared/types'
import { Description } from './Description'

/** Répartit le texte IGDB en paragraphes sans changer son contenu. */
export function proseBlocks(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).flatMap(paragraph => {
    if (paragraph.length < 450 || paragraph.includes('\n')) return [paragraph]
    const sentences = [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(paragraph)].map(s => s.segment.trim()).filter(Boolean)
    const blocks: string[] = []
    let block = ''
    for (const sentence of sentences) {
      if (block && block.length + sentence.length > 450) { blocks.push(block); block = '' }
      block += (block ? ' ' : '') + sentence
    }
    if (block) blocks.push(block)
    return blocks
  })
}

export function SwitchDescription({ details: d }: { details: DiscoverDetails }) {
  const steam = d.presentationSource === 'steam' && !!d.descriptionHtml
  const paragraphs = proseBlocks(d.summary || (d.source === 'igdb' && !d.storyline ? d.description ?? '' : ''))
  return <article className="switch-about">
    <header className="switch-about-heading"><span className="label-up">Présentation</span><h2>À propos du jeu</h2></header>
    {steam ? <Description html={d.descriptionHtml} /> : <>
      {(paragraphs.length > 0 || !d.storyline) && <Description summary={paragraphs[0]} text={paragraphs.slice(1).join('\n\n')} empty="La présentation de ce jeu n’est pas encore disponible." />}
      {d.storyline && d.storyline.trim() !== d.summary.trim() && <section className="switch-story"><h3>L’histoire</h3><Description text={proseBlocks(d.storyline).join('\n\n')} /></section>}
    </>}
    {(steam || d.source === 'igdb') && <footer className="switch-about-source">{steam ? 'Présentation française : Steam · version PC du même jeu' : 'Présentation : IGDB · texte original'}</footer>}
  </article>
}
