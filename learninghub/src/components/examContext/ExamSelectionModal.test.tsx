import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ExamSelectionModal } from './ExamSelectionModal'
import { examContentService } from '../../services/examContentService'
import { useLearningContextStore } from '../../stores/useLearningContextStore'
import { initCsrfToken } from '../../utils/api'

vi.mock('../../services/examContentService', () => ({
  examContentService: {
    getCountries: vi.fn(),
    getExams: vi.fn(),
  },
}))

vi.mock('../../utils/api', () => ({
  initCsrfToken: vi.fn().mockResolvedValue('mock-csrf-token'),
}))

describe('ExamSelectionModal', () => {
  const mockCountries = [
    { id: 'cnt-in', name: 'India', code: 'IN', flagEmoji: '🇮🇳' },
    { id: 'cnt-us', name: 'United States', code: 'US', flagEmoji: '🇺🇸' },
  ]

  const mockExams = [
    {
      id: 'exam-gate-cs',
      name: 'GATE Computer Science & IT',
      slug: 'gate-cs',
      description: 'Graduate Aptitude Test in Engineering',
      countryId: 'cnt-in',
      category: 'Engineering',
      subjects: [
        { id: 'sub-dsa', name: 'Data Structures & Algorithms', slug: 'dsa' },
        { id: 'sub-os', name: 'Operating Systems', slug: 'os' },
      ],
    },
    {
      id: 'exam-sat',
      name: 'SAT Digital',
      slug: 'sat-digital',
      description: 'College Board Standardized Examination',
      countryId: 'cnt-us',
      category: 'Admissions',
      subjects: [{ id: 'sub-sat-math', name: 'SAT Math', slug: 'sat-math' }],
    },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(examContentService.getCountries).mockResolvedValue(mockCountries)
    vi.mocked(examContentService.getExams).mockResolvedValue(mockExams)
  })

  it('does not render when isOpen is false', () => {
    const { container } = render(<ExamSelectionModal isOpen={false} onClose={vi.fn()} />)
    expect(container.firstChild).toBeNull()
  })

  it('renders correctly and populates exams when open', async () => {
    render(<ExamSelectionModal isOpen={true} onClose={vi.fn()} />)

    expect(screen.getByText(/Target Exam & Learning Context/i)).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('GATE Computer Science & IT')).toBeInTheDocument()
      expect(screen.getByText('SAT Digital')).toBeInTheDocument()
    })
  })

  it('filters exams when searching by text query', async () => {
    render(<ExamSelectionModal isOpen={true} onClose={vi.fn()} />)

    await waitFor(() => {
      expect(screen.getByText('GATE Computer Science & IT')).toBeInTheDocument()
    })

    const searchInput = screen.getByPlaceholderText(/Search target exam/i)
    fireEvent.change(searchInput, { target: { value: 'GATE' } })

    expect(screen.getByText('GATE Computer Science & IT')).toBeInTheDocument()
    expect(screen.queryByText('SAT Digital')).not.toBeInTheDocument()
  })

  it('updates selection and triggers store update on Save', async () => {
    const onCloseMock = vi.fn()
    const setContextSpy = vi.spyOn(useLearningContextStore.getState(), 'setContext')

    render(<ExamSelectionModal isOpen={true} onClose={onCloseMock} />)

    await waitFor(() => {
      expect(screen.getByText('GATE Computer Science & IT')).toBeInTheDocument()
    })

    const gateExamCard = screen.getByText('GATE Computer Science & IT')
    fireEvent.click(gateExamCard)

    const saveButton = screen.getByRole('button', { name: /Save & Personalize Hub/i })
    expect(saveButton).not.toBeDisabled()
    fireEvent.click(saveButton)

    expect(setContextSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        examId: 'exam-gate-cs',
        activeExam: expect.objectContaining({ id: 'exam-gate-cs' }),
      })
    )
    await waitFor(() => {
      expect(onCloseMock).toHaveBeenCalled()
    })
  })
})
