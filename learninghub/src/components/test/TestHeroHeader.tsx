import { memo } from 'react'
import { Link } from 'react-router-dom'
import { History, Plus, Sparkles, UploadCloud } from 'lucide-react'

export interface TestHeroHeaderProps {
  count?: number
  onOpenImportModal: () => void
  onOpenManualModal: () => void
  onOpenAIModal: () => void
  onLaunchBlitz?: () => void
}

export const TestHeroHeader = memo(function TestHeroHeader({
  count,
  onOpenImportModal,
  onOpenManualModal,
  onOpenAIModal,
}: TestHeroHeaderProps) {
  return (
    <header className="mb-6 rounded-2xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-800 p-4 text-white shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">Tests A+</h1>
        <Link
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 text-sm font-semibold hover:bg-white/20 focus-visible:ring-2"
          to="/tests-a-history"
        >
          <History size={16} aria-hidden="true" /> History
        </Link>
      </div>
      <p className="mt-2 text-sm text-indigo-100">
        {count === 0
          ? 'Try a different filter or create a test.'
          : 'Choose a test. Return anytime to review your results.'}
      </p>
      <div className="mt-4 flex gap-2 overflow-x-auto text-xs font-semibold whitespace-nowrap sm:flex-wrap sm:text-sm">
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-indigo-950 hover:bg-indigo-50"
          onClick={onOpenManualModal}
        >
          <Plus size={16} />
          Create Custom Test
        </button>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 hover:bg-white/20"
          onClick={onOpenAIModal}
        >
          <Sparkles size={16} />
          AI Custom Mock
        </button>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 hover:bg-white/20"
          onClick={onOpenImportModal}
        >
          <UploadCloud size={16} />
          Import Questions
        </button>
      </div>
    </header>
  )
})
