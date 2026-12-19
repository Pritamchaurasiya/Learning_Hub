import { Link } from 'react-router-dom'
import { Modal } from '../ui/Modal'
import type { EbookChapter } from '../../types/ebook'
import { chapterCards, chapterPassages } from '../../utils/chapterStudy'

interface Props {
  isOpen: boolean
  onClose: () => void
  chapter: EbookChapter
  onOpenFlashcards: () => void
}

export function EbookAIStudyTools({ isOpen, onClose, chapter, onOpenFlashcards }: Props) {
  if (!isOpen) return null
  const lines = chapterPassages(chapter.contentMarkdown).slice(0, 4)
  const cards = chapterCards(chapter)
  const prompt = `Help me study ${chapter.title}. Explain the main ideas in the passage below and then ask one practice question at a time.\n\n${lines.join('\n')}`
  return (
    <Modal title="Study this chapter" isOpen={isOpen} onClose={onClose} size="lg">
      <div className="space-y-5 pb-3 text-sm text-slate-800 dark:text-slate-100 [overflow-wrap:anywhere]">
        <h3 className="text-lg font-bold">{chapter.title}</h3>
        <div className="flex flex-wrap gap-2">
          {!!cards.length && (
            <button
              type="button"
              className="min-h-11 rounded-xl bg-indigo-600 px-4 font-semibold text-white"
              onClick={onOpenFlashcards}
            >
              Practice {cards.length} cards
            </button>
          )}
          <Link
            className="inline-flex min-h-11 items-center rounded-xl border border-indigo-400 px-4 font-semibold"
            to="/ai-tutor"
            state={{ initialPrompt: prompt }}
          >
            Quiz me in AI Tutor
          </Link>
        </div>
        {!!lines.length && (
          <section>
            <h4 className="mb-3 font-semibold">Passages to review</h4>
            <ul className="list-disc space-y-3 pl-5 leading-6">
              {lines.map((line, index) => (
                <li key={`${index}-${line.slice(0, 12)}`}>{line}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  )
}
