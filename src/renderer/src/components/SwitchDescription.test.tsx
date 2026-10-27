// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { proseBlocks, SwitchDescription } from './SwitchDescription'
import type { DiscoverDetails } from '@shared/types'

afterEach(cleanup)
const base: DiscoverDetails = { source: 'igdb', name: 'Demo', summary: 'Explore the island.', storyline: 'Find the missing heroes.', genres: [], categories: [], developers: [], publishers: [], screenshots: [], trailers: [], onSteam: false, free: false, comingSoon: false }
describe('Switch descriptions', () => {
  it('separates the introduction and story without repeating the summary', () => {
    render(<SwitchDescription details={base} />)
    expect(screen.getAllByText(base.summary)).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'L’histoire' })).toBeTruthy()
    expect(screen.getByText(base.storyline!)).toBeTruthy()
  })
  it('prioritizes the formatted French source without mixing in the English summary', () => {
    render(<SwitchDescription details={{ ...base, presentationSource: 'steam', descriptionHtml: '<h3>Une aventure</h3><p>Découvrez une île mystérieuse.</p>' }} />)
    expect(screen.getByRole('heading', { name: 'Une aventure' })).toBeTruthy()
    expect(screen.queryByText(base.summary)).toBeNull()
  })
  it('splits long text into paragraphs while preserving all words', () => {
    const text = 'Explore a mysterious world and find all the secrets hidden in the forest. '.repeat(12).trim()
    const parts = proseBlocks(text)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.join(' ')).toBe(text)
  })
})
