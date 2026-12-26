import React, { useState, useEffect, useCallback, useId } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { RotateCw, Sparkles, Brain, AlertCircle, Bookmark, Clock, Zap } from 'lucide-react'
import type { SpacedCard, ReviewGrade } from '../../types/revision'
import { revisionService } from '../../services/revisionService'
import { MathRenderer } from '../MathRenderer'

interface SpacedRepetitionCardProps {
  card: SpacedCard
  onReview: (grade: ReviewGrade) => void
  isSubmitting?: boolean
  className?: string
}

export const SpacedRepetitionCard: React.FC<SpacedRepetitionCardProps> = ({
  card,
  onReview,
  isSubmitting = false,
  className = '',
}) => {
  const contentId = useId()
  const [revealed, setRevealed] = useState<string | null>(null)
  const isFlipped = revealed === card.id
  const previews = revisionService.calculateReviewPreviews(card)

  const handleFlip = useCallback(() => {
    setRevealed(previous => (previous === card.id ? null : card.id))
  }, [card.id])

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isSubmitting)
        return
      if (
        e.target instanceof Element &&
        e.target.closest('input,textarea,select,button,a,[contenteditable],[role="dialog"]')
      )
        return

      if (e.code === 'Space') {
        e.preventDefault()
        handleFlip()
      } else if (isFlipped && !isSubmitting) {
        if (e.key === '1') onReview(1)
        else if (e.key === '2') onReview(2)
        else if (e.key === '3')
          onReview(4) // Good
        else if (e.key === '4') onReview(5) // Easy
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleFlip, isFlipped, isSubmitting, onReview])

  const getCardTypeBadge = () => {
    switch (card.card_type) {
      case 'MISTAKE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            <AlertCircle className="w-3.5 h-3.5" /> Mistake Remediation
          </span>
        )
      case 'FORMULA':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Zap className="w-3.5 h-3.5" /> Key Formula
          </span>
        )
      case 'CONCEPT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
            <Brain className="w-3.5 h-3.5" /> Core Concept
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
            <Bookmark className="w-3.5 h-3.5" /> Question Recall
          </span>
        )
    }
  }

  const retentionPct = Math.round((card.retention_probability ?? 1.0) * 100)

  return (
    <div className={`w-full max-w-2xl mx-auto select-none ${className}`}>
      <div
        className="group flex min-h-[280px] w-full cursor-pointer flex-col gap-5 rounded-3xl border border-indigo-200 bg-white p-4 shadow-sm outline-none focus-visible:ring-4 focus-visible:ring-indigo-400 dark:border-indigo-900 dark:bg-gray-900 sm:min-h-[340px] sm:p-7 [overflow-wrap:anywhere]"
        onClick={handleFlip}
        role="button"
        tabIndex={0}
        aria-label={
          isFlipped
            ? 'Card back showing answer. Show question'
            : 'Card front showing question. Show answer'
        }
        aria-describedby={contentId}
        aria-expanded={isFlipped}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            handleFlip()
          }
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {getCardTypeBadge()}
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {card.repetitions || card.last_reviewed_at ? `${retentionPct}% Retention` : 'New card'}
          </span>
        </div>
        <div id={contentId} aria-live="polite" className="my-auto min-w-0 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
            {isFlipped ? 'Answer' : card.topic}
          </p>
          <div className="text-lg font-bold leading-relaxed text-gray-900 dark:text-white sm:text-xl">
            <MathRenderer text={isFlipped ? card.back : card.front} />
          </div>
          {isFlipped && card.explanation && card.explanation !== card.back && (
            <div className="border-l-2 border-indigo-300 pl-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              <MathRenderer text={card.explanation} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {card.interval_days}d interval
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 group-hover:underline dark:text-indigo-300">
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isFlipped ? 'Show question' : 'Show answer'}
          </span>
        </div>
      </div>

      {/* Review Grading Control Bar (Visible when flipped) */}
      <AnimatePresence>
        {isFlipped && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="mt-6 p-4 rounded-3xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {previews.map(preview => (
                <button
                  key={preview.grade}
                  disabled={isSubmitting}
                  onClick={() => onReview(preview.grade)}
                  className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all duration-200 active:scale-95 disabled:opacity-50 ${preview.color}`}
                >
                  <span className="text-sm font-extrabold flex items-center gap-1">
                    {preview.label}
                  </span>
                  <span className="text-[11px] font-bold opacity-75 mt-0.5">
                    +{preview.sublabel}
                  </span>
                  <span className="text-[9px] font-mono opacity-50 mt-1 uppercase tracking-wider">
                    Key [{preview.grade === 4 ? '3' : preview.grade === 5 ? '4' : preview.grade}]
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
