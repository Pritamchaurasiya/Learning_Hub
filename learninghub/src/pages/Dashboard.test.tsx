import type { ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import { render } from '../test/test-utils'
import Dashboard from './Dashboard'
import * as apiModule from '../utils/api'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'

vi.mock('../utils/api', () => ({
  fetchApi: vi.fn(),
}))

vi.mock('../components/AILearningEngine', () => ({
  default: () => <div data-testid="ai-learning-engine">AILearningEngine</div>,
}))

// Mock recharts to avoid ResizeObserver issues in test environment
vi.mock('recharts', () => {
  return {
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div data-testid="responsive-container">{children}</div>
    ),
    AreaChart: ({ children }: { children: ReactNode }) => (
      <div data-testid="area-chart">{children}</div>
    ),
    RadarChart: ({ children }: { children: ReactNode }) => (
      <div data-testid="radar-chart">{children}</div>
    ),
    Area: () => null,
    Radar: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    PolarGrid: () => null,
    PolarAngleAxis: () => null,
  }
})

describe('Dashboard Component', () => {
  const plan = {
    testsAttempted: 2,
    testsPassed: 1,
    resume: null,
    lesson: null,
    dueCount: 0,
    nextDue: null,
    recentTests: [
      { id: 'att-1', title: 'Algorithms & Data Structures Assessment', score: 85, passed: true },
      { id: 'att-2', title: 'Dynamic Programming Deep Dive', score: 45, passed: false },
    ],
  }
  const tab = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  beforeEach(() => {
    vi.clearAllMocks()
    useLearningContextStore.setState({
      activeExam: null,
      activeSubjects: [],
      targetExams: [],
      examAuthority: null,
    })
    useStore.setState({
      auth: {
        isAuthenticated: true,
        user: {
          id: 'usr-1',
          username: 'Ada Lovelace',
          email: 'ada@example.com',
          role: 'STUDENT',
          xp: 1250,
          level: 4,
          streak: 7,
          lastActive: new Date().toISOString(),
        },
        isHydrated: true,
      },
      progress: {
        completedCourses: [],
        currentCourse: null,
        xp: 1250,
        level: 4,
        streak: 7,
        bookmarks: [],
        notes: {},
        lastActive: new Date().toISOString(),
      },
    })

    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url.startsWith('/study/today')) return { data: plan }
      if (url === '/study/paths') return { data: [] }
      return { data: null }
    })
  })

  it('keeps the lesson and due review separate from targeted practice', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async url => {
      if (url.startsWith('/study/today'))
        return {
          data: {
            ...plan,
            dueCount: 2,
            lesson: { id: 'lesson', title: 'A lesson', nextPracticeId: 'skip' },
          },
        }
      if (url.startsWith('/recommendations/next-test?'))
        return {
          data: [
            { testId: 'skip', testTitle: 'Lesson duplicate', questionCount: 2 },
            {
              testId: 'logic',
              testTitle: 'Number patterns',
              mode: 'PRACTICE',
              questionCount: 10,
              matchingQuestionCount: 4,
              estimatedTime: 15,
              evidence: { topic: 'Algebra', attempts: 4, correct: 1 },
              reason: 'Practise Algebra. You answered 1 of 4 correctly.',
            },
          ],
        }
      return { data: [] }
    })
    render(<Dashboard />)
    expect(await screen.findByRole('link', { name: 'Start review' })).toHaveAttribute(
      'href',
      '/review'
    )
    expect(await screen.findByRole('link', { name: 'Start practice' })).toHaveAttribute(
      'href',
      '/tests-a/logic'
    )
    expect(screen.queryByText('Lesson duplicate')).not.toBeInTheDocument()
    expect(screen.getByText('4 on focus topics')).toBeInTheDocument()
    expect(screen.getByText(/You answered 1 of 4/)).toBeInTheDocument()
  })

  it('renders dashboard welcome header, stats cards, and AI trigger button', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Ada Lovelace/i)).toBeInTheDocument()
      expect(screen.getByText(/Generate Custom AI Test|Generate AI Test/i)).toBeInTheDocument()
    })

    expect((await screen.findAllByText(/Level 3/i))[0]).toBeInTheDocument()
    expect(screen.getByText(/Algorithms & Data Structures Assessment/i)).toBeInTheDocument()
  })

  it('opens AI Test Generator modal when trigger button is clicked', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Generate Custom AI Test|Generate AI Test/i)).toBeInTheDocument()
    })

    const generateButton = screen.getByText(/Generate Custom AI Test|Generate AI Test/i)
    fireEvent.click(generateButton)

    await waitFor(() => {
      expect(screen.getByText('AI Dynamic Test Generation')).toBeInTheDocument()
    })
  })

  it('renders recent test results including passed and failed assessments', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Algorithms & Data Structures Assessment/i)).toBeInTheDocument()
    })

    // Check that the pass/fail statuses are rendered
    expect(screen.getByText('85%')).toBeInTheDocument()
    expect(screen.getByText('45%')).toBeInTheDocument()
    expect(screen.getByText(/Dynamic Programming Deep Dive/i)).toBeInTheDocument()
  })

  it('keeps pending and review attempts out of pass rates and failure labels', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async url =>
      url.startsWith('/study/today')
        ? {
            data: {
              ...plan,
              testsAttempted: 3,
              testsGraded: 1,
              testsPending: 1,
              recentTests: [
                plan.recentTests[0],
                {
                  id: 'waiting',
                  title: 'Essay',
                  score: null,
                  passed: null,
                  gradingStatus: 'pending',
                },
                {
                  id: 'review',
                  title: 'Short answer',
                  score: null,
                  passed: null,
                  gradingStatus: 'review',
                },
              ],
            },
          }
        : { data: [] }
    )
    render(<Dashboard />)
    expect(await screen.findByText('Grading')).toBeInTheDocument()
    expect(screen.getByText('Needs review')).toBeInTheDocument()
    expect(screen.getByText('1 of 1 passed')).toBeInTheDocument()
    expect(screen.getByText('2 awaiting results')).toBeInTheDocument()
    expect(screen.queryByText('Keep practising')).not.toBeInTheDocument()
  })

  it('renders all four core stat tiles with correct data', async () => {
    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Welcome back/i)).toBeInTheDocument()
    })

    // Assessments taken
    expect(await screen.findByText('Assessments Taken')).toBeInTheDocument()
    // Pass rate
    expect(screen.getByText('Pass rate')).toBeInTheDocument()
    // XP (appears in stat tile, level progress, and next action card)
    expect(screen.getAllByText(/XP/i).length).toBeGreaterThanOrEqual(1)
    // Streak
    expect(screen.getByText('Study streak')).toBeInTheDocument()
  })

  it('renders the AI Learning Engine and 7-day area chart section', async () => {
    render(<Dashboard />)
    tab('Progress')

    await waitFor(() => {
      expect(screen.getByText(/Welcome back/i)).toBeInTheDocument()
    })

    expect(await screen.findByTestId('ai-learning-engine')).toBeInTheDocument()
    expect(await screen.findByText(/7-Day Accuracy/i)).toBeInTheDocument()
  })

  it('links to plan information without a fabricated deadline or discount', async () => {
    render(<Dashboard />)
    expect(
      await screen.findByRole('link', { name: 'Compare free and paid plans' })
    ).toHaveAttribute('href', '/pricing')
    expect(screen.queryByText(/40% OFF/i)).not.toBeInTheDocument()
  })

  it('renders Daily Momentum Quests with habit checklist and interactive progress tracking', async () => {
    render(<Dashboard />)
    tab('Study tools')

    // The study tools tab loads this widget through a separate dynamic import.
    expect(
      await screen.findByTestId('daily-momentum-quest-widget', {}, { timeout: 5000 })
    ).toBeInTheDocument()
    expect(screen.getByText(/Daily Momentum Quests/i)).toBeInTheDocument()
    expect(screen.getByText(/Run 1 Adaptive Diagnostic Test/i)).toBeInTheDocument()
    expect(screen.getByText(/Complete 1 Pomodoro Deep Work Sprint/i)).toBeInTheDocument()
  })

  it('renders Career ROI & Placement Value calculator with role benchmarks', async () => {
    useLearningContextStore.setState({ trackMode: 'TECH_CAREER' })
    render(<Dashboard />)
    tab('Career')

    await waitFor(() => {
      expect(screen.getByTestId('career-roi-calculator-widget')).toBeInTheDocument()
      expect(screen.getByText(/Career ROI & Placement Value Calculator/i)).toBeInTheDocument()
      expect(screen.getByText(/Projected Median Comp/i)).toBeInTheDocument()
      expect(screen.getByText(/Accelerate Readiness/i)).toBeInTheDocument()
    })
  })

  it('links to all study surfaces without simulated live counts', async () => {
    render(<Dashboard />)
    const shortcuts = within(await screen.findByRole('navigation', { name: 'Study shortcuts' }))
    expect(shortcuts.getAllByRole('link').map(el => el.getAttribute('href'))).toEqual([
      '/library',
      '/tests-a',
      '/updates',
      '/review',
      '/library?view=Courses',
      '/library?tab=ebooks',
    ])
    expect(screen.queryByText(/1,842 learners active now/i)).not.toBeInTheDocument()
  })

  it('renders Scholar Onboarding Tour Card with endowed progress and triggers AI modal on action', async () => {
    render(<Dashboard />)
    tab('Study tools')

    await waitFor(() => {
      expect(screen.getByTestId('scholar-onboarding-tour-card')).toBeInTheDocument()
      expect(screen.getByText(/Fast-Track Orientation/i)).toBeInTheDocument()
      expect(screen.getByText(/Launch First AI Test/i)).toBeInTheDocument()
    })

    const launchButton = screen.getByText(/Launch First AI Test/i)
    fireEvent.click(launchButton)

    await waitFor(() => {
      expect(screen.getByText('AI Dynamic Test Generation')).toBeInTheDocument()
    })
  })

  it('shows the saved test before due review and links to the exact result', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async url =>
      url.startsWith('/study/today')
        ? {
            data: {
              ...plan,
              resume: { id: 't-1', title: 'Data models', answered: 2, total: 5 },
              dueCount: 4,
            },
          }
        : { data: [] }
    )
    render(<Dashboard />)
    expect(await screen.findByRole('link', { name: 'Resume test' })).toHaveAttribute(
      'href',
      '/tests-a/t-1'
    )
    await waitFor(() => expect(screen.getByText(/2 of 5 answered/)).toBeVisible())
    expect(screen.getByRole('link', { name: '4 questions to revisit' })).toHaveAttribute(
      'href',
      '/review'
    )
    expect(screen.getByRole('link', { name: /Dynamic Programming Deep Dive/ })).toHaveAttribute(
      'href',
      '/tests-a?attempt=att-2'
    )
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(screen.queryByText(/Claim Loot/i)).not.toBeInTheDocument()
    expect(vi.mocked(apiModule.fetchApi).mock.calls.map(c => c[0])).not.toContain('/tests/attempts')
  })

  it('offers the linked test for a completed lesson and shows distinct review windows', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async url =>
      url.startsWith('/study/today')
        ? {
            data: {
              ...plan,
              dueWithinDay: 2,
              dueLaterThisWeek: 3,
              lesson: {
                id: 'l1',
                title: 'Pipeline timing',
                saved: false,
                progress: 100,
                nextPracticeId: 't 1',
              },
            },
          }
        : { data: [] }
    )
    render(<Dashboard />)
    expect(await screen.findByRole('link', { name: 'Start lesson test' })).toHaveAttribute(
      'href',
      '/tests-a/t%201'
    )
    const schedule = within(screen.getByRole('region', { name: 'Review schedule' }))
    expect(schedule.getAllByRole('definition').map(cell => cell.textContent)).toEqual([
      '0',
      '2',
      '3',
    ])
  })

  it('keeps shortcuts usable when progress cannot load', async () => {
    vi.mocked(apiModule.fetchApi).mockRejectedValue(new Error('offline'))
    render(<Dashboard />)
    expect(await screen.findByText(/Your plan is unavailable/)).toBeVisible()
    expect(screen.getByRole('navigation', { name: 'Study shortcuts' })).toBeVisible()
    expect(screen.queryByText('0%')).toBeNull()
  })

  it('renders honest empty state for new student with zero test history and diagnostic next action', async () => {
    useStore.setState({
      auth: {
        isAuthenticated: true,
        user: {
          id: 'usr-new',
          username: 'New Scholar',
          email: 'new@example.com',
          role: 'STUDENT',
          xp: 0,
          level: 1,
          streak: 0,
          lastActive: new Date().toISOString(),
        },
        isHydrated: true,
      },
      progress: {
        completedCourses: [],
        currentCourse: null,
        xp: 0,
        level: 1,
        streak: 0,
        bookmarks: [],
        notes: {},
        lastActive: new Date().toISOString(),
      },
    })

    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url.startsWith('/study/today'))
        return { data: { ...plan, testsAttempted: 0, testsPassed: 0, recentTests: [] } }
      return { data: null }
    })

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/Welcome back, New Scholar/i)).toBeInTheDocument()
    })

    // Zero metrics
    expect((await screen.findAllByText('Start Today')).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Start your first practice test')).toBeInTheDocument()
    expect(
      screen.getByText(/Your first scorecard and learning insights will appear here/i)
    ).toBeInTheDocument()
  })

  it('personalizes syllabus and recommendations for an SSC CGL candidate without showing unrelated DSA content', async () => {
    useLearningContextStore.setState({
      activeExam: {
        id: 'exam-ssc-cgl',
        name: 'SSC CGL',
        slug: 'ssc-cgl',
        countryId: 'country-in',
        subjects: [
          { id: 's-1', name: 'Quantitative Aptitude', slug: 'quant' },
          { id: 's-2', name: 'General Intelligence & Reasoning', slug: 'reasoning' },
        ],
      },
      activeSubjects: [
        { id: 's-1', name: 'Quantitative Aptitude', slug: 'quant' },
        { id: 's-2', name: 'General Intelligence & Reasoning', slug: 'reasoning' },
      ],
      examAuthority: 'Staff Selection Commission (SSC)',
      preparationStage: 'INTERMEDIATE',
    })

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getByText(/SSC CGL Preparation & Syllabus Mastery/i)).toBeInTheDocument()
    })

    expect(screen.getAllByText('Quantitative Aptitude').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('General Intelligence & Reasoning').length).toBeGreaterThanOrEqual(1)
    expect(
      screen.getAllByText(/Staff Selection Commission \(SSC\)/i).length
    ).toBeGreaterThanOrEqual(1)

    // Assert NO unrelated DSA keywords appear in Next Best Action
    expect(screen.queryByText(/Dynamic Programming Knapsack Patterns/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Binary Trees/i)).not.toBeInTheDocument()
  })

  it('supports multiple target exams and displays switcher pills', async () => {
    useLearningContextStore.setState({
      activeExam: {
        id: 'exam-jee-main',
        name: 'JEE Main',
        slug: 'jee-main',
        countryId: 'country-in',
      },
      targetExams: [
        { id: 'exam-jee-main', name: 'JEE Main', slug: 'jee-main', countryId: 'country-in' },
        { id: 'exam-bitsat', name: 'BITSAT', slug: 'bitsat', countryId: 'country-in' },
      ],
    })

    render(<Dashboard />)

    await waitFor(() => {
      expect(screen.getAllByText('BITSAT')[0]).toBeInTheDocument()
    })
  })

  it('renders gracefully when analytics API fails or returns offline', async () => {
    vi.mocked(apiModule.fetchApi).mockImplementation(async (url: string) => {
      if (url.includes('/user-analytics/me')) throw new Error('Network Error')
      if (url.startsWith('/study/today')) return { data: plan }
      return { data: null }
    })

    render(<Dashboard />)
    tab('Progress')
    tab('Study tools')

    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Ada Lovelace/i)).toBeInTheDocument()
    })

    // Dashboard remains responsive and rendered without crashing
    expect(await screen.findByTestId('smart-learning-tools-widget')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Study shortcuts' })).toBeInTheDocument()
  })
})
