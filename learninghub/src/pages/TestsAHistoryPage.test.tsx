import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '../test/test-utils'
import TestsAHistoryPage from './TestsAHistoryPage'
import { testsAService } from '../services/testsAService'
import { badgeService } from '../services/badgeService'
import { scorecardPdfService } from '../services/scorecardPdfService'

vi.mock('../services/testsAService', () => ({
  testsAService: {
    getMyResults: vi.fn(),
    getAttemptResult: vi.fn(async (id: string) => ({
      status: 'success',
      data: {
        attempt_id: id,
        test_title: 'Verified result',
        correct_count: 2,
        question_results: [],
      },
    })),
  },
}))

vi.mock('../services/badgeService', () => ({
  badgeService: {
    getUserBadges: vi.fn(),
  },
}))

vi.mock('../services/scorecardPdfService', () => ({
  scorecardPdfService: {
    downloadScorecard: vi.fn().mockResolvedValue(undefined),
    generateVerificationAudit: vi.fn().mockReturnValue({
      verificationHash: 'LH-118FE82C-4BD5B272-2DB3D418-4BD5B271',
      verificationUrl:
        'http://localhost/verify-scorecard?code=LH-118FE82C-4BD5B272-2DB3D418-4BD5B271',
      issuedAt: '2026-08-20T10:23:20Z',
    }),
  },
  ScorecardPdfService: {
    downloadScorecard: vi.fn().mockResolvedValue(undefined),
    generateVerificationAudit: vi.fn().mockReturnValue({
      verificationHash: 'LH-118FE82C-4BD5B272-2DB3D418-4BD5B271',
      verificationUrl:
        'http://localhost/verify-scorecard?code=LH-118FE82C-4BD5B272-2DB3D418-4BD5B271',
      issuedAt: '2026-08-20T10:23:20Z',
    }),
  },
}))

// Mock ResponsiveContainer for Recharts
vi.mock('recharts', async () => {
  const actual: any = await vi.importActual('recharts')
  return {
    ...actual,
    ResponsiveContainer: ({ children }: any) => (
      <div data-testid="responsive-container">{children}</div>
    ),
  }
})

const mockHistoryData = [
  {
    id: 'attempt-1',
    test: 'test-1',
    test_id: 'test-1',
    test_title: 'Full-Stack Web Development Mock Exam',
    score: 85,
    passed: true,
    status: 'submitted',
    time_taken_seconds: 1400,
    started_at: '2026-08-20T10:00:00Z',
    submitted_at: '2026-08-20T10:23:20Z',
    answers: [{ question_id: 'q1', is_correct: true, topic: 'Web Engineering' }],
  },
  {
    id: 'attempt-2',
    test: 'test-2',
    test_id: 'test-2',
    test_title: 'Algorithms & Data Structures Challenge',
    score: 45,
    passed: false,
    status: 'submitted',
    time_taken_seconds: 1800,
    started_at: '2026-08-21T14:00:00Z',
    submitted_at: '2026-08-21T14:30:00Z',
    answers: [{ question_id: 'q2', is_correct: false, topic: 'Algorithms' }],
  },
]

const mockBadgesData = {
  badges: [
    {
      id: 'badge-1',
      name: 'First Test Cleared',
      description: 'Scored passing grade on your first assessment',
      icon: 'trophy',
      category: 'tests',
      tier: 'bronze',
      isEarned: true,
      earnedAt: '2026-08-20T10:23:20Z',
      progress: 100,
      maxProgress: 100,
    },
  ],
}

describe('TestsAHistoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(testsAService.getMyResults).mockResolvedValue({
      status: 'success',
      data: mockHistoryData as any,
      topics: [
        { topic: 'Web Engineering', attempts: 1, correct: 1 },
        { topic: 'Graphs', attempts: 5, correct: 2 },
      ],
    })
    vi.mocked(badgeService.getUserBadges).mockResolvedValue({
      status: 'success',
      data: mockBadgesData as any,
    })
  })

  it('renders stats, history records, and earned badges', async () => {
    render(<TestsAHistoryPage />)

    await waitFor(() => {
      expect(screen.getByText('Tests A+ History')).toBeInTheDocument()
      expect(screen.getByText('Topic accuracy')).toBeInTheDocument()
      expect(screen.getByText('Pass rate')).toBeInTheDocument()
      expect(screen.queryByText(/Top [0-9]+%/)).not.toBeInTheDocument()
      expect(
        screen.getByRole('heading', { name: 'Full-Stack Web Development Mock Exam' })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('heading', { name: 'Algorithms & Data Structures Challenge' })
      ).toBeInTheDocument()
      expect(screen.getByText('First Test Cleared')).toBeInTheDocument()
      expect(screen.getAllByText('85%').length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByText('45%').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByRole('button', { name: /Verify Scorecard/i })).toBeInTheDocument()
    })
  })

  it('uses topic evidence and avoids classifying a topic from just one answer', async () => {
    render(<TestsAHistoryPage />)
    expect(await screen.findByText('Graphs')).toBeInTheDocument()
    expect(screen.getByText('2 of 5 correct')).toBeInTheDocument()
    expect(screen.getByText('Needs focus')).toBeInTheDocument()
    expect(screen.getByText('More data needed')).toBeInTheDocument()
    expect(screen.queryByText('Mastered')).not.toBeInTheDocument()
    expect(screen.queryByText(/percentile/i)).not.toBeInTheDocument()
  })

  it('separates pending and review states from results, trends and exports', async () => {
    vi.mocked(testsAService.getMyResults).mockResolvedValue({
      status: 'success',
      topics: [],
      data: mockHistoryData.map((item, index) => ({
        ...item,
        passed: null,
        grading_status: index ? 'review' : 'pending',
      })) as any,
    })
    render(<TestsAHistoryPage />)
    expect(await screen.findByText('Grading')).toBeInTheDocument()
    expect(screen.getByText('Needs review')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'View submission' })).toHaveLength(2)
    expect(screen.queryByText('Score Trend')).not.toBeInTheDocument()
    expect(screen.queryByText('85%')).not.toBeInTheDocument()
    expect(screen.queryByText('Topic accuracy')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /PDF Scorecard/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Failed' }))
    expect(screen.getByText('No test attempts found')).toBeInTheDocument()
  })

  it('pages through attempts and resets the cursor on filter changes without changing global stats', async () => {
    const summary = {
      revision: 'r1',
      pending: 0,
      waiting: 2,
      passed: 9,
      total: 15,
      graded: 13,
      average: 71,
      best: 96,
      trend: [],
    }
    vi.mocked(testsAService.getMyResults).mockImplementation(async (_signal, options) => {
      const older = options?.after === 'first'
      return {
        status: 'success',
        topics: [],
        page: { ...summary, next: older || options?.view === 'FAILED' ? null : 'first' },
        data: [mockHistoryData[older || options?.view === 'FAILED' ? 1 : 0]] as any,
      }
    })
    render(<TestsAHistoryPage />)
    expect(await screen.findByText('Page 1 · 15 total')).toBeInTheDocument()
    expect(screen.getByText('71%')).toBeInTheDocument()
    expect(screen.getByText('96%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Older' }))
    expect(await screen.findByText('Page 2 · 15 total')).toBeInTheDocument()
    expect(screen.getByText(mockHistoryData[1].test_title)).toBeInTheDocument()
    expect(screen.getByText('71%')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Failed' }))
    expect(await screen.findByText('Page 1 · 4 total')).toBeInTheDocument()
    expect(testsAService.getMyResults).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ view: 'FAILED', after: undefined })
    )
    expect(screen.getByRole('button', { name: 'Awaiting results' })).toBeInTheDocument()
  })

  it('rechecks grading before exporting a cached scorecard', async () => {
    vi.mocked(testsAService.getAttemptResult).mockResolvedValueOnce({
      status: 'success',
      data: {
        attempt_id: 'attempt-1',
        question_results: [{ grading_status: 'review' }],
      },
    } as any)
    render(<TestsAHistoryPage />)
    const download = (await screen.findAllByRole('button', { name: /PDF Scorecard/ }))[0]
    fireEvent.click(download)
    await waitFor(() => expect(testsAService.getAttemptResult).toHaveBeenCalledWith('attempt-1'))
    await waitFor(() => expect(download).not.toBeDisabled())
    expect(scorecardPdfService.downloadScorecard).not.toHaveBeenCalled()
  })

  it('filters history list by passed / failed buttons', async () => {
    render(<TestsAHistoryPage />)

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Full-Stack Web Development Mock Exam' })
      ).toBeInTheDocument()
    })

    const passedFilterBtn = screen.getByRole('button', { name: /^passed$/i })
    fireEvent.click(passedFilterBtn)

    expect(
      screen.getByRole('heading', { name: 'Full-Stack Web Development Mock Exam' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Algorithms & Data Structures Challenge' })
    ).not.toBeInTheDocument()

    const failedFilterBtn = screen.getByRole('button', { name: /^failed$/i })
    fireEvent.click(failedFilterBtn)

    expect(
      screen.getByRole('heading', { name: 'Algorithms & Data Structures Challenge' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Full-Stack Web Development Mock Exam' })
    ).not.toBeInTheDocument()
  })

  it('opens and closes topic drill-down modal', async () => {
    render(<TestsAHistoryPage />)

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Drill-Down/i }).length).toBeGreaterThanOrEqual(
        1
      )
    })

    const drillDownBtns = screen.getAllByRole('button', { name: /Drill-Down/i })
    fireEvent.click(drillDownBtns[0])

    await waitFor(() => {
      expect(screen.getByText('Assessment Drill-Down & Verification')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Review answers' })).toBeInTheDocument()
      expect(screen.queryByText(/IRT Ability/)).not.toBeInTheDocument()
    })

    const closeBtn = screen.getByRole('button', { name: /^close$/i })
    fireEvent.click(closeBtn)

    await waitFor(() => {
      expect(screen.queryByText('Assessment Drill-Down & Verification')).not.toBeInTheDocument()
    })
  })

  it('triggers PDF scorecard generation when clicking PDF Scorecard button', async () => {
    render(<TestsAHistoryPage />)

    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: /PDF Scorecard/i }).length
      ).toBeGreaterThanOrEqual(1)
    })

    const downloadBtns = screen.getAllByRole('button', { name: /PDF Scorecard/i })
    fireEvent.click(downloadBtns[0])

    await waitFor(() => {
      expect(scorecardPdfService.downloadScorecard).toHaveBeenCalledWith(
        expect.objectContaining({ attempt_id: 'attempt-1', correct_count: 2 }),
        'Verified result',
        expect.any(Object)
      )
    })
  })

  it('renders empty state when no test attempts exist', async () => {
    vi.mocked(testsAService.getMyResults).mockResolvedValue({
      status: 'success',
      data: [],
      topics: [],
    })

    render(<TestsAHistoryPage />)

    await waitFor(() => {
      expect(screen.getByText(/No test attempts found/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Browse Practice Tests/i })).toBeInTheDocument()
    })
  })
})
