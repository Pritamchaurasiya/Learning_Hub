import { useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react'
import type { EbookFlashcard } from '../../types/ebook'
import { Modal } from '../ui/Modal'

interface Props {
  isOpen: boolean
  onClose: () => void
  flashcards: EbookFlashcard[]
}

export function EbookFlashcardDeck({ isOpen, onClose, flashcards }: Props) {
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [mastered, setMastered] = useState<Set<string>>(() => new Set())
  const current = flashcards[index]
  if (!isOpen || !current) return null
  function go(next: number) {
    setFlipped(false)
    setIndex(next)
  }
  function grade(known: boolean) {
    const next = new Set(mastered)
    if (known) next.add(current.id)
    else next.delete(current.id)
    setMastered(next)
    go((index + 1) % flashcards.length)
  }
  return (
    <Modal isOpen title="Flashcards" onClose={onClose}>
      <p role="status" className="mb-3 text-sm">
        Card {index + 1} of {flashcards.length} · {mastered.size} mastered
      </p>
      <button
        onClick={() => setFlipped(!flipped)}
        className="flex w-full min-h-48 flex-col items-center justify-center gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-50 motion-safe:active:scale-[.99] transition-transform"
      >
        <span className="font-semibold [overflow-wrap:anywhere]">
          {flipped ? current.back : current.front}
        </span>
        <span className="inline-flex items-center gap-2 text-sm">
          <RotateCw size={15} />
          {flipped ? 'Show term' : 'Reveal answer'}
        </span>
      </button>
      {flipped && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm font-semibold">
          <button className="min-h-11 rounded-xl border" onClick={() => grade(false)}>
            Review again
          </button>
          <button
            className="min-h-11 rounded-xl bg-indigo-600 text-white"
            onClick={() => grade(true)}
          >
            Got it
          </button>
        </div>
      )}
      <div className="mt-2 flex justify-between text-sm">
        <button
          className="flex min-h-11 items-center disabled:opacity-50"
          onClick={() => go(index - 1)}
          disabled={!index}
        >
          <ChevronLeft size={16} /> Previous
        </button>
        <button
          className="flex min-h-11 items-center disabled:opacity-50"
          onClick={() => go(index + 1)}
          disabled={index === flashcards.length - 1}
        >
          Next <ChevronRight size={16} />
        </button>
      </div>
    </Modal>
  )
}
