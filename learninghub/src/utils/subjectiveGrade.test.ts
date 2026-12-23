import { expect, it } from 'vitest'
import type { TestResult } from '../services/testsAService'
import { mergeSubjectiveGrade } from './subjectiveGrade'

function pending(): TestResult {
  return {
    attempt_id: 'attempt',
    test_id: 'test',
    test_title: 'Written exam',
    mode: 'mock',
    score: 0,
    total_marks: 20,
    correct_count: 0,
    incorrect_count: 0,
    unanswered_count: 0,
    percentage: 0,
    passed: false,
    time_taken: 40,
    time_limit: 60,
    question_results: ['one', 'two'].map(id => ({
      question_id: id,
      question_text: id,
      question_type: 'SUBJECTIVE',
      text_answer: 'essay',
      selected_options: [],
      correct_options: [],
      is_correct: null,
      marks_obtained: 0,
      explanation: 'pending',
      time_spent: 20,
      is_flagged: false,
    })),
  }
}

const first = {
  testResultId: 'attempt',
  questionId: 'one',
  gradeRevision: 1,
  marksObtained: 3,
  isCorrect: false,
  feedback: 'Partial',
  newTotalScore: 3,
  percentage: 15,
  passed: false,
}
const second = {
  ...first,
  questionId: 'two',
  gradeRevision: 2,
  marksObtained: 10,
  isCorrect: true,
  feedback: 'Complete',
  newTotalScore: 13,
  percentage: 65,
  passed: true,
}

it('keeps the newest total while accepting late feedback in either order', () => {
  const reversed = [second, first, first].reduce(mergeSubjectiveGrade, pending())
  expect(reversed).toEqual([first, second].reduce(mergeSubjectiveGrade, pending()))
  expect(reversed).toMatchObject({
    score: 13,
    percentage: 65,
    passed: true,
    gradeRevision: 2,
    correct_count: 1,
    incorrect_count: 1,
  })
  expect(reversed.question_results.map(q => q.ai_feedback)).toEqual(['Partial', 'Complete'])
})
it('ignores results for other questions and attempts', () => {
  const result = pending()
  expect(mergeSubjectiveGrade(result, { ...first, testResultId: 'prior' })).toBe(result)
  expect(mergeSubjectiveGrade(result, { ...first, questionId: 'missing' })).toBe(result)
})
it('keeps legacy event support and detects stale totals after reloading a result', () => {
  const one = mergeSubjectiveGrade(pending(), { ...first, gradeRevision: undefined })
  expect(one.score).toBe(3)
  const loaded = { ...mergeSubjectiveGrade(one, second), gradeRevision: undefined }
  expect(mergeSubjectiveGrade(loaded, first).score).toBe(13)
})
