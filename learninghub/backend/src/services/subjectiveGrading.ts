import { finalizeAssessment, invalidateProgress } from './assessmentProgress'
import {
  claimGradeTasks,
  releaseGradeTask,
  MAX_GRADE_ATTEMPTS,
  type GradeLease,
} from './gradeTasks'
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

type Feedback = { maxPoints?: number } & Pick<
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
          ...(typeof data.maxPoints === 'number' && { maxPoints: data.maxPoints }),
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
              gradeTask: { select: { leaseId: true } },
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
    where: {
      testResultId,
      questionId,
      isCorrect: null,
      aiFeedback: PENDING_GRADE,
      gradeTask: null,
    },
    data: { aiFeedback: MANUAL_REVIEW },
  })
}

// No network calls to the grader or sockets while holding the result lock.
// Different questions on the same paper serialize here. Other students proceed independently.
export async function commitSubjectiveGrade(
  submission: Submission,
  grade: SubjectiveGradeResult,
  lease?: GradeLease
) {
  const { result, answer, text, question } = submission
  const questionId = question.id
  const maxPoints = lease?.points ?? question.points
  if (grade.requiresReview || !Number.isFinite(grade.score)) {
    if (lease) await releaseGradeTask(lease, true)
    else await deferSubjectiveGrade(result.id, questionId)
    throw new AppError('Grading is unavailable. Your answer is saved for review.', 503)
  }
  const score = Math.min(maxPoints, Math.max(0, grade.score))
  const marksObtained = Math.round(score)
  const isCorrect = score >= maxPoints * 0.5
  const feedback: Feedback = {
    maxPoints,
    score,
    feedback: grade.feedback,
    rubric: grade.rubric,
    strengths: grade.strengths,
    improvements: grade.improvements,
  }
  let finalized = false
  const committed = await prisma.$transaction(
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
      if (lease) {
        // Deleting a matching lease and publishing its grade must commit together.
        const taken = await tx.subjectiveGradeTask.deleteMany({
          where: { answerId: answer.id, leaseId: lease.leaseId },
        })
        if (!taken.count) return null
      }
      const updated = await tx.testAttemptAnswer.updateMany({
        where: {
          id: answer.id,
          testResultId: result.id,
          questionId,
          textAnswer: text,
          question: {
            testId: result.testId,
            type: 'SUBJECTIVE',
            ...(!lease && { points: maxPoints, text: question.text }),
          },
          gradeTask: null,
          isCorrect: null,
          aiFeedback: { in: gradeableFeedback },
        },
        data: { marksObtained, isCorrect, aiFeedback: JSON.stringify(feedback) },
      })
      if (updated.count === 0) {
        if (lease) throw new AppError('Submission changed during grading', 409)
        return null
      }
      const aggregate = await tx.testAttemptAnswer.aggregate({
        where: { testResultId: result.id },
        _sum: { marksObtained: true },
        _count: { isCorrect: true },
      })
      const summary = scoreSummary(
        aggregate._sum.marksObtained ?? 0,
        locked.totalPoints,
        lease?.passingScore ?? locked.passingScore,
        locked.status === 'TIMEOUT'
      )
      await tx.testResult.update({ where: { id: result.id }, data: summary, select: { id: true } })
      // Legacy submissions without a task already dispatched their analytics.
      if (
        lease &&
        !(await tx.testAttemptAnswer.count({
          where: {
            testResultId: result.id,
            isCorrect: null,
            aiFeedback: { in: gradeableFeedback },
          },
        }))
      ) {
        await finalizeAssessment(tx, result.userId, result.id, {
          ...summary,
          totalPoints: locked.totalPoints,
        })
        finalized = true
      }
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
  if (finalized) void invalidateProgress(result.userId)
  return committed
}

async function evaluate(submission: Submission, lease?: GradeLease) {
  const { result, question, text } = submission
  const { aiTestService } = await import('./AITestService')
  const grade = await aiTestService.gradeSubjectiveAnswer(
    lease?.prompt ?? question.text,
    text,
    lease?.points ?? question.points
  )
  const committed = await commitSubjectiveGrade(submission, grade, lease)
  if (!committed) {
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

// Claims are committed before doing network I/O. The result write fences out any
// worker that took longer than its lease and has since been replaced.
export async function runGradeTask(lease: GradeLease) {
  if (lease.attempts > MAX_GRADE_ATTEMPTS) return releaseGradeTask(lease, true)
  try {
    const { testResultId, testId, questionId, userId } = lease
    const submission = await loadSubmission({ testResultId, testId, questionId, userId })
    if (submission.answer.gradeTask?.leaseId !== lease.leaseId) return 'superseded'
    if (submission.answer.id !== lease.answerId || submission.answer.isCorrect !== null) {
      return releaseGradeTask(lease, true)
    }
    await evaluate(submission, lease)
    return 'graded'
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 503) return 'review'
    return releaseGradeTask(lease, error instanceof AppError && error.statusCode < 500)
  }
}

async function onDemand(submission: Submission, input: Request) {
  if (!submission.answer.gradeTask) return evaluate(submission)
  const [lease] = await claimGradeTasks(submission.answer.id)
  if (!lease) {
    const latest = await loadSubmission({ ...input, testResultId: submission.result.id })
    if (latest.answer.isCorrect !== null) return savedGrade(latest)
    throw new AppError(
      'Grading is already in progress. Your result will refresh automatically.',
      409
    )
  }
  if (lease.attempts > MAX_GRADE_ATTEMPTS) {
    await releaseGradeTask(lease, true)
    throw new AppError('Grading is unavailable. Your answer is saved for review.', 503)
  }
  try {
    return await evaluate(submission, lease)
  } catch (error) {
    if (!(error instanceof AppError && error.statusCode === 503))
      await releaseGradeTask(lease, error instanceof AppError && error.statusCode < 500)
    throw error
  }
}

// Coalesce requests only after checking ownership. Legacy Redis jobs still use
// this entry point and never need to send answer text to a new queue.
const running = new Map<string, ReturnType<typeof evaluate>>()
export async function gradeSubmittedAnswer(input: Request) {
  const submission = await loadSubmission(input)
  const { answer } = submission
  if (answer.isCorrect !== null) return savedGrade(submission)
  const pending = running.get(answer.id)
  if (pending) return pending
  const task = onDemand(submission, input).finally(() => running.delete(answer.id))
  running.set(answer.id, task)
  return task
}

// Only the owner's submitted grades are readable. Keep answer text, keys, prompts
// and grading tasks out of the polling response. Read totals and rubrics together.
export async function getGradeSnapshot(userId: string, attemptId: string) {
  if (!userId || !attemptId) throw new AppError('Result not found', 404)
  const result = await prisma.$transaction(
    tx =>
      tx.testResult.findFirst({
        where: {
          id: attemptId,
          userId,
          status: { in: ['COMPLETED', 'TIMEOUT'] },
          completedAt: { not: null },
        },
        select: {
          id: true,
          score: true,
          passed: true,
          percentage: true,
          _count: { select: { attemptAnswers: { where: { isCorrect: { not: null } } } } },
          attemptAnswers: {
            where: {
              question: { type: 'SUBJECTIVE' },
              textAnswer: { not: '' },
              OR: [{ isCorrect: { not: null } }, { aiFeedback: MANUAL_REVIEW }],
            },
            select: { questionId: true, isCorrect: true, marksObtained: true, aiFeedback: true },
          },
        },
      }),
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  )
  if (!result) throw new AppError('Result not found', 404)
  return {
    testResultId: result.id,
    gradeRevision: result._count.attemptAnswers,
    newTotalScore: result.score,
    percentage: result.percentage,
    passed: result.passed,
    grades: result.attemptAnswers,
  }
}
