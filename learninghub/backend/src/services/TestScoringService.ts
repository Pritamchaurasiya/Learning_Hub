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
import { QuestionResult } from './TopicPerformanceService'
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
      include: {
        sections: true,
        questions: {
          include: { options: true },
          orderBy: { order: 'asc' },
        },
      },
    })

    if (!test) throw new Error('Test not found')

    // Load the draft only after acquiring the lock. A concurrent submit or autosave
    // must see the same attempt state as the write that follows.
    const result = await prisma.$transaction(async tx => {
      if (offlineId) {
        if (test.mode === 'CONTEST' || test.mode === 'ADAPTIVE') throw new Error('Test not found')
        // Offline attempts have no row at issuance. Serialize initial sync and its retries.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
      }
      const id = await lockAttempt(tx, userId, testId, offlineId ?? attemptId)
      const existingResult = id
        ? await tx.testResult.findUnique({
            where: { id },
            include: { attemptAnswers: true },
          })
        : null
      if (!existingResult && (attemptId || requireStarted)) throw new Error('Attempt not found')

      if (existingResult && existingResult.status !== 'IN_PROGRESS') {
        if (existingResult.status === 'ABANDONED') throw new Error('Attempt not found')
        const saved = new Map(existingResult.attemptAnswers.map(row => [row.questionId, row]))
        const questionResults = test.questions.map(q => {
          const row = saved.get(q.id)
          return {
            question_id: q.id,
            question_text: q.text,
            question_type: q.type,
            selected_options: (row?.selectedOptions ?? []).map(id => ({
              id,
              text: q.options.find(o => o.id === id)?.text ?? id,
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
            is_pending: q.type === 'SUBJECTIVE' && row?.isCorrect === null,
          }
        })
        return {
          isDuplicate: true,
          result: existingResult,
          questionResults,
          ...countQuestionResults(questionResults),
        }
      }

      const timeLimitSeconds = test.timeLimit * 60
      const actualTimeTaken = existingResult?.startedAt
        ? Math.max(0, Math.floor((Date.now() - existingResult.startedAt.getTime()) / 1000))
        : Math.max(0, Math.floor(timeTaken ?? 0))
      // Apply the same network grace as autosave. Offline bundles have their own validation.
      const sealed =
        existingResult?.startedAt &&
        test.mode !== 'PRACTICE' &&
        timeLimitSeconds > 0 &&
        actualTimeTaken > timeLimitSeconds + 60
      if (
        !sealed &&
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
      const answers: Record<string, string | string[]> = sealed ? {} : { ...submitted }
      for (const row of existingResult?.attemptAnswers ?? []) {
        // [] and an empty string are deliberate clears, not missing keys.
        if (!Object.prototype.hasOwnProperty.call(answers, row.questionId)) {
          answers[row.questionId] = row.textAnswer ?? row.selectedOptions
        }
      }

      const isOverTime = timeLimitSeconds > 0 && actualTimeTaken > timeLimitSeconds
      if (test.mode !== 'PRACTICE' && timeLimitSeconds > 60 && actualTimeTaken < 5) {
        throw new AppError('SUSPICIOUS_FAST_SUBMISSION', 400)
      }
      const finalStatus: AttemptStatus = isOverTime ? 'TIMEOUT' : 'COMPLETED'
      if (existingResult)
        assertValidTransition(existingResult.id, existingResult.status, finalStatus)

      let score = 0
      let correctCount = 0
      let incorrectCount = 0

      const sectionAnsweredCounts: Record<string, number> = {}
      const sectionAttemptCaps: Record<string, number> = {}
      if (test.sections) {
        for (const sec of test.sections) {
          if (sec.maxQuestionsToAttempt && sec.maxQuestionsToAttempt > 0) {
            sectionAttemptCaps[sec.id] = sec.maxQuestionsToAttempt
            sectionAnsweredCounts[sec.id] = 0
          }
        }
      }

      const questionResults = test.questions.map((q: any) => {
        const correctOptions = q.options.filter((o: any) => o.isCorrect)
        const userAnswerId = answers[q.id]
        const submittedIds = normalizeAnswerIds(userAnswerId)
        const hasAnswer =
          submittedIds.length > 0 ||
          (typeof userAnswerId === 'string' && userAnswerId.trim().length > 0)

        let isExceededSectionCap = false
        if (hasAnswer && q.sectionId && sectionAttemptCaps[q.sectionId] !== undefined) {
          sectionAnsweredCounts[q.sectionId] = (sectionAnsweredCounts[q.sectionId] || 0) + 1
          if (sectionAnsweredCounts[q.sectionId] > sectionAttemptCaps[q.sectionId]) {
            isExceededSectionCap = true
          }
        }

        const isGateExam =
          (test as any).markingScheme && ((test as any).markingScheme as any).examType === 'GATE'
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
          const qTypeUpper = (q.type || 'MCQ').toUpperCase()
          if (qTypeUpper === 'SUBJECTIVE') {
            // Instead of blocking to grade here, we mark as pending and dispatch an AI job later if available
            marksObtained = 0
            isCorrect = null // Will be updated by async worker - use null to indicate "pending"
            aiFeedback = 'Grading in progress by AI worker...'
            isPendingSubjective = true
          } else if (qTypeUpper === 'NUMERICAL') {
            // Numerical answer comparison with 1% tolerance
            const rawUserStr = Array.isArray(userAnswerId)
              ? userAnswerId[0]
              : String(userAnswerId ?? '').trim()
            const userNum = Number(rawUserStr)
            const targetStr = correctOptions[0]?.text ?? q.explanation ?? ''
            const targetNum = parseFloat(targetStr.replace(/[^0-9.-]/g, ''))

            if (Number.isFinite(userNum) && Number.isFinite(targetNum)) {
              const tolerance = Math.max(0.001, Math.abs(targetNum) * 0.01)
              isCorrect = Math.abs(userNum - targetNum) <= tolerance
            } else {
              isCorrect = false
            }
            marksObtained = isCorrect ? q.points : -currentNegativePenalty
          } else if (qTypeUpper === 'SHORT_ANSWER' || qTypeUpper === 'FILL_BLANK') {
            // Normalized text match
            const rawUserStr = (
              Array.isArray(userAnswerId) ? userAnswerId[0] : String(userAnswerId ?? '')
            )
              .trim()
              .toLowerCase()
            const correctTexts = correctOptions.map((o: any) => o.text.trim().toLowerCase())
            isCorrect = correctTexts.some((ct: string) => ct === rawUserStr)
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
                correctOptions.map((o: any) => o.id)
              )
            } else {
              isCorrect = submittedIds.length === 1 && submittedIds[0] === correctOptions[0].id
            }
            marksObtained = isCorrect ? q.points : -currentNegativePenalty
          }
        }

        if (isExceededSectionCap) {
          marksObtained = 0
          isCorrect = null
          aiFeedback = `Exceeded section attempt limit of ${sectionAttemptCaps[q.sectionId!]} questions. Response not counted.`
        }

        if (isExceededSectionCap) {
          isPendingSubjective = false
        } else if (q.type !== 'SUBJECTIVE') {
          score += marksObtained
          if (isCorrect) {
            correctCount++
          } else if (hasAnswer) {
            incorrectCount++
          }
        } else if (hasAnswer && !isPendingSubjective) {
          // Only count if already graded (not pending)
          score += marksObtained
          if (isCorrect) correctCount++
          else incorrectCount++
        }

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
          selected_options: submittedIds.map(id => ({
            id,
            text: q.options.find((o: { id: string }) => o.id === id)?.text ?? id,
          })),
          options: q.options.map(({ id, text }: { id: string; text: string }) => ({ id, text })),
          text_answer: q.type === 'SUBJECTIVE' ? String(userAnswerId ?? '') : undefined,
          correct_options: correctOptions.map((o: any) => ({ id: o.id, text: o.text })),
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

      if (isOverTime) score = Math.floor(score * 0.75)
      score = Math.max(0, score)

      let totalPossibleScore = 0
      if (test.sections && test.sections.length > 0) {
        for (const sec of test.sections) {
          const secQuestions = test.questions.filter((q: any) => q.sectionId === sec.id)
          if (sec.maxQuestionsToAttempt && sec.maxQuestionsToAttempt < secQuestions.length) {
            const sortedPts = secQuestions
              .map((q: any) => q.points)
              .sort((a: number, b: number) => b - a)
            totalPossibleScore += sortedPts
              .slice(0, sec.maxQuestionsToAttempt)
              .reduce((a: number, b: number) => a + b, 0)
          } else {
            totalPossibleScore += secQuestions.reduce((acc: number, q: any) => acc + q.points, 0)
          }
        }
        const unsectioned = test.questions.filter((q: any) => !q.sectionId)
        totalPossibleScore += unsectioned.reduce((acc: number, q: any) => acc + q.points, 0)
      } else {
        totalPossibleScore = test.questions.reduce((acc: number, q: any) => acc + q.points, 0)
      }

      if (!(test as any).isPYQ && test.mode !== 'PYQ') {
        score = Math.max(0, score)
      }
      const percentage = totalPossibleScore > 0 ? (score / totalPossibleScore) * 100 : 0
      const passed = percentage >= test.passingScore

      const submissionData = {
        score,
        totalPoints: totalPossibleScore,
        percentage,
        passed,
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
          textAnswer:
            qr.question_type === 'SUBJECTIVE' ? String(answers[qr.question_id] ?? '') : null,
          isCorrect: qr.is_correct,
          marksObtained: qr.marks_obtained,
          timeSpent: Math.floor(qr.time_spent),
          aiFeedback: qr.explanation,
          confidence: qr.confidence,
        }))
      )
      return {
        isDuplicate: false,
        gradedSavedDraft: Boolean(sealed),
        result: resultRecord,
        correctCount,
        incorrectCount,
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
      // Dispatch background jobs for Subjective questions now that the database transaction is fully committed

      for (const qr of questionResults) {
        if (qr.is_pending) {
          const answerText = qr.selected_options[0]?.id ?? ''
          await jobQueueService
            .addAIJob({
              userId,
              operation: 'GRADE_SUBJECTIVE',
              params: {
                testResultId: newResult.id,
                questionId: qr.question_id,
                questionText: qr.question_text,
                answerText,
                points: test.questions.find((q: any) => q.id === qr.question_id)?.points ?? 0,
                testId,
              },
            })
            .catch(e => {
              logger.error('[TestScoringService] Failed to dispatch AI grading job', e as Error)
            })
        }
      }

      // Fire-and-forget analytics and growth triggers via background job queues
      this.handlePostTestEvents(
        userId,
        test,
        newResult.id,
        questionResults,
        passed,
        actualTimeTaken,
        score
      ).catch(e => {
        logger.error(
          '[TestScoringService] Post-test job queue dispatch failed',
          e instanceof Error ? e : new Error(String(e))
        )
      })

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
    test: {
      id: string
      subjectId?: string | null
      questions: Array<{ id: string; tags: string[]; points: number; difficulty?: number }>
    },
    testResultId: string,
    questionResults: Array<{
      question_id: string
      is_correct?: boolean | null
      time_spent?: number
    }>,
    passed: boolean,
    timeTakenSeconds: number,
    score: number
  ) {
    // 1. Dispatch Analytics Job
    const topicUpdates: QuestionResult[] = questionResults.map(qr => {
      const q = test.questions.find(q => q.id === qr.question_id)
      return {
        questionId: qr.question_id,
        topicName: q?.tags?.[0] ?? 'General',
        subjectName: test.subjectId ?? undefined,
        isCorrect: Boolean(qr.is_correct),
        timeSpentSeconds: qr.time_spent ?? 0,
      }
    })

    await jobQueueService.addAnalyticsJob({
      userId,
      testResultId,
      questionResults: topicUpdates,
    })

    // 2. Dispatch Growth Jobs
    // Check if it's their first test
    const userStats = await prisma.testResult.count({ where: { userId } })
    if (userStats === 1) {
      await jobQueueService.addGrowthJob({ userId, action: 'first_test' })
    }

    // Base test completed XP
    await jobQueueService.addGrowthJob({ userId, action: 'test_completed' })

    // Passing XP
    if (passed) {
      await jobQueueService.addGrowthJob({ userId, action: 'test_passed' })
    }

    // Perfect score XP
    const totalPossibleScore = test.questions.reduce((acc: number, q) => acc + q.points, 0)
    if (score >= totalPossibleScore && totalPossibleScore > 0) {
      await jobQueueService.addGrowthJob({ userId, action: 'perfect_score' })
    }

    // 3. Growth Engine: Daily Goal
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

    // 4. Anomaly detection via Conductor ML
    try {
      const timeVarianceData = questionResults.map(qr => ({
        questionId: qr.question_id,
        timeSpentSeconds: qr.time_spent ?? 0,
        difficulty: test.questions.find(q => q.id === qr.question_id)?.difficulty ?? 0.5,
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
