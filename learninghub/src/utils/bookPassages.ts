import type { EbookChapter } from '../types/ebook'

// Reading position, search and study tools use the same block numbering.
export function bookBlocks(contentMarkdown: string) {
  // Keep numbered lists and fenced code (including empty lines) intact.
  const blocks: string[] = []
  let lines: string[] = []
  let kind = ''
  const flush = () => {
    if (lines.length) blocks.push(lines.join('\n'))
    lines = []
    kind = ''
  }
  for (const raw of contentMarkdown.split(/\r?\n/)) {
    const line = raw.trim()
    if (kind === 'code') {
      lines.push(raw)
      if (line.startsWith('```')) flush()
      continue
    }
    if (!line) {
      flush()
      continue
    }
    if (/^#{1,6}\s/.test(line) || line === '---') {
      flush()
      blocks.push(line)
      continue
    }
    const next = line.startsWith('```')
      ? 'code'
      : /^\d+\.\s/.test(line)
        ? 'numbered'
        : /^[-*]\s/.test(line)
          ? 'bullets'
          : line.startsWith('> ')
            ? 'quote'
            : 'text'
    if (next !== kind) flush()
    kind = next
    lines.push(line)
  }
  flush()
  return blocks
}

const tokens = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
const common = new Set(
  'what how why when which is are in to of for or does do and a an the this chapter explain about tell me kya hai ka ki ke ko mein se aur kaise kyu kya क्या क्यों है हैं का की के कैसे को से और में'.split(
    ' '
  )
)

export function bookPassages(chapters: EbookChapter[]) {
  return chapters.flatMap(chapter => {
    let section = chapter.title
    return bookBlocks(chapter.contentMarkdown).flatMap((block, index) => {
      const heading = /^#{1,6}\s+/.test(block)
      if (heading) section = block.replace(/^#+\s+/, '')
      if (heading || block === '---') return []
      const clean = block
        .replace(/\*\*|\x60/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      // Long paragraphs must not bury a match outside the tutor's context window.
      return (clean.match(/.{1,420}(?:\s|$)|.{1,420}/gu) ?? []).map(text => ({
        id: chapter.id,
        chapter: chapter.title,
        index,
        section,
        text: text.trim(),
        words: new Set(tokens(text)),
        heading: new Set(tokens(section)),
      }))
    })
  })
}
export type Passage = ReturnType<typeof bookPassages>[number]

export function findPassages(passages: Passage[], question: string, limit = 12) {
  const terms = [...new Set(tokens(question).filter(word => !common.has(word)))].slice(0, 24)
  if (!terms.length) return []
  const phrase = terms.join(' ')
  return passages
    .map(p => {
      let score = 0
      for (const term of terms) {
        if (p.words.has(term)) score += 5
        else if (term.length > 3 && p.text.toLowerCase().includes(term)) score += 2
        if (p.heading.has(term)) score += 2
      }
      if (terms.length > 1 && p.text.toLowerCase().includes(phrase)) score += 5
      return { p, score }
    })
    .filter(hit => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(hit => hit.p)
}
