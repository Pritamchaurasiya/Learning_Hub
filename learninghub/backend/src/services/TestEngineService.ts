/**
 * Test Engine Service
 *
 * Handles all test-related business logic:
 *  - Timed test enforcement
 *  - Practice mode with instant feedback
 *  - Question bookmarks
 *  - Test analytics per topic
 *  - Test retry with different questions
 *  - Test attempt history
 */

import crypto from 'crypto'
import { Prisma, TestMode, AttemptStatus } from '@prisma/client'
import { prisma } from '../prismaClient'
import { AppError } from '../middleware/errorHandler'
import logger from '../utils/logger'
import { isTerminalStatus } from '../utils/attemptStateMachine'
import { topicPerformanceService } from './TopicPerformanceService'
import { growthEngineService } from './GrowthEngineService'
import { adaptiveAssessmentEngine } from '../engines/test/AdaptiveAssessmentEngine'
import { isAdaptive } from './adaptivePolicy'

export interface PracticeAnswerRequest {
  userId: string
  testId: string
  questionId: string
  selectedOptionId?: string | string[]
  textAnswer?: string
  timeSpent?: number
}

export interface PracticeAnswerResponse {
  questionId: string
  isCorrect: boolean
  explanation: string
  correctOptionId: string
  points: number
}

export class TestEngineService {
  /**
   * Submit a single answer in practice mode — returns instant feedback.
   */
  async submitPracticeAnswer(req: PracticeAnswerRequest): Promise<PracticeAnswerResponse> {
    const question = await prisma.question.findUnique({
      where: { id: req.questionId },
      include: {
        options: { orderBy: { order: 'asc' } },
        topic: { select: { name: true, subject: { select: { name: true } } } },
        test: { select: { id: true, mode: true, difficulty: true, timeLimit: true } },
      },
    })

    if (!question || question.test.id !== req.testId) {
      throw new AppError('Question not found', 404)
    }

    if (question.test.mode !== 'PRACTICE' || isAdaptive(question.test)) {
      throw new AppError('Practice mode is only available for practice tests', 400)
    }

    const correctOptions = question.options.filter((o: { isCorrect: boolean }) => o.isCorrect)
    const correctOption = correctOptions[0]
    let isCorrect = false
    if (correctOptions.length > 0 && req.selectedOptionId !== undefined) {
      if (Array.isArray(req.selectedOptionId)) {
        const selectedSet = new Set(req.selectedOptionId)
        isCorrect =
          selectedSet.size === correctOptions.length &&
          correctOptions.every((o: { id: string }) => selectedSet.has(o.id))
      } else if (typeof req.selectedOptionId === 'string' && correctOptions.length === 1) {
        isCorrect = req.selectedOptionId === correctOption.id
      }
    }

    const maxRetries = 3
    let currentTry = 0

    while (currentTry < maxRetries) {
      try {
        const txResult = await prisma.$transaction(
          async (tx: Prisma.TransactionClient) => {
            let practiceResult = await tx.testResult.findFirst({
              where: {
                userId: req.userId,
                testId: req.testId,
                status: 'IN_PROGRESS',
              },
              orderBy: { attemptNumber: 'desc' },
            })

            if (!practiceResult) {
              const latestAttempt = await tx.testResult.findFirst({
                where: { userId: req.userId, testId: req.testId },
                orderBy: { attemptNumber: 'desc' },
                select: { attemptNumber: true },
              })
              const nextAttemptNumber = (latestAttempt?.attemptNumber ?? 0) + 1

              practiceResult = await tx.testResult.create({
                data: {
                  userId: req.userId,
                  testId: req.testId,
                  score: 0,
                  totalPoints: 0,
                  percentage: 0,
                  passed: false,
                  timeTaken: 0,
                  status: 'IN_PROGRESS',
                  attemptNumber: nextAttemptNumber,
                },
              })
            }

            // Take the same row lock as autosave before reading the old mark.
            // Fail atomically if the learner submitted while feedback was in flight.
            await tx.testResult.update({
              where: {
                id: practiceResult.id,
                userId: req.userId,
                testId: req.testId,
                status: 'IN_PROGRESS',
              },
              data: { draftRevision: { increment: 1 } },
              select: { id: true },
            })

            // 1. Upsert TestAttemptAnswer with incremental score update
            const submittedIds = req.selectedOptionId
              ? Array.isArray(req.selectedOptionId)
                ? req.selectedOptionId
                : [req.selectedOptionId]
              : []

            const existingAnswer = await tx.testAttemptAnswer.findUnique({
              where: {
                testResultId_questionId: {
                  testResultId: practiceResult.id,
                  questionId: req.questionId,
                },
              },
              select: { marksObtained: true, isCorrect: true },
            })
            const wasAlreadySolved = existingAnswer?.isCorrect === true

            const newMarks = isCorrect ? question.points : 0
            const oldMarks = existingAnswer?.marksObtained ?? 0
            const marksDelta = newMarks - oldMarks

            await tx.testAttemptAnswer.upsert({
              where: {
                testResultId_questionId: {
                  testResultId: practiceResult.id,
                  questionId: req.questionId,
                },
              },
              create: {
                testResultId: practiceResult.id,
                questionId: req.questionId,
                selectedOptions: submittedIds,
                textAnswer: req.textAnswer ?? null,
                isCorrect,
                marksObtained: newMarks,
                timeSpent: req.timeSpent ?? 0,
              },
              update: {
                selectedOptions: submittedIds,
                textAnswer: req.textAnswer ?? null,
                isCorrect,
                marksObtained: newMarks,
                timeSpent: req.timeSpent ?? 0,
              },
            })

            // 2. Update aggregate score incrementally (no full-scan N+1)
            const totalPointsIncrement = existingAnswer ? 0 : question.points
            const updatedResult = await tx.testResult.update({
              where: { id: practiceResult.id },
              data: {
                score: { increment: marksDelta },
                totalPoints: { increment: totalPointsIncrement },
              },
              select: { score: true, totalPoints: true },
            })
            await tx.testResult.update({
              where: { id: practiceResult.id },
              data: {
                percentage:
                  updatedResult?.totalPoints > 0
                    ? Math.round((updatedResult.score / updatedResult.totalPoints) * 100)
                    : 0,
              },
            })

            return {
              questionId: question.id,
              isCorrect,
              explanation: question.explanation || 'No explanation available',
              correctOptionId: correctOption?.id || '',
              points: isCorrect ? question.points : 0,
              wasAlreadySolved,
            }
          },
          { isolationLevel: 'ReadCommitted' }
        )

        // Fire-and-forget growth engine updates AFTER transaction commits successfully.
        // These are non-critical and should not block the response or hold a DB transaction open.
        // FIRST-SOLVE GATE: practice_session XP is awarded only when a question
        // transitions to correct for the first time; repeats just update streak.
        try {
          await growthEngineService.checkAndUpdateStreak(req.userId)
          if (txResult.isCorrect && !txResult.wasAlreadySolved) {
            await growthEngineService.awardXP(req.userId, 'practice_session')
          }
          const topicLabel = question.topic?.name || question.tags?.[0]
          if (topicLabel) {
            await topicPerformanceService.updateForSingleAnswer(req.userId, topicLabel, isCorrect, {
              subjectName: question.topic?.subject?.name,
              timeSpentSeconds: req.timeSpent,
            })
          }
        } catch (growthErr: unknown) {
          logger.warn(
            '[TestEngineService] Non-critical growth engine update failed:',
            growthErr instanceof Error ? { error: growthErr.message } : { error: String(growthErr) }
          )
        }

        return {
          questionId: txResult.questionId,
          isCorrect: txResult.isCorrect,
          explanation: txResult.explanation,
          correctOptionId: txResult.correctOptionId,
          points: txResult.points,
        }
      } catch (error) {
        currentTry++
        if (currentTry >= maxRetries || !this.isRetryablePracticeError(error)) {
          logger.error(
            `[TestEngineService] submitPracticeAnswer failed after ${currentTry} ${currentTry === 1 ? 'try' : 'tries'}`,
            error instanceof Error ? error : new Error(String(error))
          )
          throw error
        }
        await new Promise(r => setTimeout(r, 50 * Math.pow(2, currentTry)))
      }
    }
    throw new Error('Failed to submit answer')
  }

  /**
   * Request progressive hint for a question in practice mode.
   * Level 1: Concept Clue
   * Level 2: Formula & Key Identity
   * Level 3: Step-by-Step Approach
   * Answers are NEVER revealed prematurely.
   */
  async getPracticeHint(req: {
    userId: string
    testId: string
    questionId: string
    hintLevel: 1 | 2 | 3
  }): Promise<{
    questionId: string
    hintLevel: 1 | 2 | 3
    title: string
    hint: string
    revealedAt: string
  }> {
    const question = await prisma.question.findUnique({
      where: { id: req.questionId },
      include: {
        topic: { select: { name: true } },
        test: {
          select: { id: true, mode: true, difficulty: true, isPublished: true, deletedAt: true },
        },
      },
    })

    if (
      !question ||
      !question.test ||
      question.test.id !== req.testId ||
      !question.test.isPublished ||
      question.test.deletedAt !== null ||
      question.test.mode !== 'PRACTICE' ||
      isAdaptive(question.test)
    ) {
      throw new AppError('Question not found', 404)
    }

    const level = (req.hintLevel === 2 || req.hintLevel === 3 ? req.hintLevel : 1) as 1 | 2 | 3
    const topicName =
      question.topic?.name ||
      (question.tags && question.tags.length > 0 ? question.tags[0] : 'General Assessment')

    let title = 'Concept Clue'
    let hint = ''

    let steps: string[] = []
    if (question.solutionSteps) {
      if (Array.isArray(question.solutionSteps)) {
        steps = (question.solutionSteps as any[]).map(s =>
          typeof s === 'string' ? s : s?.content || s?.step || String(s)
        )
      } else if (typeof question.solutionSteps === 'object') {
        steps = Object.values(question.solutionSteps as Record<string, string>)
      }
    }

    if (level === 1) {
      title = 'Concept Clue'
      if (steps.length > 0) {
        hint = `Focus on the core concept: "${topicName}". Notice the governing conditions given in the problem statement.`
      } else if (question.tags && question.tags.length > 0) {
        hint = `Consider foundational principles under ${question.tags.join(', ')}. Identify what fundamental law or theorem governs this setup.`
      } else {
        hint = `Examine the problem setup in ${topicName}. Identify the given variables and the target relation.`
      }
    } else if (level === 2) {
      title = 'Formula & Key Relation'
      if (steps.length > 1) {
        hint = steps[0]
      } else if (question.explanation && question.explanation.length > 30) {
        const sanitized = question.explanation
          .replace(/therefore[,.\s].*$/i, '')
          .replace(/hence[,.\s].*$/i, '')
          .replace(/correct option is.*$/i, '')
          .replace(/answer is.*$/i, '')
          .trim()
        const sentences = sanitized.split(/[.!?]\s+/)
        hint =
          sentences[0] ||
          `Set up the fundamental equation relating the initial parameters in ${topicName}.`
      } else {
        hint = `Express the relation mathematically before plugging in the given numerical values.`
      }
    } else {
      title = 'Step-by-Step Approach'
      if (steps.length >= 2) {
        hint = `${steps[0]}\n\n${steps[1]}`
      } else if (question.explanation) {
        const sanitized = question.explanation
          .replace(/therefore[,.\s].*$/i, '')
          .replace(/hence[,.\s].*$/i, '')
          .replace(/correct option is.*$/i, '')
          .replace(/option\s+[A-D]\s+is correct/i, '')
          .trim()
        hint = sanitized
      } else {
        hint = `Break the problem down: first solve for the intermediate state, then apply boundary conditions.`
      }
    }

    return {
      questionId: req.questionId,
      hintLevel: level,
      title,
      hint,
      revealedAt: new Date().toISOString(),
    }
  }

  /**
   * Get questions for a test with randomized order (or IRT adaptive ordering).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async getTestQuestions(testId: string, _userId: string): Promise<any[]> {
    const paper = await prisma.test.findUnique({
      where: { id: testId },
      select: { mode: true, difficulty: true },
    })
    if (paper && isAdaptive(paper)) {
      const current = await this.getNextAdaptiveTestQuestion(testId, _userId, [])
      return current ? [current] : []
    }
    const test = await prisma.test.findUnique({
      where: { id: testId, isPublished: true, deletedAt: null },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          include: {
            options: {
              orderBy: { order: 'asc' },
              select: { id: true, text: true, order: true },
            },
          },
        },
      },
    })

    if (!test) {
      throw new AppError('Test not found', 404)
    }

    // For practice mode, shuffle questions. For adaptive mode, sort by IRT Fisher Information.
    let questions = test.questions
    if (test.mode === 'PRACTICE') {
      questions = this.shuffleArray([...test.questions])
    }

    return questions.map((q: any) => ({
      id: q.id,
      text: q.text,
      type: q.type,
      difficulty: q.difficulty,
      bloom_level: q.bloomLevel,
      points: q.points,
      order: q.order,
      section_id: q.sectionId ?? null,
      sectionId: q.sectionId ?? null,
      options: q.options.map((o: any) => ({
        id: o.id,
        text: o.text,
        order: o.order,
      })),
    }))
  }

  /**
   * Get the optimal next question for an adaptive test based on real-time IRT ability theta.
   */

  async getNextAdaptiveTestQuestion(
    testId: string,
    userId: string,
    _answeredQuestionIds: string[]
  ) {
    // A client-provided list is never evidence of an administered item.
    return (await adaptiveAssessmentEngine.run({ testId, userId })).nextQuestion
  }

  /**
   * Get test analytics for a user — performance breakdown by topic, difficulty, etc.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async getTestAnalytics(userId: string): Promise<any> {
    const userPref = await prisma.userExamPreference.findUnique({
      where: { userId },
      select: { examId: true },
    })

    const targetExamId = userPref?.examId ?? undefined

    const results = await prisma.testResult.findMany({
      where: {
        userId,
        status: 'COMPLETED',
        ...(targetExamId && {
          test: { examId: targetExamId },
        }),
      },
      include: {
        test: {
          select: {
            id: true,
            title: true,
            mode: true,
            difficulty: true,
            isAiGenerated: true,
          },
        },
      },
      orderBy: { completedAt: 'desc' },
      take: 50,
    })

    const totalTests = results.length
    const passedTests = results.filter((r: { passed: boolean | null }) => r.passed).length
    const avgScore =
      totalTests > 0
        ? Math.round(
            results.reduce((sum: number, r: { percentage: number }) => sum + r.percentage, 0) /
              totalTests
          )
        : 0

    // Performance by difficulty (single-pass accumulation)
    const byDifficulty: Record<
      string,
      { total: number; passed: number; scoreSum: number; avgScore: number }
    > = {}
    for (const r of results) {
      const diff = r.test.difficulty
      if (!byDifficulty[diff]) {
        byDifficulty[diff] = { total: 0, passed: 0, scoreSum: 0, avgScore: 0 } // eslint-disable-line security/detect-object-injection
      }
      byDifficulty[diff].total++ // eslint-disable-line security/detect-object-injection
      byDifficulty[diff].scoreSum += r.percentage // eslint-disable-line security/detect-object-injection
      if (r.passed) byDifficulty[diff].passed++ // eslint-disable-line security/detect-object-injection
    }
    const byDifficultySummary: Record<string, { total: number; passed: number; avgScore: number }> =
      {}
    for (const [key, stats] of Object.entries(byDifficulty)) {
      byDifficultySummary[key] = {
        total: stats.total,
        passed: stats.passed,
        avgScore: Math.round(stats.scoreSum / stats.total),
      }
    }

    // Performance trend (last 10 tests)
    const trend = results
      .slice(0, 10)
      .reverse()
      .map(
        (r: {
          test: { title: string }
          percentage: number
          passed: boolean | null
          completedAt: Date | null
        }) => ({
          test_title: r.test.title,
          score: r.percentage,
          passed: r.passed,
          completed_at: r.completedAt,
        })
      )

    // Use the shared topic map from topicPerformanceService for accurate global topic data
    const topicMastery = await topicPerformanceService.getTopicMasteryMap(userId)

    return {
      total_tests: totalTests,
      passed_tests: passedTests,
      pass_rate: totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : 0,
      average_score: avgScore,
      by_difficulty: byDifficultySummary,
      trend,
      topic_performance: topicMastery.topics.map(t => ({
        topic: t.topicName,
        accuracy: t.accuracy,
        total_attempts: t.totalAttempts,
        strength_level: t.strengthLevel,
      })),
    }
  }

  /**
   * Bookmark a question for later review.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async bookmarkQuestion(userId: string, questionId: string, notes?: string): Promise<any> {
    const existing = await prisma.questionBookmark.findUnique({
      where: { userId_questionId: { userId, questionId } },
    })

    if (existing) {
      throw new AppError('Question already bookmarked', 409)
    }

    return prisma.questionBookmark.create({
      data: {
        userId,
        questionId,
        notes,
      },
      include: {
        question: {
          select: {
            id: true,
            text: true,
            type: true,
            tags: true,
            test: { select: { title: true } },
          },
        },
      },
    })
  }

  /**
   * Get user's bookmarked questions.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async getBookmarkedQuestions(userId: string): Promise<any[]> {
    return prisma.questionBookmark.findMany({
      where: { userId },
      include: {
        question: {
          select: {
            id: true,
            text: true,
            type: true,
            tags: true,
            difficulty: true,
            test: { select: { title: true, id: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
  }

  /**
   * Remove a question bookmark.
   */
  async removeBookmark(userId: string, questionId: string): Promise<void> {
    await prisma.questionBookmark.deleteMany({
      where: { userId, questionId },
    })
  }

  /**
   * Get test attempt history with filtering.
   */
  async getAttemptHistory(
    userId: string,
    filters?: {
      testId?: string
      mode?: string
      status?: string
      page?: number
      limit?: number
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ): Promise<any> {
    const rawPage = filters?.page ?? 1
    const rawLimit = filters?.limit ?? 20
    const page = Number.isFinite(rawPage) ? Math.min(100_000, Math.max(1, Math.floor(rawPage))) : 1
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 20
    const skip = (page - 1) * limit

    const where: Prisma.TestResultWhereInput = { userId }
    if (filters?.testId) where.testId = filters.testId
    if (filters?.mode) where.test = { mode: filters.mode as TestMode }
    if (filters?.status) where.status = filters.status as AttemptStatus

    const [attempts, total] = await Promise.all([
      prisma.testResult.findMany({
        where,
        skip,
        take: limit,
        include: {
          test: {
            select: {
              id: true,
              title: true,
              mode: true,
              difficulty: true,
              timeLimit: true,
              passingScore: true,
              isAiGenerated: true,
            },
          },
        },
        orderBy: { completedAt: 'desc' },
      }),
      prisma.testResult.count({ where }),
    ])

    return {
      attempts: attempts.map((a: any) => ({
        id: a.id,
        test_id: a.testId,
        test_title: a.test?.title ?? 'Unknown',
        mode: a.test?.mode ?? 'MOCK',
        difficulty: a.test?.difficulty ?? 'MIXED',
        status: a.status,
        score: a.score,
        total_marks: a.totalPoints,
        percentage: a.percentage,
        passed: a.passed,
        time_taken: a.timeTaken,
        time_limit: a.test?.timeLimit ?? 0,
        attempt_number: a.attemptNumber,
        started_at: a.startedAt,
        completed_at: a.completedAt,
        is_ai_generated: a.test?.isAiGenerated ?? false,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    }
  }

  /**
   * Get timed test remaining time validation.
   */
  async validateTimeRemaining(
    userId: string,
    testId: string
  ): Promise<{
    isValid: boolean
    remainingSeconds: number
    timeLimitSeconds: number
  }> {
    const attempt = await prisma.testResult.findFirst({
      where: { userId, testId, status: 'IN_PROGRESS' },
      include: { test: { select: { timeLimit: true } } },
    })

    if (!attempt) {
      return { isValid: false, remainingSeconds: 0, timeLimitSeconds: 0 }
    }

    const timeLimitSeconds = attempt.test.timeLimit * 60
    const startedAtMs =
      attempt.startedAt instanceof Date
        ? attempt.startedAt.getTime()
        : Date.parse(String(attempt.startedAt))
    const elapsedSeconds = Number.isFinite(startedAtMs)
      ? Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
      : 0
    const remainingSeconds = Math.max(0, timeLimitSeconds - elapsedSeconds)

    return {
      isValid: remainingSeconds > 0,
      remainingSeconds,
      timeLimitSeconds,
    }
  }

  /**
   * Auto-submit test when time expires - pushes jobs to BullMQ for distributed processing.
   */
  async autoSubmitExpiredTests(): Promise<number> {
    // Highly optimized raw query: Calculate expiration in PostgreSQL instead of pulling all rows into Node.js
    const expiredAttempts = await prisma.$queryRaw<
      { id: string; testId: string; userId: string }[]
    >`
      SELECT tr.id, tr."testId", tr."userId"
      FROM "test_results" tr
      INNER JOIN "tests" t ON tr."testId" = t.id
      WHERE tr.status = 'IN_PROGRESS'
        AND t."timeLimit" > 0
        AND tr."startedAt" + (t."timeLimit" * interval '1 minute') < NOW()
    `

    let queuedCount = 0

    if (expiredAttempts.length > 0) {
      // Import dynamically to avoid circular dependencies if any
      const { jobQueueService } = await import('./JobQueueService')

      for (const attempt of expiredAttempts) {
        try {
          await jobQueueService.addTestSubmissionJob({
            attemptId: attempt.id,
            testId: attempt.testId,
            userId: attempt.userId,
          })
          queuedCount++
        } catch (err) {
          // A single failure (e.g. Redis down) must not abort the whole batch.
          logger.error(
            `Failed to queue expired test ${attempt.id} for auto-submission`,
            err instanceof Error ? err : new Error(String(err))
          )
        }
      }
      logger.info(`Queued ${queuedCount} expired tests for auto-submission`)
    }

    return queuedCount
  }

  /**
   * Worker processor function to actually score an auto-submitted test.
   */
  async processExpiredTestSubmission(attemptId: string): Promise<void> {
    const attempt = await prisma.testResult.findUnique({
      where: { id: attemptId },
      include: { test: true },
    })

    // Double check status to avoid double processing

    if (!attempt || isTerminalStatus(attempt.status)) {
      // Already processed or missing — skip silently (idempotent)
      if (attempt) {
        logger.debug(
          `[TestEngine] Skipping expired test processing for attempt ${attemptId}: already ${attempt.status}`
        )
      }
      return
    }

    try {
      if (isAdaptive(attempt.test)) {
        await adaptiveAssessmentEngine.run({
          testId: attempt.testId,
          userId: attempt.userId,
          attemptId,
          finish: true,
        })
        return
      }
      // Use TestScoringService to ensure Analytics + Growth logic executes
      const { testScoringService } = await import('./TestScoringService')
      await testScoringService.scoreAndSubmitTest({
        userId: attempt.userId,
        testId: attempt.testId,
        // Score the saved draft under the attempt lock, avoiding a stale snapshot.
        answers: {},
        timeTaken: attempt.test.timeLimit * 60,
        attemptId: attempt.id,
      })
      logger.info(`Successfully auto-submitted expired test attempt ${attemptId}`)
    } catch (e) {
      logger.error('Failed to trigger post-test analytics for auto-submission', e as Error)
      if (isAdaptive(attempt.test)) throw e
    }
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  private isRetryablePracticeError(error: unknown): boolean {
    if (error instanceof AppError) return false
    const prismaErr = error as { code?: string; meta?: { target?: unknown } } | null
    const code = prismaErr?.code
    if (code && ['P1002', 'P1008', 'P1017', 'P2024', 'P2034'].includes(code)) return true
    // Concurrent first practice answers race on @@unique([userId, testId, attemptNumber]).
    if (code === 'P2002') {
      const targetStr = String(prismaErr?.meta?.target ?? '')
      if (targetStr.includes('attemptNumber') || targetStr.includes('test_results')) return true
    }
    const message = error instanceof Error ? error.message : String(error)
    return ['P1002', 'P1008', 'P1017', 'P2024', 'P2034', 'deadlock', 'write conflict'].some(token =>
      message.includes(token)
    )
  }

  private shuffleArray<T>(array: T[]): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1)
      ;[array[i], array[j]] = [array[j], array[i]] // eslint-disable-line security/detect-object-injection
    }
    return array
  }
}

export const testEngineService = new TestEngineService()
