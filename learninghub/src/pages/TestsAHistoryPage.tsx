import { useState, useMemo, useRef, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Trophy,
  RotateCcw,
  Calendar,
  Clock,
  Target,
  ChevronRight,
  ChevronLeft,
  Brain,
  Filter,
  TrendingUp,
  Award,
  BarChart3,
  CheckCircle,
  XCircle,
  ShieldCheck,
  Download,
  ExternalLink,
  BookOpen,
  Layers,
  Check,
  FileText,
} from 'lucide-react'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts'
import {
  testsAService,
  type TestAttempt,
  type HistoryFilter,
  type HistoryResponse,
} from '../services/testsAService'
import { badgeService } from '../services/badgeService'
import { scorecardPdfService, ScorecardPdfService } from '../services/scorecardPdfService'
import { useStore } from '../stores/useStore'
import { BadgeDisplay, BadgeProgress } from '../components/BadgeDisplay'
import { SEO } from '../components/SEO'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { Skeleton } from '../components/ui/Skeleton'
import AnimatedPage from '../components/AnimatedPage'

const percentage = (attempt: TestAttempt) =>
  Math.round((attempt.percentage ?? attempt.score) * 100) / 100
const graded = (attempt: TestAttempt) =>
  !attempt.grading_status &&
  (attempt.status === 'submitted' ||
    (attempt.status === 'expired' && Boolean(attempt.submitted_at)))
const emptyHistory: TestAttempt[] = []
const answered = (attempt: TestAttempt) => attempt.answered_count ?? attempt.answers?.length ?? 0

const TestsAHistoryPage = () => {
  const id = useStore(state => state.auth?.user?.id)
  return <StudentHistory key={id} />
}

function formatStats(
  totalTests: number,
  passedTests: number,
  average: number | null,
  best: number | null
) {
  return {
    totalTests,
    passedTests,
    averageScore: average === null ? '—' : `${Math.round(average)}%`,
    bestScore: best === null ? '—' : `${Math.round(best * 100) / 100}%`,
    passRate: totalTests ? `${Math.round((passedTests * 100) / totalTests)}%` : '—',
  }
}

const StudentHistory = () => {
  const navigate = useNavigate()
  const addToast = useStore(state => state.addToast)
  const student = useStore(state => state.auth?.user)

  const [filter, setFilter] = useState<HistoryFilter>('ALL')
  const [boundaries, setBoundaries] = useState<string[]>([])
  const after = boundaries[boundaries.length - 1]
  const listStart = useRef<HTMLHeadingElement>(null)
  const moveFocus = useRef(false)
  const {
    data: results,
    isPlaceholderData,
    isLoading: loading,
    error,
    refetch,
  } = useQuery<HistoryResponse>({
    queryKey: ['test-history', student?.id, filter, after],
    placeholderData: previous => previous,
    queryFn: async ({ signal, client, queryKey }) => {
      const previous = client.getQueryData<HistoryResponse>(queryKey)
      const res = await testsAService.getMyResults(signal, { view: filter, after, previous })
      if (res.status !== 'success') throw new Error('Could not load your test history.')
      return res
    },
    refetchInterval: query =>
      (query.state.data?.page?.pending ??
      query.state.data?.data.some(attempt => attempt.grading_status === 'pending'))
        ? 15000
        : false,
    staleTime: 0,
    retry: false,
  })
  const { data: badges = [] } = useQuery({
    queryKey: ['history-badges', student?.id],
    queryFn: async () => (await badgeService.getUserBadges()).data?.badges ?? [],
    retry: false,
  })
  const history = results?.data ?? emptyHistory
  const page = results?.page
  const changing = Boolean(page && isPlaceholderData)
  const matching =
    page &&
    {
      ALL: page.total,
      PASSED: page.passed,
      WAITING: page.waiting,
      FAILED: page.graded - page.passed,
    }[filter]
  useEffect(() => {
    if (!changing && moveFocus.current && listStart.current) {
      moveFocus.current = false
      listStart.current.focus({ preventScroll: true })
      listStart.current.scrollIntoView?.({ block: 'start' })
    }
  }, [changing, after])
  const goToPage = (stack: string[]) => {
    moveFocus.current = true
    setBoundaries(stack)
  }
  const [selection, setSelection] = useState<string | null>(null)
  const selectedAttempt = selection && history.find(item => item.id === selection && graded(item))
  const [downloadingAttemptId, setDownloadingAttemptId] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)

  const finished = useMemo(() => history.filter(graded), [history])
  const waiting = useMemo(() => history.filter(a => a.grading_status), [history])
  const waitingCount = page?.waiting ?? waiting.length
  const stats = useMemo(() => {
    if (page) return formatStats(page.graded, page.passed, page.average, page.best)
    const totalTests = finished.length
    const passedTests = finished.filter(h => h.passed).length
    const sum = finished.reduce((acc, attempt) => acc + percentage(attempt), 0)
    const best = finished.reduce((acc, attempt) => Math.max(acc, percentage(attempt)), 0)
    return formatStats(
      totalTests,
      passedTests,
      totalTests ? sum / totalTests : null,
      totalTests ? best : null
    )
  }, [finished, page])

  // Filter history
  const filteredHistory = useMemo(() => {
    if (page) return history
    switch (filter) {
      case 'WAITING':
        return waiting
      case 'PASSED':
        return finished.filter(h => h.passed)
      case 'FAILED':
        return finished.filter(h => !h.passed)
      default:
        return history
    }
  }, [history, finished, filter, waiting, page])

  const topicMasteryList = useMemo(
    () =>
      (results?.topics ?? [])
        .filter(t => t.attempts > 0)
        .map(t => {
          const pct = (100 * t.correct) / t.attempts
          return {
            ...t,
            accuracy: Math.round(pct),
            status:
              t.attempts < 3
                ? 'More data needed'
                : pct >= 80
                  ? 'Mastered'
                  : pct >= 60
                    ? 'Proficient'
                    : 'Needs focus',
          }
        })
        .sort(
          (a, b) =>
            Number(a.attempts < 3) - Number(b.attempts < 3) ||
            a.accuracy - b.accuracy ||
            b.attempts - a.attempts
        )
        .slice(0, 6),
    [results?.topics]
  )

  // Chart data
  const chartData = useMemo(() => {
    if (page)
      return page.trend.map((point, index) => ({
        name: `Test ${index + 1}`,
        score: Math.round(point.percentage * 100) / 100,
        date: new Date(point.submitted_at).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        passed: point.passed,
      }))
    // Older APIs return a complete list without a trend.
    const sorted = filteredHistory.filter(graded).sort((a, b) => {
      const dateA = new Date(a.submitted_at ?? a.started_at).getTime()
      const dateB = new Date(b.submitted_at ?? b.started_at).getTime()
      return dateA - dateB
    })

    return sorted.slice(-30).map((attempt, index) => ({
      name: `Test ${index + 1}`,
      score: percentage(attempt),
      date: new Date(attempt.submitted_at ?? attempt.started_at).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      }),
      passed: attempt.passed,
    }))
  }, [filteredHistory, page])

  // Format date
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  // Format duration
  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}m ${remainingSeconds}s`
  }

  // Compute verification audit for attempt
  const getAttemptAudit = (attempt: TestAttempt) => {
    const issuedAt = attempt.submitted_at || attempt.started_at || new Date().toISOString()
    const testTitle =
      attempt.test_title ||
      (attempt as any).test?.title ||
      (typeof attempt.test === 'string' && attempt.test ? attempt.test : 'Assessment')

    return ScorecardPdfService.generateVerificationAudit(
      {
        attempt_id: attempt.id,
        test_id:
          typeof attempt.test === 'object' && attempt.test !== null
            ? (attempt.test as any).id
            : (attempt.test ?? 'test'),
        test_title: testTitle,
        mode: attempt.mode || 'mock',
        score: attempt.score,
        total_marks: attempt.total_marks || 100,
        percentage: attempt.percentage ?? attempt.score,
        passed: Boolean(attempt.passed),
        time_taken: attempt.time_taken_seconds ?? 0,
        time_limit: 1800,
        correct_count: 0,
        incorrect_count: 0,
        unanswered_count: 0,
        submitted_at: issuedAt,
        question_results: [],
      },
      typeof window !== 'undefined' ? `${window.location.origin}/verify-scorecard` : undefined
    )
  }

  // Handle retake
  const handleRetakeTest = (testId: string) => {
    void navigate(`/tests-a/${testId}`)
  }

  // Handle view results
  const handleViewResults = (attemptId: string) => {
    void navigate(`/tests-a?attempt=${encodeURIComponent(attemptId)}`)
  }

  // Handle scorecard PDF download
  const handleDownloadScorecard = async (attempt: TestAttempt) => {
    setDownloadingAttemptId(attempt.id)
    try {
      const { data } = await testsAService.getAttemptResult(attempt.id)
      if (!data || data.attempt_id !== attempt.id)
        throw new Error('Could not load the selected result.')
      if (
        data.question_results?.some(
          q => q.grading_status === 'pending' || q.grading_status === 'review'
        )
      )
        throw new Error('Your scorecard will be available when grading is complete.')
      await scorecardPdfService.downloadScorecard(
        { ...data, submitted_at: attempt.submitted_at ?? attempt.started_at },
        data.test_title || attempt.test_title,
        {
          candidateName: student?.username || 'Student',
          candidateId: student?.id,
          includeRemediationPlan: true,
          includeTopicBreakdown: true,
          includePsychometrics: Boolean(data.adaptive_diagnostics),
        }
      )
      addToast({ message: 'Official PDF Scorecard downloaded successfully', type: 'success' })
    } catch (err: any) {
      addToast({
        message: err?.message || 'Failed to download scorecard PDF',
        type: 'error',
      })
    } finally {
      setDownloadingAttemptId(null)
    }
  }

  // Handle copy verification code
  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      addToast({ message: 'Verification code copied to clipboard', type: 'success' })
      setTimeout(() => setCopiedCode(null), 2000)
    } catch {
      addToast({
        message: 'Could not copy automatically. Please copy the code manually.',
        type: 'error',
      })
    }
  }

  // Loading state
  if (loading) {
    return (
      <AnimatedPage>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
        </div>
      </AnimatedPage>
    )
  }

  // Error state
  if (error && !results) {
    return (
      <AnimatedPage>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Card className="p-8 text-center">
            <XCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
              Error Loading History
            </h2>
            <p className="text-gray-600 dark:text-gray-400 mb-4">{error.message}</p>
            <Button onClick={() => void refetch()} variant="primary">
              Retry
            </Button>
            {after && (
              <Button variant="outline" onClick={() => setBoundaries([])}>
                Latest attempts
              </Button>
            )}
          </Card>
        </div>
      </AnimatedPage>
    )
  }

  return (
    <AnimatedPage>
      <SEO
        title="Tests A+ History & Verification"
        description="View your test history, verify official academic scorecards, and track syllabus mastery progress."
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header with Quick Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
              Tests A+ History
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              Review your answers, check final scores and see which topics need practice.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Button
              variant="outline"
              onClick={() => navigate('/verify-scorecard')}
              className="flex items-center gap-2 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
            >
              <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Verify Scorecard
            </Button>
            <Button
              variant="primary"
              onClick={() => navigate('/tests-a')}
              className="flex items-center gap-2 shadow-md shadow-indigo-500/20"
            >
              <Target className="w-4 h-4" />
              Take Practice Test
            </Button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <Card className="p-4 text-center">
            <BarChart3 className="w-8 h-8 text-blue-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {stats.totalTests}
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-400">Graded tests</div>
          </Card>

          <Card className="p-4 text-center">
            <CheckCircle className="w-8 h-8 text-green-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {stats.passedTests}
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-400">Passed</div>
          </Card>

          <Card className="p-4 text-center">
            <TrendingUp className="w-8 h-8 text-purple-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {stats.averageScore}
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-400">Average Score</div>
          </Card>

          <Card className="p-4 text-center">
            <Award className="w-8 h-8 text-yellow-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-gray-900 dark:text-white">
              {stats.bestScore}
            </div>
            <div className="text-sm text-gray-500 dark:text-gray-400">Best Score</div>
          </Card>

          <Card className="col-span-2 lg:col-span-1 p-4 text-center border-indigo-300/50 bg-indigo-50/70 dark:border-indigo-800 dark:bg-indigo-950/40">
            <Target className="w-8 h-8 text-indigo-500 mx-auto mb-2" />
            <div className="text-2xl font-bold text-indigo-700 dark:text-indigo-300">
              {stats.passRate}
            </div>
            <div className="text-sm text-indigo-800 dark:text-indigo-200">Pass rate</div>
          </Card>
        </div>
        {waitingCount > 0 && (
          <p
            role="status"
            className="mb-6 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"
          >
            <Clock className="size-4 shrink-0" /> {waitingCount} awaiting results. Scores and pass
            rate update after grading.
          </p>
        )}

        {/* Badges Section */}
        {badges.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              Earned Badges
            </h2>
            <div className="flex flex-wrap gap-4">
              {badges
                .filter(b => b.isEarned)
                .map(badge => (
                  <div key={badge.id} className="flex items-center gap-2">
                    <BadgeDisplay badge={badge} size="md" />
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">
                        {badge.name}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
            {badges.filter(b => !b.isEarned).length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-3">
                  In Progress
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {badges
                    .filter(b => !b.isEarned)
                    .slice(0, 3)
                    .map(badge => (
                      <BadgeProgress key={badge.id} badge={badge} />
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Topic accuracy Breakdown */}
        {topicMasteryList.length > 0 && (
          <Card className="p-6 mb-8 border-slate-200 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-5 h-5 text-indigo-500" />
                  Topic accuracy
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Based on answered questions from your last 30 graded tests. Each topic needs at
                  least three answers for a rating.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {topicMasteryList.map(item => (
                <div
                  key={item.topic}
                  className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate"
                      title={item.topic}
                    >
                      {item.topic}
                    </span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                        item.status === 'Mastered'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : item.status === 'Proficient'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : item.attempts < 3
                              ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {item.accuracy}%
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        item.status === 'Mastered'
                          ? 'bg-emerald-500'
                          : item.status === 'Proficient'
                            ? 'bg-blue-500'
                            : item.attempts < 3
                              ? 'bg-slate-400'
                              : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, item.accuracy))}%` }}
                    />
                  </div>
                  <div className="flex justify-between items-center text-[11px] text-slate-400">
                    <span>
                      {item.correct} of {item.attempts} correct
                    </span>
                    <span>{item.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Filters */}
        <div className="flex items-center gap-2 mb-6 flex-wrap">
          <Filter className="w-5 h-5 text-gray-400 shrink-0" />
          <div className="flex gap-2 flex-wrap">
            {(['ALL', 'PASSED', 'FAILED', 'WAITING'] as const)
              .filter(f => f !== 'WAITING' || waitingCount || filter === 'WAITING')
              .map(f => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => {
                    setFilter(f)
                    setBoundaries([])
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    filter === f
                      ? 'bg-primary-600 text-white'
                      : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  {f === 'ALL' && 'All Tests'}
                  {f === 'PASSED' && 'Passed'}
                  {f === 'FAILED' && 'Failed'}
                  {f === 'WAITING' && 'Awaiting results'}
                </button>
              ))}
          </div>
        </div>

        {/* Trend Chart */}
        {chartData.length > 1 && (
          <Card className="p-6 mb-8">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-6">
              Score Trend
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                minHeight={0}
                initialDimension={{ width: 320, height: 220 }}
              >
                <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#374151"
                    opacity={0.2}
                  />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#6B7280', fontSize: 12 }}
                    dy={10}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#6B7280', fontSize: 12 }}
                    domain={[0, 100]}
                  />
                  <RechartsTooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: 'none',
                      boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                    }}
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    formatter={(value: any) => [`${value}%`, 'Score']}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#3b82f6"
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2, fill: '#fff' }}
                    activeDot={{ r: 6, strokeWidth: 0, fill: '#3b82f6' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2
            ref={listStart}
            tabIndex={-1}
            className="scroll-mt-24 text-lg font-semibold focus:outline-none"
          >
            Attempts
          </h2>
          {page && (
            <span role="status" className="text-sm text-slate-600 dark:text-slate-300">
              {changing ? 'Loading attempts…' : `Page ${boundaries.length + 1} · ${matching} total`}
            </span>
          )}
        </div>
        <div className="space-y-4" aria-busy={changing}>
          {changing ? (
            <Skeleton className="h-32" />
          ) : filteredHistory.length === 0 ? (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <Card className="p-5 sm:p-12 text-center border-dashed border-2 border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-800/50">
                <div className="w-24 h-24 bg-blue-50 dark:bg-blue-900/20 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Brain className="w-12 h-12 text-blue-500" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                  {after ? 'No more attempts on this page' : 'No test attempts found'}
                </h3>
                <p className="text-gray-500 dark:text-gray-400 max-w-md mx-auto mb-8">
                  {after
                    ? 'The results may have changed. Go back to the latest attempts.'
                    : filter === 'WAITING'
                      ? 'Your submitted tests have all been graded.'
                      : filter === 'ALL'
                        ? "You haven't taken any tests yet. Start practicing to see your progress and earn badges!"
                        : `No ${filter.toLowerCase()} tests found. Keep practicing!`}
                </p>
                {after ? (
                  <Button onClick={() => goToPage([])}>Latest attempts</Button>
                ) : filter !== 'ALL' ? (
                  <Button onClick={() => setFilter('ALL')}>Show all attempts</Button>
                ) : (
                  <Button
                    onClick={() => navigate('/tests-a')}
                    variant="primary"
                    className="px-8 shadow-lg shadow-blue-500/20"
                  >
                    Browse Practice Tests
                  </Button>
                )}
              </Card>
            </motion.div>
          ) : (
            filteredHistory.map((attempt, index) => {
              if (attempt.grading_status)
                return (
                  <Card
                    key={attempt.id}
                    className="flex flex-col gap-4 sm:flex-row sm:items-center justify-between p-4 sm:p-6 border-indigo-200/70 bg-white/80 backdrop-blur-sm dark:border-indigo-800/60 dark:bg-slate-900/80"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                        <Clock size={21} />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-semibold [overflow-wrap:anywhere]">
                          {attempt.test_title}
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          <strong className="text-indigo-700 dark:text-indigo-300">
                            {attempt.grading_status === 'pending' ? 'Grading' : 'Needs review'}
                          </strong>
                          {' · '}
                          {formatDate(attempt.submitted_at ?? attempt.started_at)}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      className="shrink-0"
                      onClick={() => handleViewResults(attempt.id)}
                    >
                      View submission
                    </Button>
                  </Card>
                )
              if (!graded(attempt)) {
                return (
                  <Card
                    key={attempt.id}
                    className="flex flex-wrap justify-between items-center gap-3 p-5"
                  >
                    <div className="min-w-0">
                      <h3 className="font-semibold break-words">{attempt.test_title}</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {attempt.status === 'in_progress'
                          ? attempt.time_remaining_seconds === 0
                            ? 'Time is up'
                            : 'In progress'
                          : attempt.incomplete
                            ? 'Incomplete'
                            : attempt.status}{' '}
                        · {attempt.answered_count ?? 0} answered
                      </p>
                    </div>
                    {attempt.incomplete && (
                      <Button variant="outline" onClick={() => handleViewResults(attempt.id)}>
                        View feedback
                      </Button>
                    )}
                    {attempt.status === 'in_progress' && (
                      <Button
                        onClick={() =>
                          void navigate(
                            `/tests-a/${encodeURIComponent(attempt.test)}?resume=${encodeURIComponent(attempt.id)}`
                          )
                        }
                      >
                        {attempt.time_remaining_seconds === 0
                          ? 'Submit saved answers'
                          : 'Resume test'}
                      </Button>
                    )}
                  </Card>
                )
              }
              const audit = getAttemptAudit(attempt)
              const isDownloading = downloadingAttemptId === attempt.id
              const isCodeCopied = copiedCode === audit.verificationHash

              return (
                <motion.div
                  key={attempt.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index, 5) * 0.035 }}
                >
                  <Card className="p-3 sm:p-6 hover:shadow-lg transition-all border-slate-200/80 dark:border-slate-800">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                      {/* Left: Test Info & Cryptographic Seal */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start gap-3.5">
                          <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                              attempt.passed
                                ? 'bg-emerald-100 dark:bg-emerald-900/30'
                                : 'bg-red-100 dark:bg-red-900/30'
                            }`}
                          >
                            {attempt.passed ? (
                              <Trophy className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <RotateCcw className="w-6 h-6 text-red-600 dark:text-red-400" />
                            )}
                          </div>
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <h3 className="font-semibold text-lg text-slate-900 dark:text-white truncate">
                              {(attempt as any).test_title ??
                                (attempt as any).test?.title ??
                                (typeof attempt.test === 'string' && attempt.test
                                  ? attempt.test
                                  : 'Test Assessment')}
                            </h3>

                            <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 flex-wrap">
                              <span className="capitalize">
                                {attempt.status === 'submitted'
                                  ? 'Completed'
                                  : attempt.status === 'abandoned'
                                    ? 'Abandoned'
                                    : 'Timed out'}
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                                {formatDate(attempt.submitted_at ?? attempt.started_at)}
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-gray-400" />
                                {formatDuration(attempt.time_taken_seconds ?? 0)}
                              </span>
                              <span>•</span>
                              <span className="flex items-center gap-1">
                                <Target className="w-3.5 h-3.5 text-gray-400" />
                                {attempt.answered_count ?? attempt.answers?.length ?? 0} answered
                              </span>
                            </div>

                            {/* Cryptographic Seal & Verification Reference */}
                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                              <span className="inline-flex max-w-full break-all items-center gap-1.5 px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-mono">
                                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                {audit.verificationHash}
                              </span>
                              <button
                                onClick={() => void handleCopyCode(audit.verificationHash)}
                                className="min-h-6 text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 transition-colors"
                                title="Copy verification code"
                              >
                                {isCodeCopied ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <FileText className="w-3 h-3" />
                                )}
                                {isCodeCopied ? 'Copied' : 'Copy'}
                              </button>
                              <button
                                onClick={() =>
                                  navigate(
                                    `/verify-scorecard?code=${encodeURIComponent(audit.verificationHash)}&attempt=${encodeURIComponent(attempt.id)}`
                                  )
                                }
                                className="min-h-6 text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Verify Record
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right: Score & Comprehensive Actions */}
                      <div className="flex flex-col sm:flex-row lg:items-center gap-3">
                        <div className="text-center sm:text-right shrink-0">
                          <p
                            className={`text-3xl font-extrabold ${
                              attempt.passed ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {percentage(attempt)}%
                          </p>
                          <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                            {attempt.passed ? 'Passed' : 'Failed'}
                          </p>
                        </div>

                        {/* Action buttons grid */}
                        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 shrink-0">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewResults(attempt.id)}
                            className="text-xs"
                          >
                            View Results
                            <ChevronRight className="w-3.5 h-3.5 ml-1" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelection(attempt.id)}
                            className="text-xs border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
                          >
                            <BookOpen className="w-3.5 h-3.5 mr-1" />
                            Drill-Down
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadScorecard(attempt)}
                            disabled={isDownloading}
                            className="text-xs text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                          >
                            <Download className="w-3.5 h-3.5 mr-1" />
                            {isDownloading ? 'Exporting...' : 'PDF Scorecard'}
                          </Button>
                          <Button
                            variant={attempt.passed ? 'outline' : 'primary'}
                            size="sm"
                            onClick={() => {
                              const testId =
                                typeof attempt.test === 'object' && attempt.test !== null
                                  ? (attempt.test as any).id
                                  : (attempt.test ?? (attempt as any).test_id)
                              if (testId) handleRetakeTest(testId)
                            }}
                            className="text-xs"
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            Retake
                          </Button>
                        </div>
                      </div>
                    </div>
                  </Card>
                </motion.div>
              )
            })
          )}
        </div>

        {(after || page?.next) && (
          <nav
            aria-label="History pages"
            className="mt-5 flex flex-wrap justify-between gap-3 pb-6"
          >
            <Button
              variant="outline"
              disabled={!after || changing}
              onClick={() => goToPage(boundaries.slice(0, -1))}
            >
              <ChevronLeft size={16} /> Newer
            </Button>
            <Button
              disabled={!page?.next || changing}
              onClick={() => {
                if (page?.next) goToPage([...boundaries, page.next])
              }}
            >
              Older <ChevronRight size={16} />
            </Button>
          </nav>
        )}

        {/* Topic & Ability Drill-Down Modal */}
        <AnimatePresence>
          {selectedAttempt && (
            <Modal
              isOpen={Boolean(selectedAttempt)}
              onClose={() => setSelection(null)}
              title="Assessment Drill-Down & Verification"
              size="lg"
            >
              <div className="space-y-6 pt-2">
                {/* Attempt Header Summary */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white">
                        {(selectedAttempt as any).test_title ??
                          (selectedAttempt as any).test?.title ??
                          'Diagnostic Assessment'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Attempt ID: <span className="font-mono">{selectedAttempt.id}</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`text-2xl font-black ${selectedAttempt.passed ? 'text-emerald-600' : 'text-rose-600'}`}
                      >
                        {percentage(selectedAttempt)}%
                      </span>
                      <p className="text-xs text-slate-500 dark:text-slate-400 uppercase">
                        {selectedAttempt.passed ? 'Passed' : 'Needs Practice'}
                      </p>
                    </div>
                  </div>

                  {/* Verification Digest */}
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs flex-wrap gap-2">
                    <span className="font-mono text-indigo-700 dark:text-indigo-300">
                      Hash: {getAttemptAudit(selectedAttempt).verificationHash}
                    </span>
                    <button
                      onClick={() =>
                        navigate(
                          `/verify-scorecard?code=${encodeURIComponent(getAttemptAudit(selectedAttempt).verificationHash)}&attempt=${encodeURIComponent(selectedAttempt.id)}`
                        )
                      }
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      View Public Certificate
                    </button>
                  </div>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/60 text-center">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Duration</span>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1">
                      {formatDuration(selectedAttempt.time_taken_seconds ?? 0)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/60 text-center">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Time per answer
                    </span>
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1">
                      {answered(selectedAttempt) && selectedAttempt.time_taken_seconds > 0
                        ? `${Math.round(selectedAttempt.time_taken_seconds / answered(selectedAttempt))} sec`
                        : '—'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs text-gray-500 dark:text-gray-400">Answered</span>
                    <p className="font-semibold">{answered(selectedAttempt)}</p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => handleViewResults(selectedAttempt.id)}
                >
                  <BookOpen className="mr-2 size-4" />
                  Review answers
                </Button>

                {/* Modal Footer Actions */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Button variant="outline" onClick={() => setSelection(null)}>
                    Close
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleDownloadScorecard(selectedAttempt)}
                    className="flex items-center gap-1.5 text-emerald-600 border-emerald-300 dark:border-emerald-800"
                  >
                    <Download className="w-4 h-4" />
                    Download PDF
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => {
                      const testId =
                        typeof selectedAttempt.test === 'object' && selectedAttempt.test !== null
                          ? (selectedAttempt.test as any).id
                          : (selectedAttempt.test ?? (selectedAttempt as any).test_id)
                      if (testId) {
                        setSelection(null)
                        handleRetakeTest(testId)
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Retake Test
                  </Button>
                </div>
              </div>
            </Modal>
          )}
        </AnimatePresence>
      </div>
    </AnimatedPage>
  )
}

export default TestsAHistoryPage
