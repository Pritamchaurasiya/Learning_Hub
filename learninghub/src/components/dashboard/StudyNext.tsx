import { Link } from 'react-router-dom'
import { ArrowRight, Bookmark, BookOpen, CalendarClock, Play, RotateCcw } from 'lucide-react'

export interface StudyPlan {
  testsAttempted: number
  testsPassed: number
  recentTests: { id: string; title: string; score: number; passed: boolean }[]
  resume: { id: string; attemptId?: string; title: string; answered: number; total: number } | null
  lesson: { id: string; title: string; saved: boolean } | null
  dueCount: number
  nextDue: string | null
}

export function StudyNext({ plan }: { plan: StudyPlan }) {
  const { resume, lesson, dueCount, nextDue } = plan
  const review = dueCount > 0
  const dueLabel = dueCount === 1 ? '1 question to revisit' : `${dueCount} questions to revisit`
  const title = resume?.title ?? (review ? dueLabel : (lesson?.title ?? 'Find a practice test'))
  const Icon = resume ? Play : review ? RotateCcw : lesson?.saved ? Bookmark : BookOpen
  const destination = resume
    ? `/tests-a/${encodeURIComponent(resume.id)}${resume.attemptId ? `?resume=${encodeURIComponent(resume.attemptId)}` : ''}`
    : review
      ? '/review'
      : lesson
        ? `/library?lesson=${encodeURIComponent(lesson.id)}`
        : '/tests-a'
  const reason = resume
    ? `${resume.answered} of ${resume.total} answered. Continue with your saved answers.`
    : review
      ? 'Practise missed questions in sets of up to five. Your original marks stay the same.'
      : lesson
        ? lesson.saved
          ? 'You saved this lesson. Revisit the worked example.'
          : 'Read a worked example, then try the practice questions.'
        : 'Choose a set in Tests A+ to get started.'
  return (
    <section
      aria-labelledby="next-heading"
      className="relative isolate overflow-hidden rounded-3xl bg-indigo-950 px-5 py-6 text-white sm:px-8 sm:py-8"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 300 240"
        className="pointer-events-none absolute right-0 top-1/2 -z-10 hidden w-72 -translate-y-1/2 lg:block"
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
      <div className="space-y-3 lg:mr-64">
        <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
          <Icon size={18} /> {resume ? 'In progress' : review ? 'Mistake review' : 'Up next'}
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
            {resume
              ? 'Resume test'
              : review
                ? 'Start review'
                : lesson
                  ? 'Open lesson'
                  : 'Explore tests'}{' '}
            <ArrowRight size={18} />
          </Link>
          {resume && review && (
            <Link
              className="inline-flex min-h-11 items-center underline underline-offset-4"
              to="/review"
            >
              {dueLabel}
            </Link>
          )}
          {!review && nextDue && !Number.isNaN(new Date(nextDue).getTime()) && (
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
  )
}
