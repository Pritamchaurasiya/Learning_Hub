import { describe, it, expect, vi } from 'vitest'
import { AnkiExportService } from './ankiExportService'
import type { TestResult } from './testsAService'

const mockResult: TestResult = {
  attempt_id: 'att-123',
  test_id: 'test-456',
  test_title: 'JEE Advanced Mechanics',
  mode: 'mock',
  score: 60,
  total_marks: 100,
  percentage: 60,
  passed: true,
  time_taken: 1800,
  time_limit: 3600,
  correct_count: 3,
  incorrect_count: 2,
  unanswered_count: 0,
  submitted_at: '2026-11-10T12:00:00Z',
  is_passed: true,
  question_results: [
    {
      question_id: 'q-1',
      question_text: 'What is centripetal acceleration?',
      question_type: 'mcq',
      selected_options: [{ id: 'opt-1', text: 'v^2/r' }],
      correct_options: [{ id: 'opt-1', text: 'v^2/r' }],
      is_correct: true,
      marks_obtained: 4,
      explanation: 'a = v^2/r directed towards center.',
      topic: 'Circular Motion',
      time_spent: 30,
      is_flagged: false,
    },
    {
      question_id: 'q-2',
      question_text: 'What is escape velocity from Earth?',
      question_type: 'mcq',
      selected_options: [{ id: 'opt-a', text: '9.8 km/s' }],
      correct_options: [{ id: 'opt-b', text: '11.2 km/s' }],
      is_correct: false,
      marks_obtained: -1,
      explanation: 'v_e = sqrt(2GM/R) approx 11.2 km/s.',
      topic: 'Gravitation',
      time_spent: 45,
      is_flagged: false,
      options: [
        { id: '1', text: '9.8 km/s', order: 1 },
        { id: '2', text: '11.2 km/s', order: 2 },
      ],
    },
    {
      question_id: 'q-3',
      question_text: 'Work done by conservative force in closed loop is?',
      question_type: 'mcq',
      selected_options: [{ id: 'opt-x', text: 'Infinite' }],
      correct_options: [{ id: 'opt-y', text: 'Zero' }],
      is_correct: false,
      marks_obtained: -1,
      explanation: 'Line integral in closed loop is zero.',
      topic: 'Work Energy',
      time_spent: 25,
      is_flagged: false,
    },
  ],
}

describe('AnkiExportService', () => {
  it('filters only mistakes when onlyMistakes is true', () => {
    const cards = AnkiExportService.generateCardsFromTestResult(mockResult, true)
    expect(cards).toHaveLength(2)
    expect(cards[0].front).toContain('escape velocity')
    expect(cards[0].back).toContain('11.2 km/s')
    expect(cards[0].tags).toContain('ExamMistake')
    expect(cards[1].front).toContain('conservative force')
  })

  it('exports all questions when onlyMistakes is false', () => {
    const cards = AnkiExportService.generateCardsFromTestResult(mockResult, false)
    expect(cards).toHaveLength(3)
    expect(cards[0].tags).toContain('Correct')
  })

  it('generates valid TSV format for Anki', () => {
    const cards = AnkiExportService.generateCardsFromTestResult(mockResult, true)
    const tsv = AnkiExportService.generateAnkiTsv(cards)
    const lines = tsv.split('\n')
    expect(lines).toHaveLength(2)

    // Verify Tab separated
    const cols = lines[0].split('\t')
    expect(cols).toHaveLength(3)
    expect(cols[0]).toContain('escape velocity')
    expect(cols[1]).toContain('11.2 km/s')
    expect(cols[2]).toContain('ExamMistake')
  })

  it('generates valid CSV format with headers', () => {
    const cards = AnkiExportService.generateCardsFromTestResult(mockResult, true)
    const csv = AnkiExportService.generateCsv(cards)
    const lines = csv.split('\n')
    expect(lines[0]).toBe('"Front","Back","Tags"')
    expect(lines[1]).toContain('escape velocity')
  })

  it('triggers browser file download safely', () => {
    const createObjectURLMock = vi.fn().mockReturnValue('blob:mock-url')
    const revokeObjectURLMock = vi.fn()
    window.URL.createObjectURL = createObjectURLMock
    window.URL.revokeObjectURL = revokeObjectURLMock

    const appendChildSpy = vi.spyOn(document.body, 'appendChild')
    const removeChildSpy = vi.spyOn(document.body, 'removeChild')

    AnkiExportService.triggerDownload(
      'sample content',
      'test-deck.tsv',
      'text/tab-separated-values'
    )

    expect(createObjectURLMock).toHaveBeenCalledTimes(1)
    expect(appendChildSpy).toHaveBeenCalledTimes(1)
    expect(removeChildSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURLMock).toHaveBeenCalledTimes(1)
  })
})
