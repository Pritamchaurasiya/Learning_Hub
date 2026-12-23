import { expect, it } from 'vitest'
import type { TestResult } from '../services/testsAService'
import { mergeSubjectiveGrade, mergeGradeSnapshot } from './subjectiveGrade'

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

it('recovers missed rubrics in one snapshot without clobbering a later socket score', () => {
  const result = mergeSubjectiveGrade(pending(), second)
  const snap = {
    testResultId: 'attempt',
    gradeRevision: 1,
    newTotalScore: 3,
    percentage: 15,
    passed: false,
    grades: [{ questionId: 'one', aiFeedback: 'First grade', isCorrect: false, marksObtained: 3 }],
  }
  const recovered = mergeGradeSnapshot(result, snap)
  expect(recovered).toMatchObject({
    score: 13,
    percentage: 65,
    passed: true,
    gradeRevision: 2,
    correct_count: 1,
    incorrect_count: 1,
  })
  expect(recovered.question_results[0].ai_feedback).toBe('First grade')
  expect(mergeGradeSnapshot(recovered, snap)).toBe(recovered)
  expect(mergeGradeSnapshot(result, { ...snap, testResultId: 'other' })).toBe(result)
})

it('does not mark review-only or excluded responses wrong', () => {
  const result = pending()
  result.question_results[0].grading_status = 'pending'
  result.question_results[1].grading_status = 'excluded'
  const review = mergeGradeSnapshot(result, {
    testResultId: 'attempt',
    gradeRevision: 0,
    newTotalScore: 0,
    percentage: 0,
    passed: false,
    grades: result.question_results.map(q => ({
      questionId: q.question_id,
      aiFeedback: 'Try again',
      isCorrect: null,
      marksObtained: 0,
    })),
  })
  expect(review.question_results.map(q => q.grading_status)).toEqual(['review', 'excluded'])
  expect(review.incorrect_count).toBe(0)
})
