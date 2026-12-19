import type { EbookChapter, EbookFlashcard } from '../types/ebook'

// Retain the author's sentences. Skip fenced code, headings and table syntax.
export function chapterPassages(text: string) {
  let inCode = false
  const lines: string[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('```')) {
      inCode = !inCode
      continue
    }
    if (inCode || !line || line.startsWith('#') || line.startsWith('|')) continue
    const prose = line
      .replace(/^[-*] /, '')
      .replaceAll('**', '')
      .replaceAll('`', '')
      .trim()
    if (prose.length > 22 && prose.length <= 850) lines.push(prose)
    if (lines.length === 16) break
  }
  return lines
}

export function chapterCards(chapter: EbookChapter): EbookFlashcard[] {
  const cards: EbookFlashcard[] = []
  const used = new Set<string>()
  for (const passage of chapterPassages(chapter.contentMarkdown)) {
    const candidates = passage.match(/\b[A-Za-z][A-Za-z-]{3,}\b/g) ?? []
    const term = [...candidates]
      .sort((a, b) => b.length - a.length)
      .find(word => !used.has(word.toLowerCase()))
    if (!term) continue
    used.add(term.toLowerCase())
    cards.push({
      id: `${chapter.id}-${cards.length}`,
      chapterId: chapter.id,
      front: passage.replaceAll(term, '____'),
      back: term,
      explanation: passage,
    })
    if (cards.length === 6) break
  }
  return cards
}
