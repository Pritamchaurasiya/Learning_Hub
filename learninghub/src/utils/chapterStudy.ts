import type { EbookChapter, EbookFlashcard } from '../types/ebook'

const plain = (line: string) =>
  line
    .replace(/^(?:[-*]|\d+\.)\s+/, '')
    .replace(/\*\*|\x60|\$/g, '')
    .trim()

// Only use material present in this chapter, even when the AI service is unavailable.
export function chapterStudy(chapter: EbookChapter) {
  const terms = new Map<string, string>()
  const excerpts = new Set<string>()
  const add = (term: string, meaning: string) => {
    if (term && term.length <= 90 && meaning && !terms.has(term) && terms.size < 20)
      terms.set(term, meaning)
  }
  for (const entry of chapter.glossary ?? []) add(entry.term, entry.definition)
  let code = false
  for (const raw of chapter.contentMarkdown.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('```')) {
      code = !code
      continue
    }
    if (code || !line || /^(?:#|>|---|\$\$)/.test(line)) continue
    const text = plain(line)
    if (text.length > 18 && !text.endsWith(':') && excerpts.size < 6) excerpts.add(text)
    const entry = line.replace(/^(?:[-*]|\d+\.)\s+/, '')
    const parts = entry.match(/^\*\*([^*]+)\*\*\s*(?::|—|–|is\s+|means\s+|refers to\s+)(.+)$/i)
    if (parts) add(plain(parts[1]), plain(parts[2]))
    else if (/^(?:[-*]|\d+\.)\s+/.test(line)) {
      const separator = text.indexOf(': ')
      if (separator > 1) add(text.slice(0, separator), text.slice(separator + 2))
    }
  }
  const definitions = Array.from(terms, ([term, definition]) => ({ term, definition }))
  const [first, ...rest] = excerpts
  const summary = chapter.summary || first || chapter.title
  const keyTakeaways = chapter.keyTakeaways?.length ? chapter.keyTakeaways : rest.slice(0, 4)
  const cards: EbookFlashcard[] = definitions.map(({ term, definition }, index) => ({
    id: `${chapter.id}-${index}`,
    chapterId: chapter.id,
    front: term,
    back: definition,
    explanation: '',
  }))
  const quiz =
    definitions.length < 2
      ? []
      : definitions
          .slice(0, 5)
          .map(({ term, definition }, index) => {
            const others = definitions
              .filter(entry => entry.term !== term && entry.definition !== definition)
              .slice(0, 3)
              .map(entry => entry.term)
            const options = [...others]
            options.splice((index * 3 + 1) % (options.length + 1), 0, term)
            return {
              question: definition,
              correct: term,
              options,
              explanation: `${term} — ${definition}`,
            }
          })
          .filter(item => item.options.length > 1)
  return { summary, keyTakeaways, definitions, cards, quiz }
}
