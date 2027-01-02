import React, { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  BrainCircuit,
  ChevronDown,
  ShieldAlert,
  HelpCircle,
  Lightbulb,
  CheckCircle2,
} from 'lucide-react'
import {
  DistractorDeconstructionService,
  DistractorDeconstruction,
} from '../../services/distractorDeconstructionService'
import { Badge } from '../ui/Badge'

export interface DistractorDeconstructionCardProps {
  questionText: string
  selectedOptionText: string
  correctOptionText: string
  topic?: string
  explanation?: string
  timeSpentSeconds?: number
  defaultExpanded?: boolean
  className?: string
}

export const DistractorDeconstructionCard: React.FC<DistractorDeconstructionCardProps> = ({
  questionText,
  selectedOptionText,
  correctOptionText,
  topic,
  explanation,
  timeSpentSeconds,
  defaultExpanded = false,
  className = '',
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)

  const deconstruction: DistractorDeconstruction = useMemo(() => {
    return DistractorDeconstructionService.deconstructMistake({
      questionText,
      selectedOptionText,
      correctOptionText,
      topic,
      explanation,
      timeSpentSeconds,
    })
  }, [questionText, selectedOptionText, correctOptionText, topic, explanation, timeSpentSeconds])

  const severityBadge = useMemo(() => {
    switch (deconstruction.trapSeverity) {
      case 'CRITICAL':
        return (
          <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800 text-[10px] font-bold">
            Critical Trap
          </Badge>
        )
      case 'HIGH':
        return (
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[10px] font-bold">
            High-Frequency Distractor
          </Badge>
        )
      default:
        return (
          <Badge className="bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 text-[10px] font-bold">
            Cognitive Distractor
          </Badge>
        )
    }
  }, [deconstruction.trapSeverity])

  return (
    <div
      className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
        isExpanded
          ? 'bg-gradient-to-br from-indigo-50/70 via-white to-purple-50/70 dark:from-indigo-950/30 dark:via-gray-900/90 dark:to-purple-950/30 border-indigo-200 dark:border-indigo-800/70 shadow-sm'
          : 'bg-indigo-50/40 hover:bg-indigo-50/70 dark:bg-indigo-950/20 dark:hover:bg-indigo-950/30 border-indigo-100 dark:border-indigo-900/40'
      } ${className}`}
    >
      {/* Header bar / Toggle Button */}
      <button
        type="button"
        onClick={() => setIsExpanded(prev => !prev)}
        aria-expanded={isExpanded}
        className="w-full text-left p-3.5 sm:p-4 flex items-center justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-2xl"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0 shadow-xs">
            <BrainCircuit className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
                Distractor Deconstruction:
              </span>
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                {deconstruction.trapTitle}
              </span>
              {severityBadge}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
              {isExpanded
                ? 'Deconstructing why this wrong option was created and why you picked it.'
                : "Click to unpack the examiner's trap mechanism and golden recovery rule."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-block text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
            {isExpanded ? 'Hide Analysis' : 'Unpack Trap'}
          </span>
          <motion.div animate={{ rotate: isExpanded ? 180 : 0 }} transition={{ duration: 0.2 }}>
            <ChevronDown className="w-4 h-4 text-gray-400" />
          </motion.div>
        </div>
      </button>

      {/* Expanded Content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
            className="border-t border-indigo-100 dark:border-indigo-900/50 p-4 sm:p-5 space-y-4"
          >
            {/* Root Cause & Examiner Intent Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl bg-white/80 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700/60 shadow-2xs">
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-xs mb-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Why You Selected This Option</span>
                </div>
                <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                  {deconstruction.cognitiveRootCause}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white/80 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700/60 shadow-2xs">
                <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 font-bold text-xs mb-1.5">
                  <HelpCircle className="w-4 h-4" />
                  <span>Examiner Trap Strategy</span>
                </div>
                <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                  {deconstruction.distractorDesignRationale}
                </p>
              </div>
            </div>

            {/* Golden Rule Banner */}
            <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 block mb-0.5">
                    Golden Rule To Avoid This Trap
                  </span>
                  <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                    &ldquo;{deconstruction.goldenRule}&rdquo;
                  </p>
                </div>
              </div>
            </div>

            {/* Diagnostic Self-Check */}
            <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-gray-600 dark:text-gray-300">
                <strong className="text-gray-800 dark:text-gray-200">
                  Self-Verification Check:{' '}
                </strong>
                {deconstruction.recommendedVerificationCheck}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
