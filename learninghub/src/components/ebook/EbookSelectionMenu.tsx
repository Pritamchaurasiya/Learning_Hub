import { Sparkles, MessageSquare, Volume2 } from 'lucide-react'
import type { HighlightColor } from '../../types/ebook'

interface Props {
  position: { x: number; y: number } | null
  onHighlight: (color: HighlightColor) => void
  onExplainAI: () => void
  onAddNote: () => void
  onTTSSelection: () => void
  onClose: () => void
}

const COLORS: Array<{ id: HighlightColor; bg: string; title: string }> = [
  { id: 'yellow', bg: 'bg-amber-400', title: 'Core Insight' },
  { id: 'green', bg: 'bg-emerald-400', title: 'Definition & Formula' },
  { id: 'blue', bg: 'bg-sky-400', title: 'Implementation Detail' },
  { id: 'coral', bg: 'bg-rose-400', title: 'Exam Trap' },
  { id: 'purple', bg: 'bg-purple-400', title: 'Open Question' },
]

export function EbookSelectionMenu({
  position,
  onHighlight,
  onExplainAI,
  onAddNote,
  onTTSSelection,
  onClose,
}: Props) {
  if (!position) return null

  return (
    <div
      role="group"
      aria-label="Selection tools"
      style={{ bottom: `max(1rem,env(safe-area-inset-bottom))` }}
      className="fixed left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white rounded-2xl p-2 shadow-2xl border border-slate-700 flex flex-wrap justify-center items-center gap-1 w-[calc(100%-1rem)] max-w-lg [&_button]:min-h-11 [&_button]:min-w-11"
    >
      {/* Color Swatches */}
      <div className="flex justify-center items-center gap-1 w-full sm:w-auto">
        {COLORS.map(c => (
          <button
            key={c.id}
            title={c.title}
            onClick={() => onHighlight(c.id)}
            className="grid place-items-center rounded-lg hover:bg-slate-800"
          >
            <span className={`block w-6 h-6 rounded-full ${c.bg}`} />
          </button>
        ))}
      </div>

      {/* Action Buttons */}
      <button
        onClick={onExplainAI}
        className="px-2.5 py-1.5 rounded-xl hover:bg-slate-800 text-xs font-bold text-indigo-300 hover:text-indigo-200 flex items-center gap-1 transition-colors"
        title="Explain selected paragraph with AI"
      >
        <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
        <span>Explain AI</span>
      </button>

      <button
        onClick={onAddNote}
        className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
        title="Attach note"
      >
        <MessageSquare className="w-4 h-4" />
      </button>

      <button
        onClick={onTTSSelection}
        className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
        title="Read aloud"
      >
        <Volume2 className="w-4 h-4" />
      </button>
      <button aria-label="Close selection tools" onClick={onClose}>
        ✕
      </button>
    </div>
  )
}
