import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown, Target } from 'lucide-react'
import { useLearningContextStore } from '../../stores/useLearningContextStore'
import { ExamSelectorModal } from './ExamSelectorModal'

interface ExamContextBadgeProps {
  className?: string
  compact?: boolean
}

export const ExamContextBadge: React.FC<ExamContextBadgeProps> = ({
  className = '',
  compact = false,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const activeExam = useLearningContextStore(s => s.activeExam)
  const subjectIds = useLearningContextStore(s => s.subjectIds)
  const isConfigured = useLearningContextStore(s => s.isConfigured)
  const isTechTrack = useLearningContextStore(s =>
    typeof s.isTechTrack === 'function' ? s.isTechTrack() : false
  )

  const examName = activeExam?.name || 'Select Target Exam'

  return (
    <>
      <motion.button
        type="button"
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.97 }}
        onClick={() => setIsModalOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isModalOpen}
        aria-label={`Target exam, ${examName}. Change study focus.`}
        className={`group inline-flex items-center gap-2 px-3 min-h-11 rounded-xl border border-indigo-200/80 bg-white/80 hover:bg-indigo-50 transition-colors dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 ${className}`}
      >
        <Target aria-hidden="true" size={18} className="text-indigo-600 dark:text-indigo-300" />
        <div className="flex flex-col text-left">
          <div className="flex items-center gap-1">
            <span className="font-extrabold tracking-tight truncate max-w-[120px] sm:max-w-[170px] text-xs">
              {examName}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-400 group-hover:translate-y-0.5 transition-all shrink-0" />
          </div>

          {!compact && isConfigured && (
            <span className="text-[10px] font-bold text-indigo-600/90 dark:text-indigo-400/90 leading-none tracking-tight">
              {isTechTrack ? '💻 Tech Track' : '🎯 Exam Track'} •{' '}
              {subjectIds.length > 0
                ? `${subjectIds.length} ${subjectIds.length === 1 ? 'subject' : 'subjects'}`
                : 'Calibrated'}
            </span>
          )}
        </div>
      </motion.button>

      <ExamSelectorModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  )
}
