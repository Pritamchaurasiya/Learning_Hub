import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { render } from '../test/test-utils'
import AILearningEngine from './AILearningEngine'
import { analyticsService } from '../services/analyticsService'

vi.mock('../services/analyticsService', () => ({
  analyticsService: {
    getRecommendations: vi.fn(),
    getSpacedRepetitionSchedule: vi.fn(),
  },
}))

describe('AILearningEngine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders backend StudyRecommendation priority (0-100) and spaced repetition fallback without NaN or Invalid Date', async () => {
    vi.mocked(analyticsService.getRecommendations).mockResolvedValue({
      status: 'success',
      data: [
        {
          topicName: 'Dynamic Programming',
          type: 'weak_area',
          priority: 78,
          reason: 'Accuracy is below target benchmark.',
        } as never,
      ],
    })

    vi.mocked(analyticsService.getSpacedRepetitionSchedule).mockResolvedValue({
      status: 'success',
      data: [
        {
          topicName: 'Thermodynamics',
          subjectName: 'Physics',
          lastAttemptDaysAgo: 9,
          reason: 'Due for review (9 days since last practice, recommended interval: 7 days)',
        } as never,
      ],
    })

    render(<AILearningEngine />)

    expect(await screen.findByText('78% Match')).toBeInTheDocument()
    expect(screen.getByText('Dynamic Programming')).toBeInTheDocument()
    expect(await screen.findByText('Overdue')).toBeInTheDocument()
    expect(screen.getByText('7d Interval')).toBeInTheDocument()
    expect(screen.queryByText(/NaN/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Invalid Date/i)).not.toBeInTheDocument()
  })

  it('supports confidence (0-1) and valid nextReview ISO date shapes', async () => {
    const todayIso = new Date().toISOString()

    vi.mocked(analyticsService.getRecommendations).mockResolvedValue({
      status: 'success',
      data: [
        {
          id: 'rec-1',
          type: 'review_due',
          confidence: 0.85,
          reason: 'Scheduled review ready.',
        },
      ],
    })

    vi.mocked(analyticsService.getSpacedRepetitionSchedule).mockResolvedValue({
      status: 'success',
      data: [
        {
          id: 'sr-1',
          topicName: 'Graphs',
          subjectName: 'CS',
          nextReview: todayIso,
          intervalDays: 3,
        },
      ],
    })

    render(<AILearningEngine />)

    expect(await screen.findByText('85% Match')).toBeInTheDocument()
    expect(await screen.findByText('Review Today')).toBeInTheDocument()
    expect(screen.getByText('3d Interval')).toBeInTheDocument()
  })

  it('shows accessible error alerts with retry when queries fail', async () => {
    vi.mocked(analyticsService.getRecommendations).mockRejectedValue(new Error('network down'))
    vi.mocked(analyticsService.getSpacedRepetitionSchedule).mockRejectedValue(
      new Error('network down')
    )

    render(<AILearningEngine />)

    expect(await screen.findByText('Unable to load recommendations right now.')).toBeInTheDocument()
    expect(
      await screen.findByText('Unable to load spaced repetition schedule.')
    ).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(2)
  })
})
