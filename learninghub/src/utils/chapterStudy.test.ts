import { describe, expect, it } from 'vitest'
import { chapterPassages, chapterCards } from './chapterStudy'

describe('Study tools', () => {
  it('builds recall prompts from the current text and ignores headings and code', () => {
    const sentence = 'A network partition can separate servers.'
    const contentMarkdown =
      '# First chapter\n' + sentence + '\n```\nignore this very long code comment\n```'
    expect(chapterPassages(contentMarkdown)).toEqual([sentence])
    const [card] = chapterCards({
      id: 'one',
      ebookId: 'book',
      contentMarkdown,
      order: 1,
      title: 'Chapter',
      estimatedReadTimeMins: 2,
    })
    expect(card.chapterId).toBe('one')
    expect(card.front.split('____').join(card.back)).toBe(sentence)
  })
})
