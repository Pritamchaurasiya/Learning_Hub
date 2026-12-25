import { useMemo, useState, useDeferredValue } from 'react'
import { Search } from 'lucide-react'
import type { EbookChapter } from '../../types/ebook'
import { bookPassages, findPassages } from '../../utils/bookPassages'
import { Modal } from '../ui/Modal'

export function BookSearch({
  chapters,
  onClose,
  onJump,
}: {
  chapters: EbookChapter[]
  onClose: () => void
  onJump: (id: string, index: number) => void
}) {
  const [input, setInput] = useState('')
  const query = useDeferredValue(input.trim())
  const index = useMemo(() => bookPassages(chapters), [chapters])
  const hits = useMemo(() => findPassages(index, query), [index, query])
  return (
    <Modal isOpen onClose={onClose} title="Search this book" size="lg">
      <label className="flex items-center gap-2 border rounded-xl px-3 focus-within:ring-2 focus-within:ring-indigo-500">
        <Search size={17} aria-hidden="true" />
        <input
          className="w-full min-w-0 min-h-11 bg-transparent text-base outline-none"
          type="search"
          autoFocus
          aria-label="Search passages"
          placeholder="Find a term or phrase"
          maxLength={140}
          value={input}
          onChange={e => setInput(e.target.value)}
        />
      </label>
      <p className="my-3 text-sm text-slate-600 dark:text-slate-300" role="status">
        {!query
          ? 'Search all chapters on this device.'
          : hits.length
            ? 'Best matches · Select a passage to read it.'
            : 'No matches. Try a term from the book.'}
      </p>
      <div className="space-y-2">
        {hits.map((hit, i) => (
          <button
            key={i}
            onClick={() => onJump(hit.id, hit.index)}
            className="block w-full rounded-xl bg-slate-50 p-3 text-left text-sm leading-6 [overflow-wrap:anywhere] hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950"
          >
            <span className="block text-xs font-bold text-indigo-700 dark:text-indigo-300">
              {hit.chapter}
            </span>
            <strong className="block my-1">{hit.section}</strong>
            {hit.text}
          </button>
        ))}
      </div>
    </Modal>
  )
}
