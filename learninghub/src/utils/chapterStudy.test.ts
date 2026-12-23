import { describe, expect, it } from 'vitest'
import { chapterStudy } from './chapterStudy'

const raft = {
  id: 'raft',
  ebookId: 'distributed',
  title: 'Raft',
  estimatedReadTimeMins: 5,
  order: 2,
  contentMarkdown: [
    '# Raft',
    'Consensus allows a group of machines to agree.',
    '1. **Leader**: Replicates entries to followers.',
    '2. **Candidate**: Starts an election.',
    '- **Election Safety**: At most one leader per term.',
    '```',
    '- **Ignore**: Inside code',
    '```',
  ].join('\n'),
}

describe('Chapter study materials', () => {
  it('derives terms, unique choices, answers and recall cards from the active chapter', () => {
    const study = chapterStudy(raft)
    expect(study.summary).toMatch(/Consensus/)
    expect(study.cards.map(c => c.front)).toEqual(['Leader', 'Candidate', 'Election Safety'])
    expect(study.quiz).toHaveLength(3)
    for (const item of study.quiz) {
      expect(item.options.filter(x => x === item.correct)).toHaveLength(1)
      expect(raft.contentMarkdown).toContain(item.question)
    }
  })
  it('does not manufacture definitions or a quiz for plain prose', () => {
    const study = chapterStudy({ ...raft, contentMarkdown: 'A chapter with no defined terms.' })
    expect(study.cards).toEqual([])
    expect(study.quiz).toEqual([])
  })
})
