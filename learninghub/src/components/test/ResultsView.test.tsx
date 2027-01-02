import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ResultsView } from './ResultsView'
import type { TestResult } from '../../services/testsAService'
import { testsAService } from '../../services/testsAService'

vi.mock('../../services/testsAService', async importOriginal => {
  const actual = await importOriginal<typeof import('../../services/testsAService')>()
  return {
    ...actual,
    testsAService: {
      ...actual.testsAService,
      gradeSubjectiveAnswer: vi.fn(),
      bookmarkQuestion: vi.fn().mockResolvedValue({}),
      removeBookmark: vi.fn().mockResolvedValue({}),
    },
  }
})

import { revisionService } from '../../services/revisionService'
import { AnkiExportService } from '../../services/ankiExportService'

vi.mock('../../services/revisionService', () => ({
  revisionService: {
    generateFromAttempt: vi.fn().mockResolvedValue({ created_count: 1, cards: [] }),
    createCustomCard: vi.fn().mockResolvedValue({ id: 'srs-card-101' }),
  },
}))

vi.mock('../../services/remediationService', () => ({
  analyzeMistakes: vi.fn().mockReturnValue({
    totalMistakes: 1,
    hasSevereWeakness: false,
    categories: [],
    primaryWeaknessLabel: 'General',
    drillRecommendations: [],
  }),
}))

const mockSubjectiveResult: TestResult = {
  attempt_id: 'att-subj-1',
  test_id: 'test-subj-100',
  test_title: 'Full Stack Engineering Assessment',
  mode: 'practice',
  score: 80,
  total_marks: 100,
  percentage: 80,
  passed: true,
  time_taken: 600,
  time_limit: 30,
  correct_count: 1,
  incorrect_count: 0,
  unanswered_count: 0,
  question_results: [
    {
      question_id: 'q-subj-1',
      question_text:
        'Explain the difference between optimistic and pessimistic locking in distributed databases.',
      question_type: 'subjective',
      selected_options: [],
      correct_options: [],
      is_correct: null,
      marks_obtained: 0,
      text_answer:
        'Optimistic locking assumes conflict is rare and validates on commit. Pessimistic locking locks the resource upfront.',
      ai_feedback: undefined,
      explanation: 'Optimistic locking uses version numbers; pessimistic locking uses DB locks.',
      time_spent: 45,
      is_flagged: false,
    },
  ],
}

describe('ResultsView Subjective AI Grading', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('distinguishes the adaptive score from accuracy and displays the measured error', async () => {
    const result = {
      ...mockSubjectiveResult,
      mode: 'adaptive',
      score: 62,
      percentage: 62,
      correct_count: 3,
      adaptive_diagnostics: { finalTheta: 0.72, finalSem: 0.83 },
    }
    render(<ResultsView result={result} onRetry={vi.fn()} onBack={vi.fn()} />)
    expect(screen.getByText('You answered 3 of 3 correctly')).toBeInTheDocument()
    expect(screen.getByText('62/100')).toBeInTheDocument()
    fireEvent.click(screen.getByText('How this estimate was made'))
    await waitFor(() =>
      expect(screen.getByText(/Standard error of the ability estimate is 0.83/)).toBeVisible()
    )
  })

  it.each([
    ['excluded', 'Not counted', false],
    ['review', 'Needs review', true],
    ['pending', 'Grading...', true],
  ] as const)('reflects the saved %s state after reload', async (status, label, retry) => {
    const question = {
      ...mockSubjectiveResult.question_results[0],
      grading_status: status,
      ai_feedback: 'Saved marker',
    }
    render(
      <ResultsView
        result={{ ...mockSubjectiveResult, question_results: [question] }}
        onRetry={vi.fn()}
        onBack={vi.fn()}
      />
    )
    expect(screen.getByText(label)).toBeInTheDocument()
    if (status !== 'excluded') {
      await waitFor(() => expect(screen.getByText('PROVISIONAL')).toBeVisible())
      expect(screen.getByRole('button', { name: /PDF available after grading/ })).toBeDisabled()
      expect(screen.queryByText('FAILED')).not.toBeInTheDocument()
    } else expect(screen.queryByText('PROVISIONAL')).not.toBeInTheDocument()
    expect(Boolean(screen.queryByText('⚡ Grade with AI Rubric'))).toBe(retry)
  })

  it('renders "Grade with AI Rubric" button for un-graded subjective answers', () => {
    render(<ResultsView result={mockSubjectiveResult} onRetry={vi.fn()} onBack={vi.fn()} />)

    expect(screen.getByText('Subjective AI Rubric Evaluation')).toBeInTheDocument()
    expect(screen.getByText('⚡ Grade with AI Rubric')).toBeInTheDocument()
    expect(screen.getByText(/Optimistic locking assumes conflict is rare/i)).toBeInTheDocument()
  })

  it('triggers gradeSubjectiveAnswer when "Grade with AI Rubric" is clicked', async () => {
    const mockGradeResponse = {
      status: 'success',
      data: {
        questionId: 'q-subj-1',
        marksObtained: 9,
        isCorrect: true,
        aiFeedback: 'Excellent analysis of distributed transactions.',
        rubric: [
          { name: 'Conceptual Correctness', score: 4.5, maxScore: 5, comment: 'Clear distinction' },
          { name: 'Technical Depth', score: 2.5, maxScore: 3, comment: 'Mentions version numbers' },
          { name: 'Clarity & Structure', score: 2.0, maxScore: 2, comment: 'Concise explanation' },
        ],
        strengths: ['Accurate contrast between mechanisms'],
        improvements: ['Include mention of deadlocks in pessimistic schemes'],
        newTotalScore: 90,
        percentage: 90,
        passed: true,
      },
    }

    vi.mocked(testsAService.gradeSubjectiveAnswer).mockResolvedValueOnce(mockGradeResponse as any)

    render(<ResultsView result={mockSubjectiveResult} onRetry={vi.fn()} onBack={vi.fn()} />)

    const gradeButton = screen.getByText('⚡ Grade with AI Rubric')
    fireEvent.click(gradeButton)

    await waitFor(() => {
      expect(testsAService.gradeSubjectiveAnswer).toHaveBeenCalledWith(
        'test-subj-100',
        expect.objectContaining({
          questionId: 'q-subj-1',
          testResultId: 'att-subj-1',
        })
      )
    })
  })

  it('renders multi-dimensional rubric scorecard with strengths and improvements when feedback is structured JSON', () => {
    const rubricJson = JSON.stringify({
      feedback: 'Very thorough explanation covering concurrency and database integrity.',
      rubric: [
        {
          name: 'Conceptual Correctness',
          score: 5,
          maxScore: 5,
          comment: 'Accurate distinction between locks',
        },
        {
          name: 'Technical Nuance',
          score: 3,
          maxScore: 3,
          comment: 'Good mention of conflict resolution',
        },
        { name: 'Clarity & Structure', score: 2, maxScore: 2, comment: 'Well structured response' },
      ],
      strengths: [
        'Clear explanation of validation phases',
        'Good understanding of transaction concurrency',
      ],
      improvements: ['Consider mentioning retry overhead under high write contention'],
    })

    const gradedResult: TestResult = {
      ...mockSubjectiveResult,
      question_results: [
        {
          ...mockSubjectiveResult.question_results[0],
          is_correct: true,
          marks_obtained: 10,
          ai_feedback: rubricJson,
        },
      ],
    }

    render(<ResultsView result={gradedResult} onRetry={vi.fn()} onBack={vi.fn()} />)

    // Rubric title and dimensions
    expect(screen.getByText('AI Rubric Evaluation')).toBeInTheDocument()
    expect(screen.getByText('Dimensional Rubric Breakdown')).toBeInTheDocument()
    expect(screen.getByText('Conceptual Correctness')).toBeInTheDocument()
    expect(screen.getByText('Technical Nuance')).toBeInTheDocument()
    expect(screen.getByText('Clarity & Structure')).toBeInTheDocument()

    // Strengths and improvements
    expect(screen.getByText('Demonstrated Strengths')).toBeInTheDocument()
    expect(screen.getByText('Clear explanation of validation phases')).toBeInTheDocument()
    expect(screen.getByText('Actionable Recommendations')).toBeInTheDocument()
    expect(
      screen.getByText('Consider mentioning retry overhead under high write contention')
    ).toBeInTheDocument()

    // A committed grade can only be replayed.
    expect(screen.queryByText('Re-evaluate')).not.toBeInTheDocument()
  })
  describe('Spaced Repetition (SRS) Flashcard Generation', () => {
    const mockMistakeResult: TestResult = {
      attempt_id: 'att-mistake-99',
      test_id: 'test-jee-2025',
      test_title: 'JEE Advanced Physics Simulation',
      mode: 'mock',
      score: 40,
      total_marks: 100,
      percentage: 40,
      passed: false,
      time_taken: 1200,
      time_limit: 60,
      correct_count: 0,
      incorrect_count: 1,
      unanswered_count: 0,
      question_results: [
        {
          question_id: 'q-optics-1',
          question_text: 'What is the condition for total internal reflection?',
          question_type: 'single_choice',
          selected_options: [{ id: 'opt-1', text: 'Angle of incidence < Critical angle' }],
          correct_options: [
            {
              id: 'opt-2',
              text: 'Angle of incidence > Critical angle and ray travels from denser to rarer medium',
            },
          ],
          is_correct: false,
          explanation:
            'Light must travel from a denser to a rarer medium with angle exceeding critical angle theta_c = arcsin(n2/n1).',
          topic: 'Optics',
          time_spent: 110,
          marks_obtained: 0,
          is_flagged: false,
        },
      ],
    }

    it('renders Pacing Efficiency & Time Trap Diagnostic card with telemetry', () => {
      render(<ResultsView result={mockMistakeResult} onRetry={vi.fn()} onBack={vi.fn()} />)
      expect(screen.getByText('Pacing Efficiency & Time Trap Diagnostic')).toBeInTheDocument()
      expect(screen.getByText(/Time Banked \(Speed Wins\)/i)).toBeInTheDocument()
    })

    it('reviews a wrong answer locally and returns to the original result', () => {
      const q = mockMistakeResult.question_results[0]
      const result = {
        ...mockMistakeResult,
        question_results: [
          { ...q, question_type: 'mcq', options: [...q.selected_options, ...q.correct_options] },
        ],
      }
      const retry = vi.fn()
      render(<ResultsView result={result} onRetry={retry} onBack={vi.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: /Re-attempt Mistakes Only/ }))
      fireEvent.click(screen.getByRole('radio', { name: /denser to rarer/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Check answer' }))
      expect(screen.getByText('Correct')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Finish review' }))
      expect(screen.getByRole('button', { name: /Re-attempt Mistakes Only/ })).toBeInTheDocument()
      expect(retry).not.toHaveBeenCalled()
      expect(result.question_results[0].is_correct).toBe(false)
    })

    it('renders "Add Mistakes to SRS Deck" button and triggers batch export', async () => {
      render(<ResultsView result={mockMistakeResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      const srsExportBtn = screen.getByRole('button', { name: /Add Mistakes to SRS Deck/i })
      expect(srsExportBtn).toBeInTheDocument()

      fireEvent.click(srsExportBtn)

      await waitFor(() => {
        expect(revisionService.generateFromAttempt).toHaveBeenCalledWith('att-mistake-99')
        expect(revisionService.createCustomCard).not.toHaveBeenCalled()
      })
    })

    it('allows exporting an individual question to the SRS revision deck', async () => {
      render(<ResultsView result={mockMistakeResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      const singleSrsBtn = screen.getByRole('button', {
        name: /Add question 1 to flashcard revision deck/i,
      })
      expect(singleSrsBtn).toBeInTheDocument()

      fireEvent.click(singleSrsBtn)

      await waitFor(() => {
        expect(revisionService.createCustomCard).toHaveBeenCalledWith(
          expect.objectContaining({
            front: 'What is the condition for total internal reflection?',
            card_type: 'MISTAKE',
          })
        )
      })
    })

    it('renders "Export to Anki (TSV)" button and triggers file download of mistake cards', async () => {
      const triggerSpy = vi.spyOn(AnkiExportService, 'triggerDownload').mockImplementation(() => {})

      render(<ResultsView result={mockMistakeResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      const ankiBtn = screen.getByRole('button', { name: /Export to Anki \(TSV\)/i })
      expect(ankiBtn).toBeInTheDocument()

      fireEvent.click(ankiBtn)

      expect(triggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('What is the condition for total internal reflection?'),
        expect.stringMatching(/anki\.tsv$/),
        'text/tab-separated-values'
      )

      triggerSpy.mockRestore()
    })
  })

  describe('Detailed Solution Review & Filtering System', () => {
    const multiQuestionResult: TestResult = {
      attempt_id: 'att-multi-1',
      test_id: 'test-multi-1',
      test_title: 'GATE Computer Science Comprehensive Mock',
      mode: 'contest',
      score: 75,
      total_marks: 100,
      percentage: 75,
      passed: true,
      time_taken: 900,
      time_limit: 45,
      correct_count: 2,
      incorrect_count: 1,
      unanswered_count: 0,
      question_results: [
        {
          question_id: 'q-correct-1',
          question_text: 'What is the time complexity of searching in a balanced AVL tree?',
          question_type: 'single_choice',
          topic: 'Data Structures',
          selected_options: [{ id: 'opt-1', text: 'O(log n)' }],
          correct_options: [{ id: 'opt-1', text: 'O(log n)' }],
          is_correct: true,
          marks_obtained: 2,
          explanation: 'AVL trees maintain height O(log n), so search is bounded by O(log n).',
          time_spent: 35,
          is_flagged: false,
        },
        {
          question_id: 'q-incorrect-1',
          question_text: 'Which normal form eliminates all transitive functional dependencies?',
          question_type: 'single_choice',
          topic: 'Databases',
          selected_options: [{ id: 'opt-2', text: '2NF' }],
          correct_options: [{ id: 'opt-3', text: '3NF' }],
          is_correct: false,
          marks_obtained: -0.66,
          explanation:
            '3NF strictly disallows non-prime attributes depending on non-prime attributes.',
          time_spent: 95,
          is_flagged: false,
        },
        {
          question_id: 'q-correct-2',
          question_text: 'What is the maximum number of edges in a simple graph with n vertices?',
          question_type: 'single_choice',
          topic: 'Discrete Mathematics',
          selected_options: [{ id: 'opt-a', text: 'n(n-1)/2' }],
          correct_options: [{ id: 'opt-a', text: 'n(n-1)/2' }],
          is_correct: true,
          marks_obtained: 1,
          explanation: 'A complete graph K_n has C(n,2) = n(n-1)/2 edges.',
          time_spent: 20,
          is_flagged: false,
        },
      ],
    }

    it('renders review filters, search bar, and question jump pills', () => {
      render(<ResultsView result={multiQuestionResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      expect(screen.getByText('Detailed Solution & Review')).toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Filter by keyword or topic.../i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /All Questions/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Incorrect Only/i })).toBeInTheDocument()

      // Jump to question buttons
      expect(screen.getByTitle(/Question 1: Correct/i)).toBeInTheDocument()
      expect(screen.getByTitle(/Question 2: Incorrect/i)).toBeInTheDocument()
      expect(screen.getByTitle(/Question 3: Correct/i)).toBeInTheDocument()
    })

    it('filters questions when clicking "Incorrect Only" filter button', async () => {
      render(<ResultsView result={multiQuestionResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      // Initially all 3 questions rendered
      expect(screen.getByText(/balanced AVL tree/i)).toBeInTheDocument()
      expect(screen.getByText(/transitive functional dependencies/i)).toBeInTheDocument()
      expect(screen.getByText(/simple graph with n vertices/i)).toBeInTheDocument()

      // Click "Incorrect Only"
      const incorrectBtn = screen.getByRole('button', { name: /Incorrect Only/i })
      fireEvent.click(incorrectBtn)

      // Only question 2 should remain
      expect(screen.getByText(/transitive functional dependencies/i)).toBeInTheDocument()
      expect(screen.queryByText(/balanced AVL tree/i)).not.toBeInTheDocument()
      expect(screen.queryByText(/simple graph with n vertices/i)).not.toBeInTheDocument()
    })

    it('filters questions via the search bar by topic or question text', () => {
      render(<ResultsView result={multiQuestionResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      const searchInput = screen.getByPlaceholderText(/Filter by keyword or topic.../i)
      fireEvent.change(searchInput, { target: { value: 'Databases' } })

      expect(screen.getByText(/transitive functional dependencies/i)).toBeInTheDocument()
      expect(screen.queryByText(/balanced AVL tree/i)).not.toBeInTheDocument()
    })

    it('renders Distractor Deconstruction card for incorrect questions and allows expanding trap details', () => {
      render(<ResultsView result={multiQuestionResult} onRetry={vi.fn()} onBack={vi.fn()} />)

      // Incorrect question 2 has distractor card
      expect(screen.getByText('Distractor Deconstruction:')).toBeInTheDocument()
      expect(screen.getByText('Unpack Trap')).toBeInTheDocument()

      const unpackBtn = screen.getByRole('button', { name: /Distractor Deconstruction:/i })
      fireEvent.click(unpackBtn)

      expect(screen.getByText('Why You Selected This Option')).toBeInTheDocument()
      expect(screen.getByText('Golden Rule To Avoid This Trap')).toBeInTheDocument()
    })
  })
})
