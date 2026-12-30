import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Sparkles, Brain, ArrowRight, X, Code2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { useLearningContextStore } from '../../stores/useLearningContextStore'

export const ExamTrackAdvisoryBanner: React.FC = () => {
  const navigate = useNavigate()
  const activeExam = useLearningContextStore(s => s.activeExam)
  const isTechTrack = useLearningContextStore(s =>
    typeof s.isTechTrack === 'function' ? s.isTechTrack() : false
  )
  const setTrackMode = useLearningContextStore(s => s.setTrackMode)

  const [dismissed, setDismissed] = useState(false)

  // Only display when student is in non-tech / exam prep mode
  if (isTechTrack || dismissed) {
    return null
  }

  const examName = activeExam?.name || 'Competitive Exams'

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        className="mb-6 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-amber-500/10 border border-indigo-200/80 dark:border-indigo-800/60 shadow-lg backdrop-blur-xl relative overflow-hidden"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-500/25 shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                  Target Exam: {examName}
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400 hidden sm:inline">•</span>
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 hidden sm:inline">
                  Coding Notice
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-gray-900 dark:text-white mt-1">
                Looking for {examName} Mock Tests & Previous Year Papers?
              </h3>
              <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5 max-w-2xl leading-relaxed">
                This section contains LeetCode-style Software Engineering & Data Structures (DSA)
                coding problems. If you are preparing for <strong>{examName}</strong>, your curated
                exam mock tests, PYQ paper banks, and syllabus blueprints are waiting in{' '}
                <strong>Tests A+</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
            <Button
              size="sm"
              variant="primary"
              onClick={() => navigate('/tests-a')}
              className="text-xs font-bold gap-1.5 shadow-md shadow-indigo-500/20"
            >
              <Brain className="w-3.5 h-3.5" />
              Go to {examName} Mocks & PYQs
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void setTrackMode('TECH_CAREER')}
              className="text-xs font-bold gap-1"
              title="Switch to Software & Coding Track permanently"
            >
              <Code2 className="w-3.5 h-3.5 text-indigo-500" />I Want to Learn Coding
            </Button>

            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-1.5 rounded-xl hover:bg-gray-200/60 dark:hover:bg-slate-800/60 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  )
}
