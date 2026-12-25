import { describe, it, expect } from 'vitest'
import { bookBlocks, bookPassages, findPassages } from './bookPassages'
const chapter = {
  ebookId: 'systems',
  id: 'raft',
  title: 'Raft',
  order: 2,
  estimatedReadTimeMins: 4,
  contentMarkdown:
    '# Raft\n## Node roles\n1. **Leader**: replicates entries.\n2. **Candidate**: starts elections.\n## Election safety\nOnly one leader can be elected per term.\n\nबहुमत के लिए मत चाहिए।',
}
describe('Book search', () => {
  it('maps a result to the rendered block even when a list spans lines', () => {
    const passages = bookPassages([chapter])
    const result = findPassages(passages, 'What is a candidate?')[0]
    expect(result.index).toBe(2)
    expect(bookBlocks(chapter.contentMarkdown)[result.index]).toContain('**Candidate**')
    expect(result.section).toBe('Node roles')
    expect(findPassages(passages, 'leader elected per term')[0].section).toBe('Election safety')
    expect(findPassages(passages, 'बहुमत क्या है')[0].text).toContain('मत चाहिए')
    expect(findPassages(passages, 'unrelated')).toEqual([])
  })
  it('keeps code blocks together and finds matches late in long paragraphs', () => {
    const code = '\x60\x60\x60ts\nconst a=1\n\nconst b=2\n\x60\x60\x60'
    const long = { ...chapter, contentMarkdown: code + '\n\n' + 'x'.repeat(2200) + ' solved' }
    expect(bookBlocks(long.contentMarkdown)).toHaveLength(2)
    expect(findPassages(bookPassages([long]), 'solved')[0]).toMatchObject({ id: 'raft', index: 1 })
  })
})
