import type { FC } from 'react'
import {
  Search,
  X,
  Target,
  Activity,
  Trophy,
  Sparkles,
  BrainCircuit,
  ShieldCheck,
  DownloadCloud,
  GraduationCap,
} from 'lucide-react'

export interface TestFilterState {
  mode: string
  difficulty: string
  aiMode: string
  exam?: string
}

export interface TestFilterBarProps {
  selectedModePill: string
  onSelectModePill: (pillId: string, updates: { mode: string; aiMode: string }) => void
  searchQuery: string
  onSearchChange: (query: string) => void
  filter: TestFilterState
  onFilterChange: (updates: Partial<TestFilterState>) => void
  offlineCount?: number
  availableExams?: string[]
}

const DEFAULT_EXAMS = [
  'UPSC Civil Services',
  'SSC CGL / CHSL',
  'IBPS PO / SBI PO (Banking)',
  'Railways RRB NTPC',
  'NEET UG',
  'NDA / CDS (Defence)',
  'CUET UG',
  'CAT / MBA',
  'GATE CS',
  'JEE Main',
  'Software Engineering Core',
]

export const TestFilterBar: FC<TestFilterBarProps> = ({
  selectedModePill,
  onSelectModePill,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
  offlineCount = 0,
  availableExams = DEFAULT_EXAMS,
}) => {
  const modePills = [
    { id: 'all', label: 'All Modes', icon: Target, mode: '', ai: '' },
    {
      id: 'pyq',
      label: 'Exam PYQs',
      icon: GraduationCap,
      mode: 'pyq',
      ai: '',
    },
    {
      id: 'adaptive',
      label: 'Adaptive',
      icon: Activity,
      mode: 'adaptive',
      ai: '',
    },
    { id: 'contest', label: 'Contests', icon: Trophy, mode: 'contest', ai: '' },
    {
      id: 'practice',
      label: 'Practice',
      icon: Sparkles,
      mode: 'practice',
      ai: '',
    },
    { id: 'ai', label: 'AI tests', icon: BrainCircuit, mode: '', ai: 'ai_required' },
    {
      id: 'non_ai',
      label: 'Question bank',
      icon: ShieldCheck,
      mode: '',
      ai: 'no_ai',
    },
    {
      id: 'offline',
      label: `Offline Ready (${offlineCount})`,
      icon: DownloadCloud,
      mode: '',
      ai: '',
    },
  ]

  return (
    <div data-testid="test-filter-bar" className="w-full">
      {/* Modality Filter Selector */}
      <div
        role="tablist"
        aria-label="Filter by test modality"
        className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:flex-wrap"
        onKeyDown={event => {
          const tabs = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
          )
          const active = tabs.indexOf(event.target as HTMLButtonElement)
          if (active < 0) return
          const step = {
            ArrowLeft: -1,
            ArrowRight: 1,
            Home: -active,
            End: tabs.length - 1 - active,
          }[event.key]
          if (step === undefined) return
          event.preventDefault()
          const target = tabs[(active + step + tabs.length) % tabs.length]
          target.focus()
          target.click()
        }}
      >
        {modePills.map(m => {
          const isSelected = selectedModePill === m.id
          return (
            <button
              key={m.id}
              role="tab"
              type="button"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              data-testid={`mode-pill-${m.id}`}
              onClick={() => {
                onSelectModePill(m.id, { mode: m.mode, aiMode: m.ai })
              }}
              className={`min-h-11 px-2 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 leading-tight [overflow-wrap:anywhere] transition-colors motion-safe:active:scale-[.98] xl:px-3 ${
                isSelected
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25 ring-1 ring-blue-500/50 font-bold'
                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/60 border border-gray-200 dark:border-gray-700'
              }`}
            >
              <m.icon aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>{m.label}</span>
            </button>
          )
        })}
      </div>

      {/* Search and Dropdowns Bar */}
      {selectedModePill !== 'pyq' && (
        <div className="flex flex-col xl:flex-row gap-3 mb-5">
          <div className="min-w-0 flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              aria-label="Search tests"
              data-testid="test-search-input"
              placeholder="Search tests or exams…"
              value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              className="w-full min-h-11 pl-10 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent text-base sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                data-testid="clear-search-btn"
                onClick={() => onSearchChange('')}
                className="absolute right-0 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:max-w-[70%]">
            {availableExams.length > 0 && (
              <select
                data-testid="exam-filter-select"
                value={filter.exam || ''}
                onChange={e => onFilterChange({ exam: e.target.value })}
                className="min-w-0 w-full max-w-full min-h-11 px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs sm:text-sm"
                aria-label="Filter by exam"
              >
                <option value="">All Exams</option>
                {availableExams.map(ex => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            )}

            {/* Mode Filter */}
            <select
              data-testid="mode-filter-select"
              value={filter.mode}
              onChange={e => onFilterChange({ mode: e.target.value })}
              className="min-w-0 w-full max-w-full min-h-11 px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs sm:text-sm"
              aria-label="Filter by mode"
            >
              <option value="">All Modes</option>
              <option value="pyq">Official PYQ Shifts</option>
              <option value="practice">Practice</option>
              <option value="mock">Mock</option>
              <option value="timed_challenge">Timed Challenge</option>
              <option value="adaptive">Adaptive CAT</option>
              <option value="contest">Contest Arena</option>
            </select>

            {/* Difficulty Filter */}
            <select
              data-testid="difficulty-filter-select"
              value={filter.difficulty}
              onChange={e => onFilterChange({ difficulty: e.target.value })}
              className="min-w-0 w-full max-w-full min-h-11 px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs sm:text-sm"
              aria-label="Filter by difficulty"
            >
              <option value="">All Difficulties</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>

            {/* AI Policy Filter */}
            <select
              data-testid="ai-mode-filter-select"
              value={filter.aiMode}
              onChange={e => onFilterChange({ aiMode: e.target.value })}
              className="min-w-0 w-full max-w-full min-h-11 px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-xs sm:text-sm"
              aria-label="Filter by AI Policy"
            >
              <option value="">All Engines</option>
              <option value="no_ai">Question bank</option>

              <option value="ai_required">AI Required</option>
            </select>
          </div>
        </div>
      )}
    </div>
  )
}
