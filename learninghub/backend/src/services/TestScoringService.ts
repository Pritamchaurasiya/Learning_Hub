import { recordGradeTasks } from './gradeTasks'
import { wakeGradingJob } from '../jobs/gradingJob'
import {
  compilePaper,
  numericalMatch,
  scoreSummary,
  PENDING_GRADE,
  gradingStatus,
  gradeableFeedback,
} from './assessmentPolicy'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'
import { AttemptStatus, type Prisma } from '@prisma/client'
import { AppError } from '../middleware/errorHandler'
import {
  lockAttempt,
  writeAttemptAnswers,
  DraftConflict,
  draftSnapshot,
  matchesSnapshot,
} from './attemptPersistence'
import { normalizeAnswerIds, answersMatch, countQuestionResults } from '../utils/testsHelper'
import { assertValidTransition } from '../utils/attemptStateMachine'
import { finalizeAssessment, invalidateProgress } from './assessmentProgress'
import { growthEngineService } from './GrowthEngineService'
import { jobQueueService } from './JobQueueService'
import { conductorClient } from './ml/ConductorClient'
import { webSocketService } from './WebSocketService'
import { IRTScoringEngine } from './IRTScoringEngine'
import { testSubmissionsTotal, testScoreHistogram } from '../utils/metrics'

export class TestScoringService {
  /**
   * Evaluates and scores a completed test attempt, updating analytics and returning the result.
   */
  async scoreAndSubmitTest({
    userId,
    testId,
    answers: submitted,
    draftRevision,
    offlineId,
    requireStarted = false,
    telemetry,
    timeTaken,
    attemptId,
    confidences,
    timesSpent,
  }: {
    userId: string
    testId: string
    answers: Record<string, string | string[]>
    draftRevision?: number
    offlineId?: string
    requireStarted?: boolean
    telemetry?: Prisma.InputJsonObject
    timeTaken?: number
    attemptId?: string
    confidences?: Record<string, string>
    timesSpent?: Record<string, number>
  }) {
    const test = await prisma.test.findUnique({
      where: { id: testId, isPublished: true, deletedAt: null },
      select: {
        id: true,
        title: true,
        mode: true,
        difficulty: true,
        passingScore: true,
        timeLimit: true,
        maxAttempts: true,
        negativeMarks: true,
        markingScheme: true,
        sections: { select: { id: true, maxQuestionsToAttempt: true } },
        questions: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            sectionId: true,
            text: true,
            type: true,
            explanation: true,
            tags: true,
            difficulty: true,
            points: true,
            options: {
              select: { id: true, text: true, isCorrect: true },
              orderBy: [{ order: 'asc' }, { id: 'asc' }],
            },
          },
        },
      },
    })

    if (!test || test.mode === 'ADAPTIVE' || test.difficulty === 'ADAPTIVE')
      throw new Error('Test not found')

    const { totalPoints, caps } = compilePaper(test.questions, test.sections)
    const scheme = test.markingScheme
    const isGateExam =
      scheme && typeof scheme === 'object' && !Array.isArray(scheme) && scheme.examType === 'GATE'
    const byId = new Map(test.questions.map(q => [q.id, q]))

    // Relational reads of the saved draft happen only after acquiring its lock.
    const result = await prisma.$transaction(async tx => {
      if (offlineId) {
        if (test.mode === 'CONTEST') throw new Error('Test not found')
        // Offline attempts have no row at issuance. Serialize initial sync and its retries.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
      }
      const id = await lockAttempt(tx, userId, testId, offlineId ?? attemptId)
      const existingResult = id
        ? await tx.testResult.findUnique({
            where: { id },
            include: {
              attemptAnswers: {
                select: {
                  questionId: true,
                  selectedOptions: true,
                  textAnswer: true,
                  isCorrect: true,
                  marksObtained: true,
                  timeSpent: true,
                  confidence: true,
                  aiFeedback: true,
                },
              },
            },
          })
        : null
      if (!existingResult && (attemptId || requireStarted)) throw new Error('Attempt not found')

      if (existingResult && existingResult.status !== 'IN_PROGRESS') {
        if (existingResult.status === 'ABANDONED') throw new Error('Attempt not found')
        const saved = new Map(existingResult.attemptAnswers.map(row => [row.questionId, row]))
        const questionResults = test.questions.map(q => {
          const row = saved.get(q.id)
          const optionText = new Map(q.options.map(o => [o.id, o.text]))
          return {
            question_id: q.id,
            question_text: q.text,
            question_type: q.type,
            max_marks: q.points,
            grading_status: gradingStatus(row?.isCorrect ?? null, row?.aiFeedback),
            ai_feedback: q.type === 'SUBJECTIVE' ? row?.aiFeedback : undefined,
            selected_options: (row?.selectedOptions ?? []).map(id => ({
              id,
              text: optionText.get(id) ?? id,
            })),
            options: q.options.map(({ id, text }) => ({ id, text })),
            text_answer: row?.textAnswer ?? undefined,
            correct_options: q.options
              .filter(o => o.isCorrect)
              .map(({ id, text }) => ({ id, text })),
            is_correct: row?.isCorrect ?? null,
            marks_obtained: row?.marksObtained ?? 0,
            explanation: row?.aiFeedback ?? q.explanation,
            time_spent: row?.timeSpent ?? 0,
            is_flagged: false,
            confidence: row?.confidence ?? undefined,
            topic: q.tags?.[0] ?? 'General',
            is_pending:
              q.type === 'SUBJECTIVE' &&
              row?.isCorrect === null &&
              gradeableFeedback.includes(row.aiFeedback ?? ''),
          }
        })
        return {
          isDuplicate: true,
          result: existingResult,
          questionResults,
          ...countQuestionResults(questionResults),
        }
      }

      // Preserve duplicate-submit idempotency: completed attempts return their saved
      // result above, without validating or mutating a retried request payload.
      const assertKnownQuestionIds = (field: string, values?: Record<string, unknown>) => {
        const unknownIds = Object.keys(values ?? {}).filter(questionId => !byId.has(questionId))
        if (unknownIds.length > 0) {
          const preview = unknownIds.slice(0, 5).join(', ')
          throw new AppError(
            `${field} contains question IDs outside this test: ${preview}.`,
            400
          )
        }
      }
      assertKnownQuestionIds('Answers', submitted)
      assertKnownQuestionIds('Confidences', confidences)
      assertKnownQuestionIds('Timing metadata', timesSpent)

      const timeLimitSeconds = test.timeLimit * 60
      const actualTimeTaken = existingResult?.startedAt
        ? Math.max(0, Math.floor((Date.now() - existingResult.startedAt.getTime()) / 1000))
        : Math.max(0, Math.floor(timeTaken ?? 0))
      if (
        existingResult &&
        draftRevision !== undefined &&
        existingResult.draftRevision !== draftRevision
      ) {
        const snapshot = draftSnapshot(
          existingResult.id,
          existingResult.draftRevision,
          existingResult.attemptAnswers
        )
        if (!matchesSnapshot(submitted, snapshot.answers)) throw new DraftConflict(snapshot)
      }
      const answers = new Map(Object.entries(submitted))
      for (const row of existingResult?.attemptAnswers ?? []) {
        // [] and an empty string are deliberate clears, not missing keys.
        if (!answers.has(row.questionId)) {
          answers.set(row.questionId, row.textAnswer ?? row.selectedOptions)
        }
      }

      for (const [questionId, answer] of answers) {
        // Stale persisted rows for removed questions are excluded from the current paper.
        const question = byId.get(questionId)
        if (!question) continue
        const questionType = String(question.type).toUpperCase()
        if (
          questionType !== 'MCQ' &&
          questionType !== 'MSQ' &&
          questionType !== 'MULTIPLE_SELECT'
        ) {
          continue
        }

        const selectedIds = normalizeAnswerIds(answer)
        if (selectedIds.length === 0) continue
        const validOptionIds = new Set(question.options.map(option => option.id))
        const invalidOptionIds = selectedIds.filter(optionId => !validOptionIds.has(optionId))
        if (invalidOptionIds.length > 0) {
          throw new AppError(
            `Answer option IDs do not belong to question "${questionId}".`,
            400
          )
        }
        if (questionType === 'MCQ' && selectedIds.length !== 1) {
          throw new AppError(
            `Single-choice question "${questionId}" accepts exactly one option.`,
            400
          )
        }
      }

      const isOverTime = timeLimitSeconds > 0 && actualTimeTaken > timeLimitSeconds
      if (test.mode !== 'PRACTICE' && timeLimitSeconds > 60 && actualTimeTaken < 5) {
        throw new AppError('SUSPICIOUS_FAST_SUBMISSION', 400)
      }
      const finalStatus: AttemptStatus = isOverTime ? 'TIMEOUT' : 'COMPLETED'
      if (existingResult)
        assertValidTransition(existingResult.id, existingResult.status, finalStatus)

      let rawScore = 0
      const remaining = new Map(caps)
      const pending: typeof test.questions = []
      const questionResults = test.questions.map(q => {
        const correctOptions = q.options.filter(o => o.isCorrect)
        const optionText = new Map(q.options.map(o => [o.id, o.text]))
        const userAnswerId = answers.get(q.id)
        const submittedIds = normalizeAnswerIds(userAnswerId)
        const hasAnswer = submittedIds.length > 0
        const slots = q.sectionId ? remaining.get(q.sectionId) : undefined
        const isExceededSectionCap = hasAnswer && slots === 0
        if (hasAnswer && q.sectionId && slots !== undefined && slots > 0) {
          remaining.set(q.sectionId, slots - 1)
        }
        const qTypeUpper = String(q.type).toUpperCase()
        const isZeroNegative =
          isGateExam &&
          (qTypeUpper === 'MSQ' || qTypeUpper === 'MULTIPLE_SELECT' || qTypeUpper === 'NUMERICAL')
        const currentNegativePenalty = isZeroNegative ? 0 : Math.abs(test.negativeMarks ?? 0)

        let isCorrect: boolean | null = false
        let marksObtained = 0
        let aiFeedback = undefined
        let isPendingSubjective = false

        if (hasAnswer) {
          if (qTypeUpper === 'SUBJECTIVE') {
            marksObtained = 0
            isCorrect = null // Will be updated by async worker - use null to indicate "pending"
            aiFeedback = PENDING_GRADE
            isPendingSubjective = true
          } else if (qTypeUpper === 'NUMERICAL') {
            isCorrect = numericalMatch(submittedIds, correctOptions[0]?.text, q.explanation)
            marksObtained = isCorrect ? q.points : -currentNegativePenalty
          } else if (qTypeUpper === 'SHORT_ANSWER' || qTypeUpper === 'FILL_BLANK') {
            // Normalized text match
            const rawUserStr = (
              Array.isArray(userAnswerId) ? userAnswerId[0] : String(userAnswerId ?? '')
            )
              .trim()
              .toLowerCase()
            const correctTexts = correctOptions.map(o => o.text.trim().toLowerCase())
            isCorrect = correctTexts.some(ct => ct === rawUserStr)
            marksObtained = isCorrect ? q.points : -currentNegativePenalty
          } else if (qTypeUpper === 'TRUE_FALSE') {
            if (correctOptions.length > 0) {
              const userOpt = submittedIds[0]
              const correctOpt = correctOptions[0].id
              const correctText = correctOptions[0].text.trim().toLowerCase()
              const userText = (
                Array.isArray(userAnswerId) ? userAnswerId[0] : String(userAnswerId ?? '')
              )
                .trim()
                .toLowerCase()
              isCorrect =
                submittedIds.length === 1 && (userOpt === correctOpt || userText === correctText)
              marksObtained = isCorrect ? q.points : -currentNegativePenalty
            }
          } else if (correctOptions.length > 0) {
            if (qTypeUpper === 'MSQ' || qTypeUpper === 'MULTIPLE_SELECT') {
              isCorrect = answersMatch(
                submittedIds,
                correctOptions.map(o => o.id)
              )
            } else {
              isCorrect = submittedIds.length === 1 && submittedIds[0] === correctOptions[0].id
            }
            marksObtained = isCorrect ? q.points : -currentNegativePenalty
          }
        }

        if (isExceededSectionCap && q.sectionId) {
          marksObtained = 0
          isCorrect = null
          aiFeedback = `Exceeded section attempt limit of ${caps.get(q.sectionId)} questions. Response not counted.`
          isPendingSubjective = false
        }
        if (isPendingSubjective) pending.push(q)
        rawScore += marksObtained

        const qConfidence = confidences ? confidences[q.id] : undefined
        const confidenceEnum = qConfidence
          ? (qConfidence.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH')
          : 'MEDIUM'
        const cbmMultiplier = hasAnswer
          ? IRTScoringEngine.calculateCBMMultiplier(isCorrect ?? false, confidenceEnum)
          : 1.0
        const qTimeSpent =
          timesSpent && typeof timesSpent[q.id] === 'number' ? Math.max(0, timesSpent[q.id]) : 0

        return {
          question_id: q.id,
          question_text: q.text,
          question_type: q.type,
          max_marks: q.points,
          grading_status: gradingStatus(isCorrect, aiFeedback),
          selected_options: submittedIds.map(id => ({
            id,
            text: optionText.get(id) ?? id,
          })),
          options: q.options.map(({ id, text }: { id: string; text: string }) => ({ id, text })),
          text_answer: q.type === 'SUBJECTIVE' ? String(userAnswerId ?? '') : undefined,
          correct_options: correctOptions.map(o => ({ id: o.id, text: o.text })),
          is_correct: isCorrect === null ? null : isCorrect === true,
          marks_obtained: marksObtained,
          cbm_multiplier: cbmMultiplier,
          explanation: aiFeedback ?? q.explanation,
          time_spent: qTimeSpent,
          is_flagged: false,
          confidence: qConfidence,
          topic: q.tags?.[0] ?? 'General',
          is_pending: isPendingSubjective, // New field to indicate subjective question awaiting AI grading
        }
      })

      const submissionData = {
        ...scoreSummary(rawScore, totalPoints, test.passingScore, isOverTime),
        totalPoints,
        timeTaken: actualTimeTaken,
        completedAt: new Date(),
        telemetry,
        status: finalStatus,
      }

      let resultRecord
      if (existingResult) {
        resultRecord = await tx.testResult.update({
          where: { id: existingResult.id },
          data: submissionData,
        })
      } else {
        const maxAttempt = await tx.testResult.findFirst({
          where: { userId, testId },
          orderBy: { attemptNumber: 'desc' },
          select: { attemptNumber: true },
        })
        const currentAttemptNumber = maxAttempt?.attemptNumber ?? 0
        const maxAttempts = test.maxAttempts ?? parseInt(process.env.MAX_TEST_ATTEMPTS ?? '3', 10)
        if (currentAttemptNumber >= maxAttempts) {
          // No in-progress attempt exists and the user has exhausted their attempts.
          // Refuse to silently create a new attempt, which would bypass the limit enforced in startTest.
          throw new Error('MAX_ATTEMPTS_REACHED')
        }
        resultRecord = await tx.testResult.create({
          data: {
            id: offlineId,
            userId,
            testId,
            ...submissionData,
            attemptNumber: currentAttemptNumber + 1,
          },
        })
      }

      await writeAttemptAnswers(
        tx,
        resultRecord.id,
        questionResults.map(qr => ({
          questionId: qr.question_id,
          selectedOptions: qr.selected_options.map(o => o.id),
          textAnswer: qr.text_answer ?? null,
          isCorrect: qr.is_correct,
          marksObtained: qr.marks_obtained,
          timeSpent: Math.floor(qr.time_spent),
          aiFeedback: qr.explanation,
          confidence: qr.confidence,
        }))
      )
      await recordGradeTasks(tx, resultRecord.id, test.passingScore, pending)
      if (!pending.length) await finalizeAssessment(tx, userId, resultRecord.id, submissionData)
      return {
        isDuplicate: false,
        result: resultRecord,
        ...countQuestionResults(questionResults),
        questionResults,
      }
    })

    const { questionResults } = result
    const {
      passed,
      timeTaken: actualTimeTaken,
      score,
      percentage,
      status: finalStatus,
    } = result.result
    const newResult = result.isDuplicate ? undefined : result.result
    if (newResult) {
      // Durable tasks are already committed. A restart or missing wake-up is safe.
      if (questionResults.some(q => q.is_pending)) wakeGradingJob()
      else void invalidateProgress(userId)

      // Fire-and-forget growth triggers via background job queues
      this.handlePostTestEvents(userId, byId, newResult.id, questionResults, actualTimeTaken).catch(
        e => {
          logger.error(
            '[TestScoringService] Post-test job queue dispatch failed',
            e instanceof Error ? e : new Error(String(e))
          )
        }
      )

      // Record Prometheus domain metrics
      try {
        testSubmissionsTotal.inc({ status: finalStatus, passed: String(passed) })
        testScoreHistogram.observe(percentage)
      } catch (metricsErr) {
        logger.debug('[TestScoringService] Failed to record Prometheus metric', {
          error: metricsErr,
        })
      }

      // Notify client in real-time that their test expired
      if (finalStatus === 'TIMEOUT') {
        try {
          webSocketService.notifyUser(userId, 'test_timeout', {
            testId,
            attemptId: newResult.id,
            score,
            percentage,
          })
        } catch (err) {
          logger.error('[TestScoringService] Failed to notify timeout', err as Error)
        }
      }
    }

    return { ...result, test }
  }

  private async handlePostTestEvents(
    userId: string,
    byId: ReadonlyMap<string, { tags: string[]; difficulty?: number }>,
    testResultId: string,
    questionResults: Array<{
      question_id: string
      is_correct?: boolean | null
      time_spent?: number
    }>,
    timeTakenSeconds: number
  ) {
    // Check if it's their first test
    const userStats = await prisma.testResult.count({ where: { userId } })
    if (userStats === 1) {
      await jobQueueService.addGrowthJob({ userId, action: 'first_test' })
    }

    // Base test completed XP
    await jobQueueService.addGrowthJob({ userId, action: 'test_completed' })

    // Daily goal
    const timeTakenMinutes = Math.round(timeTakenSeconds / 60)
    if (timeTakenMinutes > 0) {
      await this.retryAsync(
        () => growthEngineService.updateDailyGoal(userId, timeTakenMinutes),
        'updateDailyGoal',
        userId
      )
    }

    // Streaks and Achievements — critical for user retention, must not silently fail
    await this.retryAsync(
      () => growthEngineService.checkAndUpdateStreak(userId),
      'checkAndUpdateStreak',
      userId
    )
    await this.retryAsync(
      () => growthEngineService.checkAchievements(userId),
      'checkAchievements',
      userId
    )

    // Anomaly detection via Conductor ML
    try {
      const timeVarianceData = questionResults.map(qr => ({
        questionId: qr.question_id,
        timeSpentSeconds: qr.time_spent ?? 0,
        difficulty: byId.get(qr.question_id)?.difficulty ?? 0.5,
      }))
      const anomaly = await conductorClient.detectTestAnomaly(testResultId, timeVarianceData)
      if (anomaly && anomaly.isSuspicious) {
        logger.warn(
          `[Anomaly] Test result ${testResultId} flagged as suspicious. Confidence: ${anomaly.confidence}`
        )
        // If we had a schema column, we'd mark it: await prisma.testResult.update({ where: { id: testResultId }, data: { isFlagged: true }})
      }
    } catch (e) {
      logger.error(
        '[TestScoringService] Anomaly detection failed',
        e instanceof Error ? e : new Error(String(e))
      )
    }
  }

  /**
   * Retry an async operation up to 3 times with exponential backoff.
   * Logs structured errors on each failure for observability.
   */
  private async retryAsync(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fn: () => Promise<any>,
    operationName: string,
    userId: string,
    maxRetries = 3
  ): Promise<void> {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await fn()
        return
      } catch (error) {
        logger.error(
          `[TestScoringService] ${operationName} failed for user ${userId} (attempt ${attempt}/${maxRetries})`,
          error instanceof Error ? error : new Error(String(error))
        )
        if (attempt < maxRetries) {
          await new Promise(res => setTimeout(res, 500 * Math.pow(2, attempt)))
        }
      }
    }
  }
}

export const testScoringService = new TestScoringService()
