import { Prisma } from '@prisma/client'
import { prisma } from '../prismaClient'
import { AppError } from '../middleware/errorHandler'
import type { SubjectiveGradeResult } from './AITestService'
import { gradeableFeedback, MANUAL_REVIEW, PENDING_GRADE, scoreSummary } from './assessmentPolicy'
import logger from '../utils/logger'

type Request = {
  testId: string
  questionId: string
  userId: string
  testResultId?: string
  instructor?: boolean
  answerText?: string
}

type Feedback = Pick<
  SubjectiveGradeResult,
  'feedback' | 'rubric' | 'strengths' | 'improvements' | 'score'
>

function readFeedback(serialized: string | null, marks: number): Feedback {
  // Old attempts may have a plain feedback string or a rubric without a raw score.
  if (serialized) {
    try {
      const data = JSON.parse(serialized)
      if (typeof data?.feedback === 'string') {
        return {
          feedback: data.feedback,
          rubric: data.rubric,
          strengths: data.strengths,
          improvements: data.improvements,
          score: typeof data.score === 'number' ? data.score : marks,
        }
      }
    } catch {
      // Plain text feedback predates structured rubrics.
    }
  }
  return { feedback: serialized ?? '', score: marks }
}

async function loadSubmission(input: Request) {
  if (!input.userId || !input.testId || !input.questionId)
    throw new AppError('Missing grading target', 400)
  // The answer, revision and score must come from one snapshot on the writer,
  // even with a read replica or a concurrent worker finishing this question.
  const result = await prisma.$transaction(
    tx =>
      tx.testResult.findFirst({
        where: {
          id: input.testResultId,
          testId: input.testId,
          ...(input.instructor && input.testResultId ? {} : { userId: input.userId }),
          status: { in: ['COMPLETED', 'TIMEOUT'] },
          completedAt: { not: null },
        },
        orderBy: [{ completedAt: 'desc' }, { attemptNumber: 'desc' }],
        select: {
          id: true,
          userId: true,
          testId: true,
          score: true,
          percentage: true,
          passed: true,
          attemptAnswers: {
            where: {
              questionId: input.questionId,
              question: { testId: input.testId, type: 'SUBJECTIVE' },
            },
            select: {
              id: true,
              textAnswer: true,
              aiFeedback: true,
              isCorrect: true,
              marksObtained: true,
              question: { select: { id: true, points: true, text: true } },
            },
          },
          _count: { select: { attemptAnswers: { where: { isCorrect: { not: null } } } } },
        },
      }),
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  )
  const answer = result?.attemptAnswers[0]
  if (!result || !answer) throw new AppError('Submitted subjective answer not found', 404)
  const text = answer.textAnswer
  if (
    !text?.trim() ||
    (input.answerText !== undefined && text.trim() !== input.answerText.trim())
  ) {
    throw new AppError('Only the original submitted answer can be graded', 409)
  }
  if (answer.isCorrect === null && !gradeableFeedback.includes(answer.aiFeedback ?? '')) {
    throw new AppError('This response is not eligible for grading', 409)
  }
  return { result, answer, text, question: answer.question }
}

type Submission = Awaited<ReturnType<typeof loadSubmission>>

function savedGrade({ result, answer, question }: Submission) {
  if (answer.isCorrect === null) throw new AppError('Submission changed during grading', 409)
  const marksObtained = answer.marksObtained ?? 0
  const feedback = readFeedback(answer.aiFeedback, marksObtained)
  return {
    testResultId: result.id,
    questionId: question.id,
    maxPoints: question.points,
    ...feedback,
    aiFeedback: feedback.feedback,
    marksObtained,
    isCorrect: answer.isCorrect,
    newTotalScore: result.score,
    percentage: result.percentage,
    passed: result.passed,
    gradeRevision: result._count.attemptAnswers,
  }
}

// Only the pending marker is replaceable. Late failures must never erase a committed grade.
export async function deferSubjectiveGrade(testResultId: string, questionId: string) {
  if (!testResultId || !questionId) return
  await prisma.testAttemptAnswer.updateMany({
    where: { testResultId, questionId, isCorrect: null, aiFeedback: PENDING_GRADE },
    data: { aiFeedback: MANUAL_REVIEW },
  })
}

// No network calls to the grader or sockets while holding the result lock.
// Different questions on the same paper serialize here. Other students proceed independently.
export async function commitSubjectiveGrade(submission: Submission, grade: SubjectiveGradeResult) {
  const { result, answer, text, question } = submission
  const { id: questionId, points: maxPoints } = question
  if (grade.requiresReview || !Number.isFinite(grade.score)) {
    await deferSubjectiveGrade(result.id, questionId)
    throw new AppError('Grading is unavailable. Your answer is saved for review.', 503)
  }
  const score = Math.min(maxPoints, Math.max(0, grade.score))
  const marksObtained = Math.round(score)
  const isCorrect = score >= maxPoints * 0.5
  const feedback: Feedback = {
    score,
    feedback: grade.feedback,
    rubric: grade.rubric,
    strengths: grade.strengths,
    improvements: grade.improvements,
  }
  return prisma.$transaction(
    async tx => {
      const [locked] = await tx.$queryRaw<
        { status: string; totalPoints: number; passingScore: number }[]
      >`
      SELECT r.status::text, r."totalPoints", t."passingScore"
      FROM test_results r JOIN tests t ON t.id=r."testId"
      WHERE r.id=${result.id} AND r."userId"=${result.userId} AND r."testId"=${result.testId}
        AND r.status IN ('COMPLETED', 'TIMEOUT')
      FOR UPDATE OF r`
      if (!locked) throw new AppError('Attempt is no longer available', 409)
      const updated = await tx.testAttemptAnswer.updateMany({
        where: {
          id: answer.id,
          testResultId: result.id,
          questionId,
          textAnswer: text,
          question: {
            testId: result.testId,
            type: 'SUBJECTIVE',
            points: maxPoints,
            text: question.text,
          },
          isCorrect: null,
          aiFeedback: { in: gradeableFeedback },
        },
        data: { marksObtained, isCorrect, aiFeedback: JSON.stringify(feedback) },
      })
      if (updated.count === 0) return null
      const aggregate = await tx.testAttemptAnswer.aggregate({
        where: { testResultId: result.id },
        _sum: { marksObtained: true },
        _count: { isCorrect: true },
      })
      const summary = scoreSummary(
        aggregate._sum.marksObtained ?? 0,
        locked.totalPoints,
        locked.passingScore,
        locked.status === 'TIMEOUT'
      )
      await tx.testResult.update({ where: { id: result.id }, data: summary, select: { id: true } })
      return {
        testResultId: result.id,
        questionId,
        maxPoints,
        ...feedback,
        aiFeedback: feedback.feedback,
        marksObtained,
        isCorrect,
        newTotalScore: summary.score,
        percentage: summary.percentage,
        passed: summary.passed,
        gradeRevision: aggregate._count.isCorrect,
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
  )
}

async function evaluate(submission: Submission) {
  const { result, question, text } = submission
  const { aiTestService } = await import('./AITestService')
  const grade = await aiTestService.gradeSubjectiveAnswer(question.text, text, question.points)
  const committed = await commitSubjectiveGrade(submission, grade)
  if (!committed) {
    // A worker in another process may have won the compare-and-set.
    return savedGrade(
      await loadSubmission({
        testId: result.testId,
        userId: result.userId,
        testResultId: result.id,
        questionId: question.id,
        answerText: text,
      })
    )
  }
  try {
    const { webSocketService } = await import('./WebSocketService')
    webSocketService.notifyUser(result.userId, 'subjective_grade_completed', committed)
  } catch {
    logger.warn('Grade saved, notification unavailable')
  }
  return committed
}

// Coalesce duplicate HTTP and queue requests only after checking ownership.
// No texts or resolved grades are retained in this per-process map.
const running = new Map<string, ReturnType<typeof evaluate>>()
export async function gradeSubmittedAnswer(input: Request) {
  const submission = await loadSubmission(input)
  const { answer } = submission
  if (answer.isCorrect !== null) return savedGrade(submission)
  const pending = running.get(answer.id)
  if (pending) return pending
  const task = evaluate(submission).finally(() => running.delete(answer.id))
  running.set(answer.id, task)
  return task
}
