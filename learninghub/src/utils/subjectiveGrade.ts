import type { TestResult } from '../services/testsAService'

export interface SubjectiveGrade {
  testResultId?: string
  gradeRevision?: number
  questionId: string
  marksObtained: number
  maxPoints?: number
  isCorrect: boolean
  aiFeedback?: string
  feedback?: string
  percentage: number
  passed: boolean
  rubric?: Record<string, unknown> | unknown[]
  strengths?: string[]
  improvements?: string[]
  newTotalScore?: number
}

const revisionOf = (result: TestResult) =>
  result.gradeRevision ??
  result.question_results.reduce((count, q) => count + Number(q.is_correct !== null), 0)

// One event per question. A late event can still fill in a missing rubric,
// but only the most recent aggregate may change the score displayed to the learner.
export function mergeSubjectiveGrade(result: TestResult, event: SubjectiveGrade): TestResult {
  if (event.testResultId && event.testResultId !== result.attempt_id) return result
  const previous = result.question_results.find(q => q.question_id === event.questionId)
  if (!previous) return result
  const feedback = event.aiFeedback ?? event.feedback
  const details = event.rubric
    ? JSON.stringify({
        feedback,
        rubric: event.rubric,
        strengths: event.strengths,
        improvements: event.improvements,
      })
    : feedback
  const question_results = result.question_results.map(q =>
    q !== previous
      ? q
      : {
          ...q,
          grading_status: undefined,
          marks_obtained: event.marksObtained,
          max_marks: event.maxPoints ?? q.max_marks,
          is_correct: event.isCorrect,
          ai_feedback: details || q.ai_feedback,
          explanation: feedback || q.explanation,
        }
  )
  const latest = revisionOf(result)
  const fresh =
    event.gradeRevision === undefined
      ? result.gradeRevision === undefined
      : event.gradeRevision >= latest
  return {
    ...result,
    question_results,
    correct_count:
      result.correct_count + Number(event.isCorrect) - Number(previous.is_correct === true),
    incorrect_count:
      result.incorrect_count + Number(!event.isCorrect) - Number(previous.is_correct === false),
    ...(fresh && {
      gradeRevision: event.gradeRevision,
      score: event.newTotalScore ?? result.score,
      percentage: event.percentage,
      passed: event.passed,
    }),
  }
}

export interface GradeSnapshot {
  testResultId: string
  gradeRevision: number
  newTotalScore: number
  percentage: number
  passed: boolean
  grades: Array<{
    questionId: string
    isCorrect: boolean | null
    marksObtained: number | null
    aiFeedback: string | null
  }>
}

// Merge one snapshot in O(questions + grades). Never replace the whole result
// with an old fetch that might predate a socket event or a different attempt.
export function mergeGradeSnapshot(result: TestResult, snapshot: GradeSnapshot): TestResult {
  if (result.attempt_id !== snapshot.testResultId) return result
  const grades = new Map(snapshot.grades.map(grade => [grade.questionId, grade]))
  let correct = 0
  let incorrect = 0
  let changed = false
  const questions = result.question_results.map(q => {
    if (q.is_correct !== null || q.grading_status === 'excluded') return q
    const grade = grades.get(q.question_id)
    if (!grade) return q
    if (grade.isCorrect === null && q.grading_status === 'review') return q
    changed = true
    if (grade.isCorrect === true) correct++
    if (grade.isCorrect === false) incorrect++
    return {
      ...q,
      is_correct: grade.isCorrect,
      marks_obtained: grade.marksObtained ?? 0,
      grading_status: grade.isCorrect === null ? ('review' as const) : undefined,
      ai_feedback: grade.aiFeedback ?? undefined,
      explanation: '',
    }
  })
  if (!changed) return result
  const fresh = snapshot.gradeRevision >= revisionOf(result)
  return {
    ...result,
    question_results: questions,
    correct_count: result.correct_count + correct,
    incorrect_count: result.incorrect_count + incorrect,
    ...(fresh && {
      gradeRevision: snapshot.gradeRevision,
      score: snapshot.newTotalScore,
      percentage: snapshot.percentage,
      passed: snapshot.passed,
    }),
  }
}
