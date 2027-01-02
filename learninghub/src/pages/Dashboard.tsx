import StudyFocus from '../components/StudyFocus'
import { hasComputingContent } from '../utils/studyPaths'
import { lazy, Suspense, useState, useCallback, memo, useEffect, useMemo } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  Clock,
  BookOpen,
  Library,
  GraduationCap,
  BellRing,
  RotateCcw,
  Brain,
  Trophy,
  Target,
  Sparkles,
  MessageCircle,
  AlertCircle,
  Flame,
  ArrowRight,
  ChevronRight,
  LayoutGrid,
  CheckCircle2,
  BarChart3,
  Briefcase,
} from 'lucide-react'

import { SEO } from '../components/SEO'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { fetchApi } from '../utils/api'
import { Card } from '../components/ui/Card'
import { Skeleton } from '../components/ui/Skeleton'
import AnimatedPage from '../components/AnimatedPage'
import { SectionErrorBoundary } from '../components/SectionErrorBoundary'

import type { TestQuestion } from '../services/testsAService'
import { dashboardService } from '../services/dashboardService'
import { PracticeSuggestion } from '../components/dashboard/PracticeSuggestion'
import { StudyNext, type StudyPlan } from '../components/dashboard/StudyNext'
import { DashboardPomodoroWidget } from '../components/dashboard/DashboardPomodoroWidget'

const AILearningEngine = lazy(() => import('../components/AILearningEngine'))
const DashboardScratchpadWidget = lazy(() =>
  import('../components/dashboard/DashboardScratchpadWidget').then(m => ({
    default: m.DashboardScratchpadWidget,
  }))
)
const ContestCountdownWidget = lazy(() =>
  import('../components/dashboard/ContestCountdownWidget').then(m => ({
    default: m.ContestCountdownWidget,
  }))
)
const DailyMomentumQuestWidget = lazy(() =>
  import('../components/dashboard/DailyMomentumQuestWidget').then(m => ({
    default: m.DailyMomentumQuestWidget,
  }))
)
const ScholarOnboardingTourCard = lazy(() =>
  import('../components/dashboard/ScholarOnboardingTourCard').then(m => ({
    default: m.ScholarOnboardingTourCard,
  }))
)

const WeeklyStudyAreaChart = lazy(() =>
  import('../components/dashboard/WeeklyStudyAreaChart').then(m => ({
    default: m.WeeklyStudyAreaChart,
  }))
)

const TopicMasteryRadar = lazy(() =>
  import('../components/dashboard/TopicMasteryRadar').then(m => ({ default: m.TopicMasteryRadar }))
)

const SpeedTrendWidget = lazy(() =>
  import('../components/dashboard/SpeedTrendWidget').then(m => ({ default: m.SpeedTrendWidget }))
)

const SmartLearningToolsWidget = lazy(() =>
  import('../components/dashboard/SmartLearningToolsWidget').then(m => ({
    default: m.SmartLearningToolsWidget,
  }))
)

const CareerRoiCalculatorWidget = lazy(() =>
  import('../components/dashboard/CareerRoiCalculatorWidget').then(m => ({
    default: m.CareerRoiCalculatorWidget,
  }))
)

const ExamSyllabusBlueprintWidget = lazy(() =>
  import('../components/dashboard/ExamSyllabusBlueprintWidget').then(m => ({
    default: m.ExamSyllabusBlueprintWidget,
  }))
)

import { calculateLevel } from '../utils/number'

const AITestGeneratorModal = lazy(() =>
  import('../components/AITestGeneratorModal').then(m => ({ default: m.AITestGeneratorModal }))
)

type DashboardTab = 'today' | 'focus' | 'analytics' | 'career' | 'blueprint'

const Dashboard = memo(function Dashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  const userId = useStore(state => state.auth.user?.id)
  const isAuthenticated = useStore(state => state.auth.isAuthenticated)
  const username = useStore(state => state.auth.user?.username)
  const isPro = useStore(state => state.auth.user?.isPro)
  const progressXp = useStore(state => state.progress.xp)
  const progressStreak = useStore(state => state.progress.streak)
  const progressLevel = useStore(state => state.progress.level)
  const addToast = useStore(state => state.addToast)
  const targets = useLearningContextStore(s => s.targetExams) ?? []
  const authority = useLearningContextStore(s => s.examAuthority)
  const switchExam = useLearningContextStore(s => s.switchExam)
  const activeExam = useLearningContextStore(state => state.activeExam)

  const [isAIModalOpen, setIsAIModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<DashboardTab>('today')

  useEffect(() => {
    if (location.state && (location.state as { paymentSuccess?: boolean }).paymentSuccess) {
      addToast({
        message: '🎉 Payment confirmed! Your subscription has been activated.',
        type: 'success',
      })
      window.history.replaceState({}, document.title)
    }
  }, [location.state, addToast])

  const startTestAttempt = useStore(state => state.startTestAttempt)
  const setTestQuestions = useStore(state => state.setTestQuestions)

  const handleTestGenerated = useCallback(
    (testData: {
      questions: TestQuestion[]
      testId: string
      testTitle: string
      totalQuestions: number
      timeLimit: number
      attemptId: string
    }) => {
      startTestAttempt(
        testData.testId,
        testData.testTitle,
        testData.totalQuestions,
        testData.timeLimit
      )
      setTestQuestions(
        testData.questions,
        {
          testId: testData.testId,
          testTitle: testData.testTitle,
          totalQuestions: testData.totalQuestions,
          timeLimit: testData.timeLimit,
        },
        testData.attemptId
      )
      void navigate(`/tests-a/${testData.testId}`)
    },
    [startTestAttempt, setTestQuestions, navigate]
  )

  const {
    data: plan,
    isLoading,
    error: dashboardError,
    refetch,
  } = useQuery({
    queryKey: ['study-today', userId, activeExam?.id],
    enabled: isAuthenticated && Boolean(userId),
    queryFn: async ({ signal }) => {
      const suffix = activeExam ? `?examId=${encodeURIComponent(activeExam.id)}` : ''
      const { data } = await fetchApi<{ data: StudyPlan }>(`/study/today${suffix}`, {
        signal,
        bypassCache: true,
      })
      if (!Array.isArray(data?.recentTests)) throw new Error('Plan unavailable')
      return data
    },
    refetchInterval: query => (query.state.data?.testsPending ? 15000 : false),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  })

  useEffect(() => {
    if (activeTab === 'career' && !hasComputingContent(activeExam)) setActiveTab('today')
    if (activeTab === 'blueprint' && !(activeExam && !hasComputingContent(activeExam)))
      setActiveTab('today')
  }, [activeTab, activeExam])

  // The analytics service reports account-wide results. Show it only on request.
  const { data: analyticsData } = useQuery({
    queryKey: ['dashboard-analytics-telemetry', userId, plan?.testsGraded],
    enabled: !activeExam && (activeTab === 'analytics' || activeTab === 'focus'),
    queryFn: () => dashboardService.getDashboardAnalytics(),
  })

  useEffect(() => {
    if (!plan?.nextDue) return
    const wait = new Date(plan.nextDue).getTime() - Date.now()
    if (!Number.isFinite(wait) || wait < 0 || wait > 2147482000) return
    const timer = window.setTimeout(() => void refetch(), wait + 1000)
    return () => window.clearTimeout(timer)
  }, [plan?.nextDue, refetch])

  const weakTopic = useMemo(() => {
    const raw = analyticsData?.topicMastery as
      | { topics?: Array<{ topicName?: string; accuracy: number; totalAttempts?: number }> }
      | Record<string, { topicName?: string; accuracy: number; totalAttempts?: number }>
      | undefined
    if (!raw || typeof raw !== 'object') return undefined
    const topics =
      'topics' in raw && Array.isArray(raw.topics)
        ? raw.topics
        : Object.values(raw).filter(
            (t): t is { topicName?: string; accuracy: number; totalAttempts?: number } =>
              Boolean(t && typeof t === 'object' && 'accuracy' in t)
          )
    let lowest = 75
    let name: string | undefined
    for (const topic of topics) {
      if (
        topic &&
        Number.isFinite(topic.accuracy) &&
        topic.accuracy < lowest &&
        (topic.totalAttempts ?? 0) >= 2
      ) {
        lowest = topic.accuracy
        name = topic.topicName
      }
    }
    return name
  }, [analyticsData?.topicMastery])

  const stats = {
    testsAttempted: plan?.testsAttempted ?? 0,
    testsPassed: plan?.testsPassed ?? 0,
    totalXp: progressXp || 0,
    currentStreak: progressStreak || 0,
    level: progressLevel || 1,
    recentTests: plan?.recentTests ?? [],
  }

  const gradedCount = plan?.testsGraded ?? stats.testsAttempted
  const waiting = stats.testsAttempted - gradedCount
  const passRate = gradedCount > 0 ? Math.round((stats.testsPassed / gradedCount) * 100) : 0
  const recentGrades = stats.recentTests.filter(test => test.score !== null && !test.gradingStatus)

  const currentLevel = calculateLevel(stats.totalXp)
  return (
    <AnimatedPage className="relative max-w-6xl mx-auto sm:px-6 py-1 sm:py-5 space-y-4 sm:space-y-5 min-h-screen">
      <SEO
        title="Study dashboard | LearningHub"
        description="Find lessons, practice tests and updates for your study focus."
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0">
            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight [overflow-wrap:anywhere]"
            >
              Welcome back, {username || 'Scholar'}
            </motion.h1>
          </div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.15, duration: 0.4 }}
            className="text-sm text-gray-500 dark:text-gray-400"
          >
            {activeExam
              ? `Your study plan for ${activeExam.name}`
              : 'Choose a study focus to personalise lessons, tests and review.'}
          </motion.p>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:shrink-0">
          <Link
            to="/ai-tutor/chats"
            className="inline-flex flex-1 md:flex-none items-center justify-center gap-2 min-h-11 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <MessageCircle size={17} aria-hidden="true" /> Tutor chat
          </Link>
          <button
            type="button"
            onClick={() => setIsAIModalOpen(true)}
            className="inline-flex flex-auto md:flex-none items-center justify-center gap-2 min-h-11 rounded-xl border border-indigo-300 text-sm font-semibold px-3 text-indigo-800 hover:bg-indigo-50 dark:text-indigo-200 dark:hover:bg-indigo-950 whitespace-nowrap"
          >
            <Sparkles size={17} aria-hidden="true" />
            Generate AI Test
          </button>
        </div>
      </div>
      <section aria-label="Study plan" className="space-y-4">
        <StudyFocus />
        {isLoading && (
          <div role="status">
            <Skeleton className="h-52 rounded-3xl" />
            <span className="sr-only">Loading your plan</span>
          </div>
        )}
        {dashboardError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-3 text-amber-950"
          >
            <AlertCircle size={18} />
            {plan
              ? 'Showing your last saved plan.'
              : 'Your plan is unavailable. You can still open the library.'}
            <button className="min-h-11 underline" onClick={() => void refetch()}>
              Retry
            </button>
          </div>
        )}
        {plan && <StudyNext plan={plan} />}
        {plan && userId && (
          <PracticeSuggestion userId={userId} examId={activeExam?.id} plan={plan} />
        )}
        {activeExam && (
          <details className="px-1 text-sm">
            <summary className="cursor-pointer py-3 font-semibold">
              {activeExam.name} Preparation &amp; Syllabus Mastery
            </summary>
            {authority && <p>{authority}</p>}
            <ul className="flex flex-wrap gap-2">
              {activeExam.subjects?.map(subject => (
                <li className="my-2 rounded-lg bg-teal-50 p-2 text-teal-950" key={subject.id}>
                  {subject.name}
                </li>
              ))}
            </ul>
            {targets.length > 1 && (
              <div className="flex flex-wrap gap-3">
                {targets.map(target => (
                  <button
                    key={target.id}
                    aria-pressed={target.id === activeExam.id}
                    className="min-h-11 underline"
                    onClick={() => void switchExam(target)}
                  >
                    {target.name}
                  </button>
                ))}
              </div>
            )}
          </details>
        )}
        <nav aria-label="Study shortcuts" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { href: '/library', title: 'My Library', Icon: Library },
            { href: '/tests-a', title: 'Tests A+', Icon: Brain },
            { href: '/updates', title: 'Student Updates', Icon: BellRing },
            { href: '/review', title: 'Mistake review', Icon: RotateCcw },
            { href: '/library?view=Courses', title: 'Courses', Icon: GraduationCap },
            ...(hasComputingContent(activeExam)
              ? [{ href: '/library?tab=ebooks', title: 'Ebooks', Icon: BookOpen }]
              : [{ href: '/library?view=Revision', title: 'Revision', Icon: BookOpen }]),
          ].map(({ href, title, Icon }) => (
            <Link
              key={href}
              to={href}
              className="group flex min-h-14 min-w-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-indigo-800 transition-colors hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-200 sm:gap-3 sm:p-4"
            >
              <Icon
                size={18}
                aria-hidden="true"
                className="shrink-0 text-indigo-600 dark:text-indigo-300 motion-safe:transition-transform motion-safe:group-hover:scale-110"
              />
              <strong className="text-sm leading-snug sm:text-base">{title}</strong>
            </Link>
          ))}
        </nav>
      </section>

      {plan && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: 'Assessments Taken',
              value: stats.testsAttempted,
              detail: waiting
                ? `${waiting} awaiting results`
                : stats.testsAttempted
                  ? 'Graded tests'
                  : 'Start Today',
              Icon: Brain,
            },
            {
              label: 'Pass rate',
              value: gradedCount ? `${passRate}%` : '—',
              detail: gradedCount
                ? `${stats.testsPassed} of ${gradedCount} passed`
                : 'No final scores yet',
              Icon: Target,
            },
            {
              label: `Level ${currentLevel}`,
              value: `${stats.totalXp.toLocaleString()} XP`,
              detail: 'Account total',
              Icon: Trophy,
            },
            {
              label: 'Study streak',
              value: `${stats.currentStreak} ${stats.currentStreak === 1 ? 'day' : 'days'}`,
              detail: 'Across all paths',
              Icon: Flame,
            },
          ].map(({ label, value, detail, Icon }) => (
            <div
              key={label}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:p-4"
            >
              <dt className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Icon size={16} className="hidden shrink-0 text-indigo-500 md:block" />
                {label}
              </dt>
              <dd className="my-1 text-lg font-bold tabular-nums sm:text-2xl [overflow-wrap:anywhere]">
                {value}
              </dd>
              <dd className="text-xs text-slate-600 dark:text-slate-300">{detail}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 p-1 bg-gray-100/60 dark:bg-slate-800/40 rounded-2xl">
        {[
          { id: 'today', label: 'Today', icon: LayoutGrid },
          { id: 'focus', label: 'Study tools', icon: CheckCircle2 },
          { id: 'analytics', label: 'Progress', icon: BarChart3 },
          { id: 'career', label: 'Career', icon: Briefcase },
          { id: 'blueprint', label: 'Exam Blueprint', icon: BookOpen },
        ]
          .filter(tab => {
            if (tab.id === 'career') return hasComputingContent(activeExam)
            if (tab.id === 'blueprint')
              return Boolean(activeExam) && !hasComputingContent(activeExam)
            return true
          })
          .map(tab => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.id as DashboardTab)}
                className={`relative min-h-11 px-2 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isActive
                    ? 'text-white'
                    : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="dashboard-tab-active"
                    className="absolute inset-0 bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl shadow-lg shadow-indigo-600/20"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                <Icon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            )
          })}
      </div>

      <Suspense fallback={<p role="status">Opening study tools…</p>}>
        {activeTab === 'focus' && (
          <>
            <SectionErrorBoundary sectionName="Smart Learning Tools">
              <SmartLearningToolsWidget />
            </SectionErrorBoundary>
            <SectionErrorBoundary sectionName="Orientation Guide">
              <ScholarOnboardingTourCard
                onLaunchAITest={() => setIsAIModalOpen(true)}
                userName={username}
              />
            </SectionErrorBoundary>
          </>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column (Main Analytics & Recent Activity) - Span 2 */}
          <div className="lg:col-span-2 min-w-0 space-y-6">
            {activeTab === 'focus' && (
              <SectionErrorBoundary sectionName="Daily Momentum Quest">
                <DailyMomentumQuestWidget weakTopic={activeExam ? undefined : weakTopic} />
              </SectionErrorBoundary>
            )}

            {hasComputingContent(activeExam) && activeTab === 'career' && (
              <SectionErrorBoundary sectionName="Career ROI Calculator">
                <CareerRoiCalculatorWidget />
              </SectionErrorBoundary>
            )}

            {activeExam && !hasComputingContent(activeExam) && activeTab === 'blueprint' && (
              <SectionErrorBoundary sectionName="Exam Syllabus Blueprint">
                <ExamSyllabusBlueprintWidget />
              </SectionErrorBoundary>
            )}

            {!activeExam && activeTab === 'analytics' && (
              <SectionErrorBoundary sectionName="Weekly Study Chart">
                <WeeklyStudyAreaChart data={analyticsData?.accuracyTrend ?? []} />
              </SectionErrorBoundary>
            )}

            {activeExam && activeTab === 'analytics' && plan && (
              <section className="rounded-2xl bg-white p-5 dark:bg-slate-900">
                <h2 className="font-bold">{activeExam.name} · Score trend</h2>
                <p className="mt-1 text-sm">
                  {recentGrades.length
                    ? 'Final scores from recent submissions, oldest first'
                    : 'Complete a test to see your scores.'}
                </p>
                <ol className="mt-4 space-y-3">
                  {[...recentGrades].reverse().map(test => (
                    <li key={test.id}>
                      <Link
                        className="flex items-center justify-between gap-2 text-sm"
                        to={`/tests-a?attempt=${encodeURIComponent(test.id)}`}
                      >
                        <span className="truncate">{test.title}</span>
                        <strong>{test.score}%</strong>
                      </Link>
                      <div
                        className="mt-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${Math.min(100, Math.max(0, test.score ?? 0))}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {plan && (activeTab === 'today' || activeTab === 'analytics') && (
              <Card className="p-4 space-y-4 border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    Recent results
                  </h3>
                  <button
                    type="button"
                    onClick={() => void navigate('/tests-a-history')}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 group"
                  >
                    <span>Full history</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>

                {stats.recentTests.length > 0 ? (
                  <div className="space-y-2">
                    {stats.recentTests.map(test => (
                      <Link
                        key={test.id}
                        to={`/tests-a?attempt=${encodeURIComponent(test.id)}`}
                        className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950"
                      >
                        <div className="flex min-w-0 items-center gap-3 [overflow-wrap:anywhere]">
                          <div
                            className={`shrink-0 p-2 rounded-xl text-xs font-black ${
                              test.gradingStatus
                                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                : test.passed
                                  ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {test.gradingStatus ? (
                              <Clock size={16} aria-hidden />
                            ) : (
                              `${test.score}%`
                            )}
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                              {test.title}
                            </h4>
                            <p className="text-xs text-gray-600 dark:text-gray-300">
                              {test.gradingStatus === 'pending'
                                ? 'Grading'
                                : test.gradingStatus === 'review'
                                  ? 'Needs review'
                                  : test.passed
                                    ? 'Passed'
                                    : 'Keep practising'}
                            </p>
                          </div>
                        </div>

                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 opacity-70 group-hover/test:opacity-100 transition-opacity">
                          Review{' '}
                          <ArrowRight className="w-3 h-3 group-hover/test:translate-x-0.5 transition-transform" />
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center rounded-2xl bg-gray-50/50 dark:bg-slate-950/40 border border-dashed border-gray-200 dark:border-slate-800 space-y-3">
                    <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                      Your first scorecard and learning insights will appear here after you finish a
                      practice test.
                    </p>
                    <button
                      type="button"
                      onClick={() => void navigate('/tests-a')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      <span>Start your first practice test</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </Card>
            )}

            {/* Topic Mastery Radar */}
            {!activeExam &&
              activeTab === 'analytics' &&
              analyticsData?.topicMastery &&
              Object.keys(analyticsData.topicMastery).length > 0 && (
                <SectionErrorBoundary sectionName="Topic Mastery Radar">
                  <TopicMasteryRadar topicMastery={analyticsData.topicMastery} />
                </SectionErrorBoundary>
              )}

            {/* AI Learning Recommendations */}
            {activeTab === 'analytics' && !activeExam && (
              <SectionErrorBoundary sectionName="AI Learning Engine">
                <AILearningEngine />
              </SectionErrorBoundary>
            )}
          </div>

          {/* Right Column: Productivity Tools & Countdowns - Span 1 */}
          <div className="min-w-0 space-y-6">
            {/* Pomodoro Focus Timer */}
            <DashboardPomodoroWidget />

            {/* Contest Countdown */}
            {!activeExam && activeTab === 'focus' && (
              <SectionErrorBoundary sectionName="Contest Countdown">
                <ContestCountdownWidget />
              </SectionErrorBoundary>
            )}

            {/* Speed Trend */}
            {activeTab === 'analytics' &&
              !activeExam &&
              analyticsData?.speedTrend &&
              analyticsData.speedTrend.length > 0 && (
                <SectionErrorBoundary sectionName="Speed Trend">
                  <SpeedTrendWidget data={analyticsData.speedTrend} />
                </SectionErrorBoundary>
              )}

            {/* Scratchpad */}
            {activeTab === 'focus' && (
              <SectionErrorBoundary sectionName="Study Scratchpad">
                <DashboardScratchpadWidget />
              </SectionErrorBoundary>
            )}
            {!isPro && (
              <Link
                className="inline-flex min-h-11 items-center font-semibold text-indigo-700 underline dark:text-indigo-300"
                to="/pricing"
              >
                Compare free and paid plans
              </Link>
            )}
          </div>
        </div>
      </Suspense>
      {isAIModalOpen && (
        <SectionErrorBoundary sectionName="AI Test Generator">
          <Suspense fallback={<p role="status">Opening test generator…</p>}>
            <AITestGeneratorModal
              isOpen={isAIModalOpen}
              onClose={() => setIsAIModalOpen(false)}
              onTestGenerated={handleTestGenerated}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </AnimatedPage>
  )
})

export default Dashboard
