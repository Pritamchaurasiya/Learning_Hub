import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '../../test/test-utils'
import { render } from '../../test/test-utils'
import { ExamTrackAdvisoryBanner } from './ExamTrackAdvisoryBanner'
import { useLearningContextStore } from '../../stores/useLearningContextStore'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

describe('ExamTrackAdvisoryBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useLearningContextStore.setState({
      trackMode: 'EXAM_PREP',
      activeExam: {
        id: 'exam-upsc-prelims',
        name: 'UPSC Civil Services',
        slug: 'upsc-civil-services',
        countryId: 'country-in',
        category: 'Government & Civil Services',
      },
      isConfigured: true,
    })
  })

  it('renders advisory notice for exam students on tech/DSA pages', () => {
    render(<ExamTrackAdvisoryBanner />)

    expect(screen.getByText(/Target Exam: UPSC Civil Services/i)).toBeInTheDocument()
    expect(
      screen.getByText(/Looking for UPSC Civil Services Mock Tests & Previous Year Papers\?/i)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Go to UPSC Civil Services Mocks & PYQs/i })
    ).toBeInTheDocument()
  })

  it('navigates to /tests-a when user clicks the mock tests CTA', () => {
    render(<ExamTrackAdvisoryBanner />)

    const cta = screen.getByRole('button', { name: /Go to UPSC Civil Services Mocks & PYQs/i })
    fireEvent.click(cta)

    expect(mockNavigate).toHaveBeenCalledWith('/tests-a')
  })

  it('does not render when student is in Tech & Coding track', () => {
    useLearningContextStore.setState({
      trackMode: 'TECH_CAREER',
      activeExam: {
        id: 'exam-gate-cse',
        name: 'GATE Computer Science',
        slug: 'gate-cse',
        countryId: 'country-in',
        category: 'Software & Computer Science',
      },
    })

    const { container } = render(<ExamTrackAdvisoryBanner />)
    expect(container.firstChild).toBeNull()
  })

  it('dismisses banner when close button is clicked', () => {
    const { container } = render(<ExamTrackAdvisoryBanner />)

    const dismissBtn = screen.getByRole('button', { name: /Dismiss notice/i })
    fireEvent.click(dismissBtn)

    expect(container.firstChild).toBeNull()
  })
})
