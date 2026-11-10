import { useState, useEffect, memo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Brain, Wind, Clock, Sparkles, BellOff, ArrowRight, ShieldAlert } from 'lucide-react'
import { Button } from '../ui/Button'

export interface CognitivePacingSentinelModalProps {
  isOpen: boolean
  onClose: () => void
  onMuteForSession: () => void
  triggerReason: 'rush_detected' | 'endurance_milestone'
  averageTimePerQuestionSeconds: number
  benchmarkTimeSeconds?: number
  consecutiveRushCount?: number
  totalTimeElapsedSeconds: number
}

type BreathingPhase = 'inhale' | 'hold' | 'exhale' | 'ready'

export const CognitivePacingSentinelModal = memo(function CognitivePacingSentinelModal({
  isOpen,
  onClose,
  onMuteForSession,
  triggerReason,
  averageTimePerQuestionSeconds,
  benchmarkTimeSeconds = 75,
  consecutiveRushCount = 3,
  totalTimeElapsedSeconds,
}: CognitivePacingSentinelModalProps) {
  const [breathingPhase, setBreathingPhase] = useState<BreathingPhase>('inhale')
  const [secondsRemaining, setSecondsRemaining] = useState(12)

  // Guided 12-second box breathing cycle: Inhale (4s) -> Hold (4s) -> Exhale (4s)
  useEffect(() => {
    if (!isOpen) return
    setSecondsRemaining(12)
    setBreathingPhase('inhale')

    const timer = setInterval(() => {
      setSecondsRemaining(prev => {
        if (prev <= 1) {
          clearInterval(timer)
          setBreathingPhase('ready')
          return 0
        }
        const next = prev - 1
        if (next > 8) setBreathingPhase('inhale')
        else if (next > 4) setBreathingPhase('hold')
        else setBreathingPhase('exhale')
        return next
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [isOpen])

  if (!isOpen) return null

  const minutesElapsed = Math.floor(totalTimeElapsedSeconds / 60)
  const isRush = triggerReason === 'rush_detected'

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pacing-sentinel-title"
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-8"
        >
          {/* Header Badge & Title */}
          <div className="flex items-start justify-between gap-4 mb-5">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  isRush
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                    : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30'
                }`}
              >
                {isRush ? (
                  <ShieldAlert className="w-6 h-6 animate-pulse" />
                ) : (
                  <Brain className="w-6 h-6 animate-pulse" />
                )}
              </div>
              <div>
                <span
                  className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    isRush
                      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                  }`}
                >
                  {isRush ? 'Pacing Check: Rushing Alert' : 'Cognitive Endurance Marker'}
                </span>
                <h2
                  id="pacing-sentinel-title"
                  className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-1"
                >
                  {isRush ? 'Take a Mindful Pacing Breath' : 'Pacing & Endurance Check-In'}
                </h2>
              </div>
            </div>
          </div>

          {/* Description */}
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
            {isRush ? (
              <>
                You answered{' '}
                <strong className="text-amber-600 dark:text-amber-400 font-semibold">
                  {consecutiveRushCount} consecutive questions
                </strong>{' '}
                in under 15 seconds. Rapid-guessing often causes silly negative marking. Pause for
                10 seconds, recalibrate your focus, and read each question carefully.
              </>
            ) : (
              <>
                You have been concentrating continuously for{' '}
                <strong className="text-indigo-600 dark:text-indigo-400 font-semibold">
                  {minutesElapsed} minutes
                </strong>
                . Reset your posture, relax your shoulders, and clear your mind before the next
                section.
              </>
            )}
          </p>

          {/* Interactive Guided Breathing Animation */}
          <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 mb-6 text-center">
            <div className="relative w-28 h-28 mx-auto mb-3 flex items-center justify-center">
              {/* Outer pulsing ring */}
              <motion.div
                animate={{
                  scale: breathingPhase === 'inhale' ? 1.25 : breathingPhase === 'hold' ? 1.25 : 1,
                  opacity: breathingPhase === 'hold' ? 0.8 : 0.4,
                }}
                transition={{ duration: 3.5, ease: 'easeInOut' }}
                className="absolute inset-0 rounded-full bg-cyan-500/20 dark:bg-cyan-500/30 blur-sm"
              />

              {/* Core breathing circle */}
              <motion.div
                animate={{
                  scale:
                    breathingPhase === 'inhale'
                      ? 1.15
                      : breathingPhase === 'hold'
                        ? 1.15
                        : breathingPhase === 'exhale'
                          ? 0.85
                          : 1,
                }}
                transition={{ duration: 3.5, ease: 'easeInOut' }}
                className="w-20 h-20 rounded-full bg-gradient-to-tr from-cyan-500 to-indigo-600 shadow-lg flex flex-col items-center justify-center text-white"
              >
                <Wind className="w-5 h-5 mb-0.5" />
                <span className="text-[11px] font-bold">
                  {secondsRemaining > 0 ? `${secondsRemaining}s` : 'Done'}
                </span>
              </motion.div>
            </div>

            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              {breathingPhase === 'inhale' && '🌬️ Breathe In Slowly (4s)'}
              {breathingPhase === 'hold' && '⏸️ Hold & Centering (4s)'}
              {breathingPhase === 'exhale' && '💨 Exhale & Relax (4s)'}
              {breathingPhase === 'ready' && '✨ Focus Reset Complete'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              4-4-4 Box Breathing stabilizes heart-rate variability and sharpens analytical recall.
            </p>
          </div>

          {/* Real-time Pacing Diagnostics */}
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">
                Your Avg. Pace
              </span>
              <span className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                <Clock className="w-4 h-4 text-cyan-500" />
                {Math.round(averageTimePerQuestionSeconds)}s / question
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">
                Ideal Benchmark
              </span>
              <span className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
                <Sparkles className="w-4 h-4 text-purple-500" />~{benchmarkTimeSeconds}s / question
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onMuteForSession}
              className="text-xs font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 flex items-center gap-1.5 transition-colors order-2 sm:order-1 py-1"
            >
              <BellOff className="w-3.5 h-3.5" />
              <span>Mute Pacing Alerts</span>
            </button>

            <Button
              variant="primary"
              onClick={onClose}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-bold text-sm px-6 py-2.5 rounded-xl shadow-lg shadow-indigo-600/20 order-1 sm:order-2"
            >
              <span>Continue Exam</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
})
