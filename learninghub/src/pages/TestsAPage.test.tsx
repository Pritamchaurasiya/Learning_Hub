import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '../test/test-utils'
import TestsAPage from './TestsAPage'
import { testsAService } from '../services/testsAService'
import { useStore } from '../stores/useStore'

vi.mock('../services/testsAService', () => ({
  testsAService: {
    getTests: vi.fn(),
    checkAccess: vi.fn().mockResolvedValue({ hasAccess: true }),
    startTest: vi.fn(),
    batchAutosave: vi.fn(),
  },
}))

const mockTests = [
  {
    id: 'test-1',
    title: 'Full-Stack Web Development Mock Exam',
    description: 'Comprehensive test covering React, Node.js, and TypeScript architectures.',
    difficulty: 'medium',
    time_limit_minutes: 45,
    question_count: 20,
    passing_score: 70,
    mode: 'mock',
  },
  {
    id: 'test-2',
    title: 'Algorithms & Data Structures Challenge',
    description: 'Solve real-world algorithm problems under timed examination conditions.',
    difficulty: 'hard',
    time_limit_minutes: 60,
    question_count: 15,
    passing_score: 75,
    mode: 'practice',
  },
]

describe('TestsAPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders tests catalog and header after loading', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })

    render(<TestsAPage />)

    await waitFor(() => {
      expect(screen.getByText('Tests A+')).toBeInTheDocument()
      expect(screen.getByText('Full-Stack Web Development Mock Exam')).toBeInTheDocument()
      expect(screen.getByText('Algorithms & Data Structures Challenge')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /AI Custom Mock/i })).toBeInTheDocument()
    })
  })

  it('paginates without repeating tests at a page boundary', async () => {
    vi.mocked(testsAService.getTests)
      .mockResolvedValueOnce({ status: 'success', data: [mockTests[0]] as any, hasNext: true })
      .mockResolvedValue({ status: 'success', data: mockTests as any, hasNext: false })
    render(<TestsAPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Load more tests/i }))
    expect(await screen.findByText(mockTests[1].title)).toBeInTheDocument()
    expect(screen.getAllByText(mockTests[0].title)).toHaveLength(1)
    expect(testsAService.getTests).toHaveBeenLastCalledWith({ page: 2, limit: 24 })
  })
  it('matches multiple terms across exam code and title', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: [mockTests[0], { ...mockTests[1], exam_code: 'DSA' }] as any,
    })
    render(<TestsAPage />)
    await screen.findByText(mockTests[0].title)
    fireEvent.change(screen.getByPlaceholderText(/search tests/i), {
      target: { value: 'dsa   structures' },
    })
    expect(screen.getByText(mockTests[1].title)).toBeInTheDocument()
    expect(screen.queryByText(mockTests[0].title)).not.toBeInTheDocument()
  })
  it('narrows the time budget immediately and resets it with the search', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })
    render(<TestsAPage />)
    await screen.findByText(mockTests[0].title)
    fireEvent.change(screen.getByLabelText('Maximum test duration'), { target: { value: '45' } })
    expect(screen.queryByText(mockTests[1].title)).not.toBeInTheDocument()
    expect(screen.getByText(mockTests[0].title)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(screen.getByText(mockTests[1].title)).toBeInTheDocument()
    expect(testsAService.getTests).toHaveBeenCalledTimes(1)
  })
  it('filters tests by search input', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })

    render(<TestsAPage />)

    await waitFor(() => {
      expect(screen.getByText('Full-Stack Web Development Mock Exam')).toBeInTheDocument()
    })

    const searchInput = screen.getByPlaceholderText(/search tests/i)
    fireEvent.change(searchInput, { target: { value: 'Challenge' } })

    expect(screen.getByText('Algorithms & Data Structures Challenge')).toBeInTheDocument()
    expect(screen.queryByText('Full-Stack Web Development Mock Exam')).not.toBeInTheDocument()
  })

  it('filters tests by mode and difficulty dropdowns', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })

    render(<TestsAPage />)

    await waitFor(() => {
      expect(screen.getByText('Full-Stack Web Development Mock Exam')).toBeInTheDocument()
    })

    const modeSelect = screen.getByLabelText(/filter by mode/i)
    fireEvent.change(modeSelect, { target: { value: 'practice' } })

    await waitFor(() => {
      expect(screen.getByText('Algorithms & Data Structures Challenge')).toBeInTheDocument()
      expect(screen.queryByText('Full-Stack Web Development Mock Exam')).not.toBeInTheDocument()
    })
  })

  it('renders state-preserving error UI when getTests fails', async () => {
    vi.mocked(testsAService.getTests).mockRejectedValue(new Error('Network connectivity lost'))

    render(<TestsAPage />)

    await waitFor(() => {
      // EmptyState replaces window.location.reload() so answers/timer survive.
      expect(screen.getByText('Could not load tests')).toBeInTheDocument()
      expect(screen.getByText(/Network connectivity lost/i)).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Retry without losing progress/i })
      ).toBeInTheDocument()
    })
  })

  it('renders section switcher and switches active section when sections exist', async () => {
    useStore.setState({
      test: {
        ...useStore.getState().test,
        isActive: true,
        mode: 'tests-a',
        timeRemaining: 1800,
        currentQuestionIndex: 0,
        questions: [
          {
            id: 'q1',
            text: 'Physics Question 1',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'understand',
            order: 1,
            marks: 4,
            section_id: 'sec-1',
            options: [
              { id: 'opt1', text: 'Option A', order: 1 },
              { id: 'opt2', text: 'Option B', order: 2 },
            ],
          },
          {
            id: 'q2',
            text: 'Chemistry Question 1',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'understand',
            order: 2,
            marks: 4,
            section_id: 'sec-2',
            options: [
              { id: 'opt3', text: 'Option C', order: 1 },
              { id: 'opt4', text: 'Option D', order: 2 },
            ],
          },
        ],
        sections: [
          { id: 'sec-1', title: 'Physics', order: 1, question_count: 1 },
          { id: 'sec-2', title: 'Chemistry', order: 2, question_count: 1 },
        ],
        activeSectionId: 'sec-1',
        answers: {},
        confidences: {},
        flaggedQuestions: [],
        testInfo: {
          testId: 'test-multi',
          testTitle: 'JEE Advanced Mock',
          totalQuestions: 2,
          timeLimit: 30,
        },
      },
    })

    render(<TestsAPage />)

    expect(await screen.findByText('Exam Sections (2)', {}, { timeout: 6000 })).toBeInTheDocument()
    expect(screen.getAllByText('Physics').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: /Chemistry/i })).toBeInTheDocument()

    // Question 1 should be active
    expect(screen.getByText('Physics Question 1')).toBeInTheDocument()

    // Click Chemistry section tab
    fireEvent.click(screen.getByRole('button', { name: /Chemistry/i }))

    // Should switch to Question 2 (Chemistry Question 1)
    await waitFor(() => {
      expect(screen.getByText('Chemistry Question 1')).toBeInTheDocument()
    })
  })

  it('keeps an already-marked question marked when F advances to the next question', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: [],
    })

    useStore.setState({
      test: {
        ...useStore.getState().test,
        isActive: true,
        mode: 'tests-a',
        timeRemaining: 1800,
        currentQuestionIndex: 0,
        questions: [
          {
            id: 'q1',
            text: 'Already reviewed question',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'understand',
            order: 1,
            marks: 1,
            options: [
              { id: 'opt1', text: 'Option A', order: 1 },
              { id: 'opt2', text: 'Option B', order: 2 },
            ],
          },
          {
            id: 'q2',
            text: 'Next question',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'understand',
            order: 2,
            marks: 1,
            options: [
              { id: 'opt3', text: 'Option C', order: 1 },
              { id: 'opt4', text: 'Option D', order: 2 },
            ],
          },
        ],
        sections: [],
        activeSectionId: null,
        answers: {},
        confidences: {},
        flaggedQuestions: ['q1'],
        visitedQuestionIds: ['q1'],
        testInfo: {
          testId: 'test-keyboard',
          testTitle: 'Keyboard Shortcut Regression',
          totalQuestions: 2,
          timeLimit: 30,
        },
      },
    })

    const view = render(<TestsAPage />)
    try {
      expect(await screen.findByText('Already reviewed question')).toBeInTheDocument()
      fireEvent.keyDown(window, { key: 'f' })

      await waitFor(() => {
        expect(useStore.getState().test.currentQuestionIndex).toBe(1)
      })
      expect(useStore.getState().test.flaggedQuestions).toContain('q1')
    } finally {
      view.unmount()
      useStore.getState().resetTestState()
    }
  })

  it('disables answer selection and displays lockout alert when active section is locked', async () => {
    useStore.setState({
      test: {
        ...useStore.getState().test,
        isActive: true,
        mode: 'tests-a',
        timeRemaining: 1800,
        currentQuestionIndex: 0,
        questions: [
          {
            id: 'q1',
            text: 'Locked Physics Question',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'apply',
            order: 1,
            marks: 4,
            section_id: 'sec-1',
            options: [
              { id: 'opt1', text: 'Option Alpha', order: 1 },
              { id: 'opt2', text: 'Option Beta', order: 2 },
            ],
          },
        ],
        sections: [
          {
            id: 'sec-1',
            title: 'Physics',
            order: 1,
            question_count: 1,
            is_locked: true,
            allow_backward_navigation: false,
          },
        ],
        lockedSectionIds: ['sec-1'],
        activeSectionId: 'sec-1',
        answers: {},
        confidences: {},
        flaggedQuestions: [],
        testInfo: {
          testId: 'test-locked',
          testTitle: 'JEE Mock Locked',
          totalQuestions: 1,
          timeLimit: 30,
        },
      },
    })

    render(<TestsAPage />)

    // Verify locked section alert banner
    expect(
      await screen.findByText('Section Finalized & Locked', {}, { timeout: 6000 })
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Answers in this section are sealed and cannot be modified/i)
    ).toBeInTheDocument()

    // Verify section pill displays "Locked"
    expect(screen.getByText('Locked')).toBeInTheDocument()

    // Verify answer option buttons are disabled
    const optionBtn = screen.getByRole('button', { name: /Option Alpha/i })
    expect(optionBtn).toBeDisabled()

    // Clicking option does not record an answer
    fireEvent.click(optionBtn)
    expect(useStore.getState().test.answers['q1']).toBeUndefined()
  })

  it('locks section and records lockedSectionId when Lock Section button is clicked and confirmed', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')

    useStore.setState({
      test: {
        ...useStore.getState().test,
        isActive: true,
        mode: 'tests-a',
        timeRemaining: 1800,
        currentQuestionIndex: 0,
        questions: [
          {
            id: 'q1',
            text: 'Active Physics Question',
            question_type: 'mcq',
            difficulty: 0.5,
            bloom_level: 'apply',
            order: 1,
            marks: 4,
            section_id: 'sec-1',
            options: [
              { id: 'opt1', text: 'Choice 1', order: 1 },
              { id: 'opt2', text: 'Choice 2', order: 2 },
            ],
          },
        ],
        sections: [
          { id: 'sec-1', title: 'Physics Section', order: 1, question_count: 1, is_locked: false },
        ],
        lockedSectionIds: [],
        activeSectionId: 'sec-1',
        answers: {},
        confidences: {},
        flaggedQuestions: [],
        testInfo: {
          testId: 'test-unlock',
          testTitle: 'JEE Test',
          totalQuestions: 1,
          timeLimit: 30,
        },
      },
    })

    render(<TestsAPage />)

    // The Lock Section button should be visible
    const lockButton = await screen.findByRole(
      'button',
      { name: /Lock Section/i },
      { timeout: 6000 }
    )
    expect(lockButton).toBeInTheDocument()

    // Click Lock Section and confirm
    fireEvent.click(lockButton)
    // Nothing is locked until the in-page dialog is confirmed (no native window.confirm)
    expect(useStore.getState().test.lockedSectionIds).not.toContain('sec-1')
    fireEvent.click(await screen.findByTestId('confirm-lock-section-btn'))
    expect(confirmSpy).not.toHaveBeenCalled()

    // Verify the section is now in lockedSectionIds in store
    expect(useStore.getState().test.lockedSectionIds).toContain('sec-1')
    confirmSpy.mockRestore()
  })

  it('supports cross-feature deep linking with search and auto-opened AI test generator', async () => {
    useStore.getState().resetTestState()

    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })

    render(<TestsAPage />, {
      route: '/tests-a?search=Algorithms&topic=Algorithms&generate=true',
    })

    await waitFor(() => {
      // Search input should have the search param value
      const searchInput = screen.getByPlaceholderText(/search tests/i) as HTMLInputElement
      expect(searchInput.value).toBe('Algorithms')
      // AI Test Generator modal should be opened with topic pre-seeded
      expect(screen.getByText('AI Dynamic Test Generation')).toBeInTheDocument()
    })
  })

  it('renders cognitive mistake diagnostics card and button when results have errors', async () => {
    vi.mocked(testsAService.getTests).mockResolvedValue({
      status: 'success',
      data: mockTests as any,
    })

    useStore.setState({
      test: {
        ...useStore.getState().test,
        isActive: false,
        results: {
          attempt_id: 'att-res-1',
          test_id: 'test-1',
          test_title: 'Mathematics Assessment',
          mode: 'mock',
          score: 4,
          total_marks: 10,
          percentage: 40,
          passed: false,
          time_taken: 180,
          time_limit: 600,
          correct_count: 1,
          incorrect_count: 1,
          unanswered_count: 0,
          question_results: [
            {
              question_id: 'q1',
              question_text: 'Evaluate integral of sin(x)',
              question_type: 'mcq',
              selected_options: [{ id: 'opt1', text: 'cos(x)' }],
              correct_options: [{ id: 'opt2', text: '-cos(x)' }],
              is_correct: false,
              marks_obtained: 0,
              explanation: 'The integral of sin(x) dx is -cos(x) + C.',
              time_spent: 80,
              is_flagged: false,
              topic: 'Calculus',
            },
          ],
        },
      },
    })

    render(<TestsAPage />)

    // The result view is lazy-loaded after the attempt resolves.
    expect(
      await screen.findByText('Cognitive Error Pattern Analysis', {}, { timeout: 5000 })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Mistake Diagnostics \(1\)/i })).toBeInTheDocument()

    // Click Mistake Diagnostics button
    const mistakeBtn = screen.getByRole('button', { name: /Mistake Diagnostics \(1\)/i })
    fireEvent.click(mistakeBtn)

    // Modal opens
    expect(screen.getByText('Cognitive Mistake Diagnostics')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Start 5-Min Remediation Drill/i })
    ).toBeInTheDocument()
  })
})
