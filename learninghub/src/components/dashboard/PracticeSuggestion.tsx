import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Clock3, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getPracticeSuggestions } from '../../services/dashboardService'
import type { StudyPlan } from './StudyNext'

type Props = { userId: string; examId?: string; plan: StudyPlan }

export function PracticeSuggestion({ userId, examId, plan }: Props) {
  const reduced = useReducedMotion()
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ['practice-suggestion', userId, examId, plan.testsGraded, plan.resume?.id],
    queryFn: ({ signal }) => getPracticeSuggestions(examId, signal),
    staleTime: 0,
    retry: false,
  })
  // The main action already covers resume, due reviews and completed lessons.
  const pick = data?.find(
    t => t.testId !== plan.resume?.id && t.testId !== plan.lesson?.nextPracticeId
  )
  const count = pick?.mode === 'ADAPTIVE' ? Math.min(15, pick.questionCount) : pick?.questionCount
  return (
    <section
      aria-label="Practice suggestion"
      aria-busy={isPending}
      className="relative isolate overflow-hidden rounded-3xl border border-slate-200/90 bg-white/85 p-4 shadow-sm backdrop-blur-sm sm:px-6 sm:py-5 dark:border-slate-700 dark:bg-slate-900/85"
    >
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 -z-10 w-52 bg-gradient-to-r from-teal-50/90 to-transparent dark:from-teal-950/60"
      />
      {isPending ? (
        <div className="flex min-h-24 items-center gap-4 motion-safe:animate-pulse" role="status">
          <span className="sr-only">Finding practice for you</span>
          <div className="h-12 w-12 rounded-2xl bg-teal-100 dark:bg-teal-900" />
          <div className="w-2/3 space-y-3">
            <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3 rounded bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      ) : (
        <motion.div
          key={pick?.testId ?? 'empty'}
          initial={reduced ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.18, ease: 'easeOut' }}
          className="grid min-h-24 grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto]"
        >
          <div className="flex items-start gap-4">
            <span className="hidden size-12 shrink-0 items-center justify-center rounded-2xl border border-teal-200 bg-teal-100/70 text-teal-800 sm:flex dark:border-teal-700 dark:bg-teal-950 dark:text-teal-200">
              <Target size={23} aria-hidden="true" />
            </span>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="text-xs font-bold tracking-wide text-teal-800 dark:text-teal-300">
                {pick?.evidence ? 'Targeted practice' : 'Practice suggestion'}
              </p>
              <h2 className="mt-1 text-lg font-bold leading-tight tracking-tight text-slate-950 dark:text-white">
                {pick?.testTitle ??
                  (isError ? 'Couldn’t load a suggestion' : 'Explore practice sets')}
              </h2>
              <p className="mt-1.5 text-sm leading-5 text-slate-600 dark:text-slate-300">
                {pick?.reason ??
                  (isError
                    ? 'Your study plan is still available.'
                    : 'No other matching test is available right now.')}
              </p>
            </div>
          </div>
          {pick && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700 md:col-start-1 md:pl-16 lg:col-start-auto lg:flex-col lg:items-start lg:border-l lg:border-slate-200 lg:px-6 dark:border-slate-700 dark:text-slate-200">
              <span className="font-semibold">
                {pick.mode === 'ADAPTIVE' ? 'Up to ' : ''}
                {count} {count === 1 ? 'question' : 'questions'}
              </span>
              {pick.estimatedTime > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 size={14} aria-hidden="true" />
                  {pick.estimatedTime} min
                </span>
              )}
              {pick.matchingQuestionCount > 0 && (
                <span className="text-xs text-teal-800 dark:text-teal-300">
                  {pick.matchingQuestionCount} on focus topics
                </span>
              )}
            </div>
          )}
          <div className="md:col-start-2 md:row-start-1 md:row-span-2 lg:col-start-auto lg:row-auto">
            {isError ? (
              <button
                type="button"
                className="min-h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold dark:border-slate-600"
                onClick={() => void refetch()}
                disabled={isFetching}
              >
                {isFetching ? 'Trying again…' : 'Retry suggestion'}
              </button>
            ) : (
              <Link
                className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-offset-4 focus-visible:outline-teal-600 dark:bg-teal-300 dark:text-teal-950 dark:hover:bg-teal-200"
                to={pick ? `/tests-a/${encodeURIComponent(pick.testId)}` : '/tests-a'}
              >
                {pick ? 'Start practice' : 'Browse tests'}{' '}
                <ArrowUpRight
                  aria-hidden="true"
                  size={17}
                  className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
                />
              </Link>
            )}
          </div>
        </motion.div>
      )}
    </section>
  )
}
