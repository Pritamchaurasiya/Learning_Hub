import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { BrainCircuit, Sparkles, CalendarClock, Brain, Target, ArrowRight } from 'lucide-react'
import { Card } from './ui/Card'
import { analyticsService } from '../services/analyticsService'
import { Skeleton } from './ui/Skeleton'

export default function AILearningEngine() {
  const navigate = useNavigate()
  const {
    data: recommendationsRes,
    isLoading: isLoadingRecs,
    isError: isErrorRecs,
    refetch: refetchRecs,
  } = useQuery({
    queryKey: ['ai-recommendations'],
    queryFn: () => analyticsService.getRecommendations(),
  })

  const {
    data: spacedRepetitionRes,
    isLoading: isLoadingSr,
    isError: isErrorSr,
    refetch: refetchSr,
  } = useQuery({
    queryKey: ['ai-spaced-repetition'],
    queryFn: () => analyticsService.getSpacedRepetitionSchedule(),
  })

  const recommendations = recommendationsRes?.data ?? []
  const srSchedule = spacedRepetitionRes?.data ?? []

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI Recommendations */}
        <Card className="p-6 bg-gradient-to-br from-indigo-900 via-purple-900 to-indigo-950 border-none shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-10">
            <Sparkles className="w-48 h-48 text-white" />
          </div>
          <div className="relative z-10">
            <h3 className="text-xl font-black text-white flex items-center gap-3 mb-6">
              <BrainCircuit className="w-6 h-6 text-purple-400" />
              Cognitive Recommendations
            </h3>

            {isLoadingRecs ? (
              <div className="space-y-4">
                <Skeleton className="h-20 w-full rounded-2xl bg-white/10" />
                <Skeleton className="h-20 w-full rounded-2xl bg-white/10" />
              </div>
            ) : isErrorRecs ? (
              <div
                role="alert"
                className="p-8 text-center bg-rose-500/15 rounded-3xl border border-rose-400/30"
              >
                <p className="text-sm font-bold text-white">
                  Unable to load recommendations right now.
                </p>
                <button
                  type="button"
                  onClick={() => void refetchRecs()}
                  className="mt-3 text-xs font-bold text-white bg-purple-500 hover:bg-purple-600 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : recommendations.length > 0 ? (
              <div className="space-y-4">
                {recommendations.map((rec, idx) => {
                  const recAny = rec as typeof rec & {
                    priority?: number
                    matchScore?: number
                    topicName?: string
                  }
                  const rawScore =
                    typeof recAny.confidence === 'number' && Number.isFinite(recAny.confidence)
                      ? recAny.confidence <= 1
                        ? recAny.confidence * 100
                        : recAny.confidence
                      : typeof recAny.matchScore === 'number' && Number.isFinite(recAny.matchScore)
                        ? recAny.matchScore
                        : typeof recAny.priority === 'number' && Number.isFinite(recAny.priority)
                          ? recAny.priority
                          : 0
                  const matchPct = Math.max(0, Math.min(100, Math.round(rawScore)))
                  const typeLabel = (rec.type || 'study_focus').replace(/_/g, ' ')

                  return (
                    <motion.div
                      key={rec.id || `${recAny.topicName || 'rec'}-${idx}`}
                      whileHover={{ scale: 1.02 }}
                      className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/10 cursor-pointer hover:bg-white/20 transition-all"
                    >
                      <div className="flex justify-between items-start gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Target className="w-4 h-4 text-purple-300 shrink-0" />
                          <span className="text-xs font-black uppercase tracking-wider text-purple-300 truncate">
                            {typeLabel}
                          </span>
                        </div>
                        <span className="text-xs font-bold bg-purple-500/30 text-purple-100 px-2 py-1 rounded-full shrink-0 tabular-nums">
                          {matchPct}% Match
                        </span>
                      </div>
                      {recAny.topicName && (
                        <p className="text-sm font-bold text-white mb-0.5">{recAny.topicName}</p>
                      )}
                      <p className="text-sm font-medium text-white/90">{rec.reason}</p>
                      <div className="mt-3 flex justify-end">
                        <button
                          onClick={() => navigate('/problems')}
                          className="flex items-center gap-1 text-xs font-bold text-white bg-purple-500 hover:bg-purple-600 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                        >
                          Launch Practice <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            ) : (
              <div className="p-8 text-center bg-white/5 rounded-3xl border border-white/10">
                <p className="text-sm font-bold text-white/70">No immediate recommendations.</p>
                <p className="text-xs text-white/50 mt-1">
                  Complete more practice sessions to unlock personalized recommendations.
                </p>
              </div>
            )}
          </div>
        </Card>

        {/* Spaced Repetition Schedule */}
        <Card className="p-6 bg-gradient-to-br from-emerald-900 via-teal-900 to-emerald-950 border-none shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-10">
            <Brain className="w-48 h-48 text-white" />
          </div>
          <div className="relative z-10">
            <h3 className="text-xl font-black text-white flex items-center gap-3 mb-6">
              <CalendarClock className="w-6 h-6 text-emerald-400" />
              Spaced Repetition Engine
            </h3>

            {isLoadingSr ? (
              <div className="space-y-4">
                <Skeleton className="h-16 w-full rounded-2xl bg-white/10" />
                <Skeleton className="h-16 w-full rounded-2xl bg-white/10" />
              </div>
            ) : isErrorSr ? (
              <div
                role="alert"
                className="p-8 text-center bg-rose-500/15 rounded-3xl border border-rose-400/30"
              >
                <p className="text-sm font-bold text-white">
                  Unable to load spaced repetition schedule.
                </p>
                <button
                  type="button"
                  onClick={() => void refetchSr()}
                  className="mt-3 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : srSchedule.length > 0 ? (
              <div className="space-y-3">
                {srSchedule.map((sr, idx) => {
                  const srAny = sr as typeof sr & {
                    lastAttemptDaysAgo?: number | null
                    reason?: string
                    priority?: number
                  }
                  const parsedDate = sr.nextReview ? new Date(sr.nextReview) : null
                  const hasValidDate = parsedDate !== null && !Number.isNaN(parsedDate.getTime())
                  const today = new Date()
                  const isToday = hasValidDate && parsedDate.toDateString() === today.toDateString()
                  const isOverdue = hasValidDate
                    ? parsedDate < today && !isToday
                    : typeof srAny.lastAttemptDaysAgo === 'number' && srAny.lastAttemptDaysAgo > 0
                  const statusLabel = isOverdue
                    ? 'Overdue'
                    : isToday
                      ? 'Review Today'
                      : hasValidDate
                        ? parsedDate.toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'Review Soon'
                  const reasonIntervalMatch = srAny.reason?.match(/interval:\s*(\d+)\s*day/i)
                  const intervalDays =
                    typeof sr.intervalDays === 'number' && Number.isFinite(sr.intervalDays)
                      ? sr.intervalDays
                      : reasonIntervalMatch
                        ? Number(reasonIntervalMatch[1])
                        : null

                  return (
                    <motion.div
                      key={sr.id || `sr-${idx}-${sr.topicName || ''}`}
                      whileHover={{ scale: 1.02 }}
                      className={`bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/10 flex items-center justify-between gap-3 ${
                        isOverdue ? 'border-red-500/50 bg-red-500/10' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{sr.topicName}</p>
                        <p className="text-xs text-emerald-200/70 truncate">
                          {sr.subjectName || 'General'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`text-xs font-black px-3 py-1.5 rounded-full inline-block ${
                            isOverdue
                              ? 'bg-red-500/30 text-red-100'
                              : isToday
                                ? 'bg-emerald-500/30 text-emerald-100'
                                : 'bg-white/10 text-white/70'
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <p className="text-[10px] text-white/50 mt-1 uppercase tracking-widest font-black">
                          {intervalDays !== null
                            ? `${intervalDays}d Interval`
                            : typeof srAny.lastAttemptDaysAgo === 'number'
                              ? `${srAny.lastAttemptDaysAgo}d Ago`
                              : 'Adaptive Review'}
                        </p>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            ) : (
              <div className="p-8 text-center bg-white/5 rounded-3xl border border-white/10">
                <p className="text-sm font-bold text-white/70">
                  Your memory matrix is completely optimized.
                </p>
                <p className="text-xs text-white/50 mt-1">No reviews scheduled right now.</p>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
