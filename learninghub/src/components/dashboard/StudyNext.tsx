import { Link } from 'react-router-dom'
import { ArrowRight, Bookmark, BookOpen, CalendarClock, Play, RotateCcw } from 'lucide-react'

export interface StudyPlan {
  testsAttempted: number
  testsGraded?: number
  testsPending?: number
  testsPassed: number
  recentTests: {
    id: string
    title: string
    score: number | null
    passed: boolean | null
    gradingStatus?: 'pending' | 'review' | null
  }[]
  resume: { id: string; attemptId?: string; title: string; answered: number; total: number } | null
  lesson: {
    id: string
    title: string
    saved: boolean
    progress?: number
    nextPracticeId?: string | null
  } | null
  dueCount: number
  nextDue: string | null
  dueWithinDay?: number
  dueLaterThisWeek?: number
}

export function StudyNext({ plan }: { plan: StudyPlan }) {
  const { resume, lesson, dueCount, nextDue } = plan
  const dueLabel = dueCount === 1 ? '1 question to revisit' : `${dueCount} questions to revisit`
  const next = () => {
    if (resume)
      return {
        Icon: Play,
        label: 'In progress',
        title: resume.title,
        action: 'Resume test',
        destination: `/tests-a/${encodeURIComponent(resume.id)}${resume.attemptId ? `?resume=${encodeURIComponent(resume.attemptId)}` : ''}`,
        reason: `${resume.answered} of ${resume.total} answered. Continue with your saved answers.`,
      }
    if (dueCount > 0)
      return {
        Icon: RotateCcw,
        label: 'Mistake review',
        title: dueLabel,
        action: 'Start review',
        destination: '/review',
        reason:
          'Practise missed questions in sets of up to five. Your original marks stay the same.',
      }
    if (lesson?.nextPracticeId)
      return {
        Icon: Play,
        label: 'Ready for practice',
        title: lesson.title,
        action: 'Start lesson test',
        destination: `/tests-a/${encodeURIComponent(lesson.nextPracticeId)}`,
        reason: 'You finished reading this lesson. Try the questions while the example is fresh.',
      }
    if (lesson)
      return {
        Icon: lesson.saved ? Bookmark : BookOpen,
        label: 'Up next',
        title: lesson.title,
        action: 'Open lesson',
        destination: `/library?lesson=${encodeURIComponent(lesson.id)}`,
        reason:
          lesson.progress === 100
            ? 'Review the worked example and your notes.'
            : lesson.progress
              ? `You’ve read ${lesson.progress}% of this lesson. Continue with the worked example.`
              : lesson.saved
                ? 'You saved this lesson. Revisit the worked example.'
                : 'Read a worked example, then try the practice questions.',
      }
    return {
      Icon: BookOpen,
      label: 'Up next',
      title: 'Find a practice test',
      action: 'Explore tests',
      destination: '/tests-a',
      reason: 'Choose a set in Tests A+ to get started.',
    }
  }
  const { Icon, label, title, action, destination, reason } = next()
  const hasSchedule = plan.dueWithinDay !== undefined && plan.dueLaterThisWeek !== undefined
  return (
    <div
      className={hasSchedule ? 'grid gap-3 xl:grid-cols-[minmax(0,2.1fr)_minmax(242px,1fr)]' : ''}
    >
      <section
        aria-labelledby="next-heading"
        className="relative isolate overflow-hidden flex items-center rounded-3xl bg-gradient-to-br from-indigo-950 to-indigo-800 px-5 py-6 text-white sm:px-7"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 300 240"
          className="pointer-events-none absolute right-0 top-1/2 -z-10 hidden w-48 -translate-y-1/2 lg:block"
          fill="none"
        >
          <path
            d="M32 246 Q-5 137 114 161 T159 80 Q119 18 280 30"
            stroke="#8584ff"
            strokeWidth="3"
            strokeDasharray="7 7"
          />
          <circle cx="114" cy="161" r="12" fill="#a5b4fc" />
          <circle cx="151" cy="64" r="26" fill="#fcd34d" />
          <path
            d="m139 64 8 8 16-17"
            stroke="#312e81"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g transform="translate(214 148) rotate(-12)" strokeWidth="3" strokeLinejoin="round">
            <rect x="-39" y="-31" width="94" height="83" rx="12" fill="#6366f1" />
            <path
              d="M0 -22Q-25 -40 -48 -33V28Q-21 23 0 39Q21 23 48 28V-33Q25 -40 0 -22"
              fill="#eef2ff"
              stroke="#a5b4fc"
            />
            <path
              d="M0 -22V39M-38 -17L-11 -10M-38 -5L-11 2M11 -10L38 -17M11 2L38 -5"
              stroke="#818cf8"
            />
          </g>
        </svg>
        <div className="space-y-3 min-w-0 lg:mr-40">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
            <Icon size={18} /> {label}
          </div>
          <h2
            id="next-heading"
            className="text-xl font-bold tracking-tight sm:text-3xl [overflow-wrap:anywhere]"
          >
            {title}
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-indigo-100 sm:text-base">{reason}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2">
            <Link
              className="inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-white px-5 font-bold text-indigo-950 hover:bg-indigo-100 focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-yellow-300"
              to={destination}
            >
              {action} <ArrowRight size={18} />
            </Link>
            {resume && dueCount > 0 && (
              <Link
                className="inline-flex min-h-11 items-center underline underline-offset-4"
                to="/review"
              >
                {dueLabel}
              </Link>
            )}
            {!dueCount && nextDue && Number.isFinite(Date.parse(nextDue)) && (
              <Link
                className="inline-flex min-h-11 items-center gap-2 text-sm text-indigo-100 underline underline-offset-4"
                to="/review"
              >
                <CalendarClock size={16} /> Next review ·{' '}
                {new Date(nextDue).toLocaleString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </Link>
            )}
          </div>
        </div>
      </section>
      {hasSchedule && (
        <section
          className="min-w-0 rounded-3xl border border-indigo-100 bg-white/85 p-5 dark:border-slate-700 dark:bg-slate-900"
          aria-labelledby="review-queue"
        >
          <h2 id="review-queue" className="flex items-center gap-2 text-base font-bold">
            <CalendarClock size={19} className="text-indigo-600 dark:text-indigo-300" /> Review
            schedule
          </h2>
          <dl className="mt-4 grid grid-cols-3 gap-2 xl:grid-cols-1">
            {[
              { label: 'Due now', count: dueCount, color: 'bg-amber-400' },
              { label: 'Next 24 hours', count: plan.dueWithinDay, color: 'bg-indigo-400' },
              { label: 'Days 2–7', count: plan.dueLaterThisWeek, color: 'bg-teal-400' },
            ].map(row => (
              <div
                key={row.label}
                className="flex flex-col-reverse justify-end gap-1 rounded-xl bg-slate-50 px-2 py-3 dark:bg-slate-800 xl:flex-row xl:items-center xl:justify-between xl:px-4"
              >
                <dt className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 sm:text-sm">
                  <span className={`hidden size-2 shrink-0 rounded-full sm:block ${row.color}`} />
                  {row.label}
                </dt>
                <dd className="text-lg font-bold leading-6 tabular-nums">{row.count}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}
