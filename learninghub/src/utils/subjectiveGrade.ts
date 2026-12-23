import type { TestResult } from '../services/testsAService'

export interface SubjectiveGrade {
  testResultId?: string
  gradeRevision?: number
  questionId: string
  marksObtained: number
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
          is_correct: event.isCorrect,
          ai_feedback: details || q.ai_feedback,
          explanation: feedback || q.explanation,
        }
  )
  const latest =
    result.gradeRevision ??
    result.question_results.reduce((count, q) => count + Number(q.is_correct !== null), 0)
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
