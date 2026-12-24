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
import logger from '../utils/logger'
import { isTerminalStatus } from '../utils/attemptStateMachine'
import { topicPerformanceService } from './TopicPerformanceService'
import { growthEngineService } from './GrowthEngineService'
import { adaptiveTestEngine } from '../engines/test/AdaptiveTestEngine'
import { answersMatch, extractNumericalValue } from '../utils/testsHelper'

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
        options: true,
        topic: { select: { name: true } },
        test: { select: { id: true, mode: true, timeLimit: true } },
      },
    })

    if (!question) {
      throw new Error('Question not found')
    }

    if (question.test.mode !== 'PRACTICE' && question.test.mode !== 'ADAPTIVE') {
      throw new Error('Practice mode is only available for practice tests')
    }

    const correctOptions = question.options.filter((o: { isCorrect: boolean }) => o.isCorrect)
    const correctOption = correctOptions[0]
    const submittedIds = req.selectedOptionId
      ? Array.isArray(req.selectedOptionId)
        ? req.selectedOptionId
        : [req.selectedOptionId]
      : []

    const qTypeUpper = String(question.type || 'MCQ').toUpperCase()
    let isCorrect = false

    if (qTypeUpper === 'NUMERICAL') {
      const rawUserStr = Array.isArray(req.selectedOptionId)
        ? req.selectedOptionId[0]
        : String(req.textAnswer ?? req.selectedOptionId ?? '').trim()
      const userNum = extractNumericalValue(rawUserStr)
      let targetNum: number | null = null
      const correctOptText = correctOption?.text
      if (correctOptText !== undefined && correctOptText !== null) {
        targetNum = extractNumericalValue(correctOptText)
      } else if (question.explanation) {
        targetNum = extractNumericalValue(question.explanation)
      }
      if (userNum !== null && targetNum !== null && !isNaN(userNum) && !isNaN(targetNum)) {
        const tolerance = Math.max(0.001, Math.abs(targetNum) * 0.01)
        isCorrect = Math.abs(userNum - targetNum) <= tolerance
      }
    } else if (qTypeUpper === 'SHORT_ANSWER' || qTypeUpper === 'FILL_BLANK') {
      const rawUserStr = (
        req.textAnswer ??
        (Array.isArray(req.selectedOptionId) ? req.selectedOptionId[0] : req.selectedOptionId) ??
        ''
      )
        .trim()
        .toLowerCase()
      const correctTexts = correctOptions.map((o: any) => o.text.trim().toLowerCase())
      isCorrect = correctTexts.some((ct: string) => ct === rawUserStr)
    } else if (qTypeUpper === 'MSQ' || qTypeUpper === 'MULTIPLE_SELECT') {
      isCorrect = answersMatch(
        submittedIds,
        correctOptions.map((o: any) => o.id)
      )
    } else {
      isCorrect = correctOptions.length > 0 && submittedIds[0] === correctOption?.id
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
          const topicKey = question.topic?.name || question.tags?.[0] || 'General'
          await topicPerformanceService.updateForSingleAnswer(req.userId, topicKey, isCorrect)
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
        if (currentTry >= maxRetries) {
          logger.error(
            `[TestEngineService] submitPracticeAnswer failed after ${maxRetries} tries`,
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
        test: { select: { id: true, mode: true } },
      },
    })

    if (!question) {
      throw new Error('Question not found')
    }

    const level = (req.hintLevel || 1) as 1 | 2 | 3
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
      throw new Error('Test not found')
    }

    // For practice mode, shuffle questions. For adaptive mode, sort by IRT Fisher Information.
    let questions = test.questions
    if (test.mode === 'PRACTICE') {
      questions = this.shuffleArray([...test.questions])
    } else if (test.mode === 'ADAPTIVE') {
      const theta = await adaptiveTestEngine.estimateUserAbility(
        _userId,
        test.questions[0]?.topicId
      )
      questions = adaptiveTestEngine.sortQuestionsByInformation([...test.questions], theta)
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
    answeredQuestionIds: string[]
  ): Promise<any | null> {
    const test = await prisma.test.findUnique({
      where: { id: testId, isPublished: true, deletedAt: null },
      include: {
        questions: {
          where:
            answeredQuestionIds.length > 0 ? { id: { notIn: answeredQuestionIds } } : undefined,
          include: {
            options: {
              orderBy: { order: 'asc' },
              select: { id: true, text: true, order: true },
            },
          },
        },
      },
    })

    if (!test || test.questions.length === 0) {
      return null
    }

    const theta = await adaptiveTestEngine.estimateUserAbility(userId, test.questions[0]?.topicId)
    const sorted = adaptiveTestEngine.sortQuestionsByInformation(test.questions, theta)
    const bestQ = sorted[0] as any

    if (!bestQ) return null

    return {
      id: bestQ.id,
      text: bestQ.text,
      type: bestQ.type,
      difficulty: bestQ.difficulty,
      bloom_level: bestQ.bloomLevel,
      points: bestQ.points,
      order: bestQ.order,
      options: bestQ.options.map((o: any) => ({
        id: o.id,
        text: o.text,
        order: o.order,
      })),
    }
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

    // Performance by difficulty
    const byDifficulty: Record<string, { total: number; passed: number; avgScore: number }> = {}
    for (const r of results) {
      const diff = r.test.difficulty
      if (!byDifficulty[diff]) byDifficulty[diff] = { total: 0, passed: 0, avgScore: 0 } // eslint-disable-line security/detect-object-injection
      byDifficulty[diff].total++ // eslint-disable-line security/detect-object-injection
      if (r.passed) byDifficulty[diff].passed++ // eslint-disable-line security/detect-object-injection
    }
    for (const key of Object.keys(byDifficulty)) {
      const items = results.filter(
        (r: { test: { difficulty: string } }) => r.test.difficulty === key
      )
      // eslint-disable-next-line security/detect-object-injection
      byDifficulty[key].avgScore = Math.round(
        items.reduce((s: number, r: { percentage: number }) => s + r.percentage, 0) / items.length
      )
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
      by_difficulty: byDifficulty,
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
      throw new Error('Question already bookmarked')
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
    const page = filters?.page ?? 1
    const limit = Math.min(filters?.limit ?? 20, 100)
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
      const answers = await this.getExistingAnswers(attempt.id)

      // Use TestScoringService to ensure Analytics + Growth logic executes
      const { testScoringService } = await import('./TestScoringService')
      await testScoringService.scoreAndSubmitTest({
        userId: attempt.userId,
        testId: attempt.testId,
        answers,
        timeTaken: attempt.test.timeLimit * 60,
        attemptId: attempt.id,
      })
      logger.info(`Successfully auto-submitted expired test attempt ${attemptId}`)
    } catch (e) {
      logger.error('Failed to trigger post-test analytics for auto-submission', e as Error)
    }
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  private async getExistingAnswers(attemptId: string): Promise<Record<string, string | string[]>> {
    // Scope answers to the specific attempt (testResultId) rather than the latest
    // IN_PROGRESS result for the user+test. Otherwise an auto-submitted expired
    // attempt could be scored using answers saved to a different concurrent attempt.
    const answers = await prisma.testAttemptAnswer.findMany({
      where: { testResultId: attemptId },
      select: { questionId: true, textAnswer: true, selectedOptions: true },
    })

    const result: Record<string, string | string[]> = {}
    for (const a of answers) {
      result[a.questionId] =
        a.textAnswer ?? (a.selectedOptions.length === 1 ? a.selectedOptions[0] : a.selectedOptions)
    }
    return result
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
