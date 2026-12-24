import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '../../test/test-utils'
import { render } from '../../test/test-utils'
import { ExamSyllabusBlueprintWidget } from './ExamSyllabusBlueprintWidget'
import { useLearningContextStore } from '../../stores/useLearningContextStore'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

describe('ExamSyllabusBlueprintWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useLearningContextStore.setState({
      activeExam: {
        id: 'exam-ssc-cgl',
        name: 'SSC CGL Tier 1',
        slug: 'ssc-cgl',
        countryId: 'country-in',
        category: 'Government Jobs',
        authority: 'Staff Selection Commission (SSC)',
      },
      activeSubjects: [
        { id: 'sub-1', name: 'Quantitative Aptitude', slug: 'quant' },
        { id: 'sub-2', name: 'General Intelligence & Reasoning', slug: 'reasoning' },
        { id: 'sub-3', name: 'English Comprehension', slug: 'english' },
        { id: 'sub-4', name: 'General Awareness', slug: 'general-awareness' },
      ],
      trackMode: 'EXAM_PREP',
    })
  })

  it('renders exam blueprint details with pattern highlights and marking scheme', () => {
    render(<ExamSyllabusBlueprintWidget />)

    expect(screen.getByText(/SSC CGL Tier 1 Pattern & Syllabus Blueprint/i)).toBeInTheDocument()
    expect(screen.getByText(/Staff Selection Commission \(SSC\)/i)).toBeInTheDocument()
    expect(screen.getByText(/Duration/i)).toBeInTheDocument()
    expect(screen.getByText(/Total Marks/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Negative Penalty/i).length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/Marking Scheme Rule:/i)).toBeInTheDocument()
  })

  it('renders all subject items in the checklist', () => {
    render(<ExamSyllabusBlueprintWidget />)

    expect(screen.getByText('Quantitative Aptitude')).toBeInTheDocument()
    expect(screen.getByText('General Intelligence & Reasoning')).toBeInTheDocument()
    expect(screen.getByText('English Comprehension')).toBeInTheDocument()
    expect(screen.getByText('General Awareness')).toBeInTheDocument()
  })

  it('navigates to mock test when Attempt Full Mock Test button is clicked', () => {
    render(<ExamSyllabusBlueprintWidget />)

    const attemptBtn = screen.getByRole('button', { name: /Attempt Full Mock Test/i })
    fireEvent.click(attemptBtn)

    expect(mockNavigate).toHaveBeenCalledWith('/tests-a')
  })

  it('navigates to PYQs when View PYQ Papers button is clicked', () => {
    render(<ExamSyllabusBlueprintWidget />)

    const pyqBtn = screen.getByRole('button', { name: /View PYQ Papers/i })
    fireEvent.click(pyqBtn)

    expect(mockNavigate).toHaveBeenCalledWith('/tests-a?mode=pyq')
  })
})
