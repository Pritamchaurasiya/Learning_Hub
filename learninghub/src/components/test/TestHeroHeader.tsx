import { memo } from 'react'
import { Sparkles, Plus, UploadCloud, History, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { TestAttempt } from '../../services/testsAService'
import { Button } from '../ui/Button'
import { useStore } from '../../stores/useStore'

/** Roles allowed to create tests / import questions (mirrors the backend guards). */
const CONTENT_MANAGER_ROLES = ['INSTRUCTOR', 'ADMIN', 'SUPERADMIN']

export interface TestHeroHeaderProps {
  onOpenImportModal: () => void
  onOpenManualModal: () => void
  onOpenAIModal: () => void
  onLaunchBlitz?: () => void
  attempts?: TestAttempt[]
  focused?: boolean
  online?: boolean
}

export const TestHeroHeader = memo(function TestHeroHeader({
  onOpenImportModal,
  onOpenManualModal,
  onOpenAIModal,
  attempts,
  focused = false,
  online = true,
}: TestHeroHeaderProps) {
  const user = useStore(state => state.auth.user)
  const canManageContent = CONTENT_MANAGER_ROLES.includes(
    String((user as { role?: string } | null)?.role ?? '').toUpperCase()
  )
  const username =
    (user as { fullName?: string; username?: string } | null)?.fullName ||
    user?.username ||
    'Scholar'

  const resume = attempts?.find(
    a => a.status === 'in_progress' && a.id && a.test && a.time_remaining_seconds !== 0
  )
  const graded =
    attempts?.filter(
      a =>
        !a.grading_status &&
        (a.status === 'submitted' || (a.status === 'expired' && !!a.submitted_at)) &&
        Number.isFinite(a.percentage)
    ) ?? []
  const average = graded.length
    ? Math.round(graded.reduce((sum, a) => sum + a.percentage, 0) / graded.length)
    : null

  const tools = (
    <div className="grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap">
      <Button
        onClick={onOpenAIModal}
        variant="primary"
        className="col-span-2 h-auto flex items-center gap-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-violet-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-lg shadow-purple-500/25 px-5 py-2.5 text-sm font-bold rounded-xl"
      >
        <Sparkles className="w-4 h-4" />
        AI Custom Mock
      </Button>

      {canManageContent && (
        <>
          <Button
            onClick={onOpenManualModal}
            variant="outline"
            className="h-auto flex items-center gap-1 sm:gap-2 border-purple-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/80 text-gray-800 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-slate-700 hover:text-purple-700 dark:hover:text-white px-1.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl shadow-sm"
          >
            <Plus className="w-4 h-4 text-indigo-600 dark:text-blue-400" />
            Create Custom Test
          </Button>

          <Button
            onClick={onOpenImportModal}
            variant="outline"
            className="h-auto flex items-center gap-1 sm:gap-2 border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 px-1.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl shadow-sm"
          >
            <UploadCloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Import Questions
          </Button>
        </>
      )}
    </div>
  )
  return (
    <section
      aria-label="Tests overview"
      className="relative mb-6 overflow-hidden rounded-3xl border border-violet-200/80 bg-gradient-to-br from-white via-violet-50 to-indigo-100 p-4 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950 sm:p-6"
    >
      <div className="relative flex items-center justify-between gap-6">
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 truncate text-sm font-medium text-indigo-700 dark:text-indigo-300">
              Welcome back, {username}
            </p>
            {online && (
              <Link
                to="/tests-a-history"
                className="inline-flex items-center gap-1.5 rounded-lg py-2 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                <History size={16} aria-hidden="true" /> Test History
              </Link>
            )}
          </div>
          <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
            Tests A+
          </h1>
          <p
            className={`mb-4 text-sm text-slate-600 dark:text-slate-300 ${online ? 'hidden sm:block' : ''}`}
          >
            {online
              ? 'Choose a practice test, review your answers or build your own mock exam.'
              : 'Start a downloaded test. Reconnect within seven days of downloading to get your score.'}
          </p>
          {online && (
            <Link
              className="mb-2 inline-flex min-h-11 items-center font-semibold text-indigo-700 underline underline-offset-4 dark:text-indigo-300"
              to="/review"
            >
              Review missed questions
            </Link>
          )}
          {online && average !== null && (
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700 dark:text-slate-200">
              <span>Recent scores</span>
              <ol
                aria-label="Recent scores, oldest first"
                className="order-last grid h-11 w-full max-w-sm grid-flow-col auto-cols-fr items-end gap-1.5"
              >
                {[...graded].reverse().map(a => (
                  <li key={a.id} className="h-full min-w-0">
                    <Link
                      className="!min-w-0 flex h-full w-full items-end rounded bg-indigo-100 hover:ring-2 hover:ring-indigo-500 dark:bg-indigo-900"
                      to={`/tests-a?attempt=${encodeURIComponent(a.id)}`}
                      title={`${a.test_title} · ${Math.round(a.percentage)}%`}
                      aria-label={`${a.test_title}, ${Math.round(a.percentage)} percent`}
                    >
                      <span
                        className="w-full rounded bg-indigo-600 dark:bg-indigo-400 motion-safe:transition-[height]"
                        style={{ height: `${Math.max(4, Math.min(100, a.percentage))}%` }}
                      />
                    </Link>
                  </li>
                ))}
              </ol>
              <span>
                <b>{average}%</b> average · {graded.filter(a => a.passed).length} of {graded.length}{' '}
                passed
              </span>
            </div>
          )}
          {online && resume && (
            <Link
              className="mb-4 flex flex-wrap min-h-12 items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-semibold text-indigo-800 hover:border-indigo-500 dark:border-indigo-700 dark:bg-slate-800 dark:text-indigo-200"
              to={`/tests-a/${encodeURIComponent(resume.test)}?resume=${encodeURIComponent(resume.id)}`}
            >
              <Play size={16} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">Resume {resume.test_title}</span>
              <span className="ml-auto shrink-0 font-normal">
                {resume.answered_count ?? 0} saved
              </span>
            </Link>
          )}
          {online &&
            (focused ? (
              <details>
                <summary className="cursor-pointer py-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                  {canManageContent ? 'Create or import a test' : 'Create an AI mock test'}
                </summary>
                {tools}
              </details>
            ) : (
              tools
            ))}
        </div>

        <div className="hidden lg:block relative shrink-0 w-[300px] h-[210px]" aria-hidden="true">
          <svg className="w-full h-full overflow-visible drop-shadow-2xl" viewBox="0 0 330 200">
            <defs>
              <radialGradient id="heroArtRadial" cx=".5" cy=".5" r=".5">
                <stop offset="0" stopColor="#8b5cf6" stopOpacity=".6" />
                <stop offset="1" stopColor="#6d3df0" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="heroArtBars" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#c4b5fd" />
                <stop offset="1" stopColor="#7c4dff" />
              </linearGradient>
            </defs>
            <ellipse cx="168" cy="193" rx="150" ry="7" fill="#000" opacity=".25" />
            <circle cx="208" cy="78" r="86" fill="url(#heroArtRadial)" />

            {/* Ascending Score Bars */}
            <rect
              x="22"
              y="158"
              width="52"
              height="30"
              rx="9"
              fill="url(#heroArtBars)"
              opacity=".5"
            />
            <rect
              x="76"
              y="132"
              width="52"
              height="56"
              rx="9"
              fill="url(#heroArtBars)"
              opacity=".68"
            />
            <rect
              x="130"
              y="106"
              width="52"
              height="82"
              rx="9"
              fill="url(#heroArtBars)"
              opacity=".84"
            />
            <rect x="184" y="80" width="52" height="108" rx="9" fill="url(#heroArtBars)" />

            {/* Completed Checkmark Badges */}
            <g className="text-purple-600">
              <circle cx="48" cy="173" r="9" fill="#fff" opacity=".95" />
              <path
                d="M43.8 173l3.4 3.4 5.4-6.2"
                fill="none"
                stroke="#7c4dff"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="102" cy="147" r="9" fill="#fff" opacity=".95" />
              <path
                d="M97.8 147l3.4 3.4 5.4-6.2"
                fill="none"
                stroke="#7c4dff"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="156" cy="121" r="9" fill="#fff" opacity=".95" />
              <path
                d="M151.8 121l3.4 3.4 5.4-6.2"
                fill="none"
                stroke="#7c4dff"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>

            {/* Goal Flag Pole */}
            <path d="M210 80V30" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
            <path d="M210 30l28 9-28 9z" fill="#fbbf24" />

            {/* Floating Test Card Preview */}
            <g transform="translate(244 24) rotate(6)">
              <rect
                width="76"
                height="88"
                rx="11"
                fill="#1e1e38"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1.5"
              />
              <rect x="24" y="-5" width="28" height="11" rx="4" fill="#7c4dff" />
              <rect x="11" y="22" width="12" height="12" rx="3.5" fill="#7c4dff" />
              <path
                d="M13.5 28l2.5 2.6 4.3-5"
                fill="none"
                stroke="#fff"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect x="29" y="25" width="36" height="6" rx="3" fill="rgba(255,255,255,0.2)" />
              <rect x="11" y="44" width="12" height="12" rx="3.5" fill="#7c4dff" />
              <path
                d="M13.5 50l2.5 2.6 4.3-5"
                fill="none"
                stroke="#fff"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect x="29" y="47" width="28" height="6" rx="3" fill="rgba(255,255,255,0.2)" />
            </g>

            {/* Floating Trend Line */}
            <g transform="translate(240 132)">
              <rect
                width="84"
                height="54"
                rx="11"
                fill="#1e1e38"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth="1.5"
              />
              <path
                d="M10 40L28 28l14 5 18-17 14-6"
                fill="none"
                stroke="#7c4dff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="74" cy="10" r="4.5" fill="#7c4dff" stroke="#fff" strokeWidth="1.5" />
            </g>

            {/* Sparkles */}
            <g transform="translate(146 56)">
              <path
                d="M0 -9L2.2 -2.2L9 0L2.2 2.2L0 9L-2.2 2.2L-9 0L-2.2 -2.2Z"
                fill="#c4b5fd"
                className="motion-safe:animate-pulse"
              />
            </g>
            <g transform="translate(116 20) scale(.7)">
              <path d="M0 -9L2.2 -2.2L9 0L2.2 2.2L0 9L-2.2 2.2L-9 0L-2.2 -2.2Z" fill="#fbbf24" />
            </g>
          </svg>

          {/* Script Caption */}
          <div className="absolute top-2 left-2 text-violet-200/90 font-serif italic text-2xl font-bold tracking-wide pointer-events-none drop-shadow">
            Learn · Practice · Grow
          </div>
        </div>
      </div>
    </section>
  )
})
