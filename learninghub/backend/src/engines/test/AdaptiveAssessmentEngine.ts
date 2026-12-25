import { prisma } from '../../prismaClient'
import { AppError } from '../../middleware/errorHandler'
import { lockDraft, draftSnapshot, DraftConflict } from '../../services/attemptPersistence'
import { answersMatch, normalizeAnswerIds } from '../../utils/testsHelper'
import { IRTScoringEngine } from '../../services/IRTScoringEngine'

export interface ItemParameters {
  a: number // discrimination (typically 0.5 - 2.5)
  b: number // difficulty in logits (-3.0 to +3.0)
  c: number // guessing probability (0.0 - 0.35)
}

export interface AdaptiveStepResult {
  draft: ReturnType<typeof draftSnapshot>
  isCompleted: boolean
  isCorrect: boolean
  currentTheta: number // -3.0 to +3.0
  normalizedScore: number // 0 to 100
  sem: number // Standard Error of Measurement
  percentile: number // Estimated percentile rank (0 - 100)
  questionsAnswered: number
  totalQuestionsPool: number
  nextQuestion?: {
    id: string
    text: string
    type: string
    difficulty: number
    bloomLevel: string
    points: number
    order: number
    options: Array<{ id: string; text: string; order: number }>
  } | null
  diagnostics?: {
    abilityBand: 'BEGINNER' | 'INTERMEDIATE' | 'PROFICIENT' | 'ADVANCED' | 'MASTER'
    confidenceInterval: [number, number]
    stoppingReason?: string
  }
}

export class AdaptiveAssessmentEngine {
  // Equally spaced integration grid for a standard normal prior.
  private readonly quadratureNodes: number[] = [
    -4.0, -3.5, -3.0, -2.5, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0,
  ]
  private readonly quadratureWeights: number[]

  constructor() {
    // Normal distribution prior weights normalized to sum to 1.0
    const rawWeights = this.quadratureNodes.map(x => Math.exp(-0.5 * x * x))
    const sum = rawWeights.reduce((a, b) => a + b, 0)
    this.quadratureWeights = rawWeights.map(w => w / sum)
  }

  /**
   * Probability of correct response under 3PL IRT model:
   * P(theta) = c + (1 - c) / (1 + exp(-a * (theta - b)))
   */
  public calculateProbability(theta: number, item: ItemParameters): number {
    return IRTScoringEngine.calculateProbability(theta, item.a, item.b, item.c)
  }

  /**
   * Fisher Information for an item at ability level theta:
   * I(theta) = (a^2 * (P - c)^2 * Q) / ((1 - c)^2 * P)
   */
  public calculateFisherInformation(theta: number, item: ItemParameters): number {
    const P = this.calculateProbability(theta, item)
    const Q = 1 - P
    const denom = (1 - item.c) ** 2 * P
    if (denom <= 1e-8 || Q <= 1e-8) return 0.0
    const numerator = item.a ** 2 * (P - item.c) ** 2 * Q
    return Math.max(0, numerator / denom)
  }

  /**
   * Bayesian Expected A Posteriori (EAP) ability estimation:
   * Provides guaranteed numerical stability without divergence, even for all-correct or all-incorrect responses.
   */
  public estimateAbilityEAP(
    responses: number[], // 1 for correct, 0 for incorrect
    items: ItemParameters[]
  ): { theta: number; sem: number } {
    if (responses.length === 0 || items.length === 0) {
      return { theta: 0.0, sem: 1.0 }
    }

    if (responses.length !== items.length) throw new Error('Mismatched item and response counts')
    const logWeights: number[] = []

    for (let k = 0; k < this.quadratureNodes.length; k++) {
      const X_k = this.quadratureNodes[k]
      const W_k = this.quadratureWeights[k]

      // Log-likelihood at node X_k
      let logL = 0.0
      for (let i = 0; i < responses.length; i++) {
        const u = responses[i]
        const p = Math.max(1e-12, Math.min(1 - 1e-12, this.calculateProbability(X_k, items[i])))
        logL += u === 1 ? Math.log(p) : Math.log1p(-p)
      }
      logWeights.push(logL + Math.log(W_k))
    }

    // Rescale relative to the largest log probability. Even a very unlikely response
    // sequence has at least one nonzero weight and cannot reset to the prior.
    const peak = Math.max(...logWeights)
    const likelihoods = logWeights.map(logWeight => Math.exp(logWeight - peak))
    const denominator = likelihoods.reduce((sum, weight) => sum + weight, 0)
    const numerator = likelihoods.reduce(
      (sum, weight, i) => sum + weight * this.quadratureNodes[i],
      0
    )
    const thetaHat = Math.max(-3.5, Math.min(3.5, numerator / denominator))

    // Compute posterior variance for SEM
    let varNumerator = 0.0
    for (let k = 0; k < this.quadratureNodes.length; k++) {
      const X_k = this.quadratureNodes[k]
      const L = likelihoods[k]
      varNumerator += (X_k - thetaHat) ** 2 * L
    }

    const posteriorVariance = varNumerator / denominator
    const sem = Math.max(0.15, Math.sqrt(Math.max(0.01, posteriorVariance)))

    return { theta: Math.round(thetaHat * 100) / 100, sem: Math.round(sem * 100) / 100 }
  }

  /**
   * Convert IRT theta (-3.0 to +3.0) to percentile rank (0 to 100) using the standard normal CDF
   */
  public thetaToPercentile(theta: number): number {
    const z = theta
    const t = 1.0 / (1.0 + 0.2316419 * Math.abs(z))
    const d = 0.3989423 * Math.exp((-z * z) / 2.0)
    const prob =
      d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
    const cdf = z > 0 ? 1.0 - prob : prob
    return Math.round(Math.max(1, Math.min(99.9, cdf * 100)) * 10) / 10
  }

  /**
   * Map theta (-3.0 to +3.0) to normalized score (0 to 100)
   */
  public thetaToNormalizedScore(theta: number): number {
    const score = ((theta + 3.0) / 6.0) * 100
    return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10
  }

  /**
   * Determine ability band from theta
   */
  public getAbilityBand(
    theta: number
  ): 'BEGINNER' | 'INTERMEDIATE' | 'PROFICIENT' | 'ADVANCED' | 'MASTER' {
    if (theta < -1.5) return 'BEGINNER'
    if (theta < -0.2) return 'INTERMEDIATE'
    if (theta < 0.8) return 'PROFICIENT'
    if (theta < 1.8) return 'ADVANCED'
    return 'MASTER'
  }

  /**
   * Map question model difficulty to IRT parameter b in logit space [-2.5, +2.5]
   */
  public mapQuestionToIRT(q: {
    difficulty?: number | null
    type?: string
    points?: number
  }): ItemParameters {
    const rawDiff = typeof q.difficulty === 'number' ? q.difficulty : 0.5
    const b = (rawDiff - 0.5) * 5.0
    const a = q.type === 'MSQ' ? 1.4 : q.type === 'NUMERICAL' ? 1.3 : 1.1
    const c = q.type === 'NUMERICAL' || q.type === 'SUBJECTIVE' ? 0.0 : 0.2
    return { a, b, c }
  }

  /**
   * Process an adaptive test step:
   * 1. Evaluates latest submitted response
   * 2. Updates history and re-estimates ability theta and SEM
   * 3. Checks termination criteria (SEM <= 0.30 or max questions reached)
   * 4. Selects optimal next question maximizing Fisher Information if not terminated
   */
  public async processAdaptiveStep({
    testId,
    userId,
    attemptId,
    questionId,
    selectedOptionId,
    draftRevision,
    timeSpentSeconds = 0,
  }: {
    testId: string
    userId: string
    attemptId: string
    questionId: string
    selectedOptionId: string | string[]
    draftRevision?: number
    timeSpentSeconds?: number
  }): Promise<AdaptiveStepResult> {
    // 1. Fetch test with all questions and options
    const test = await prisma.test.findUnique({
      where: { id: testId, isPublished: true, deletedAt: null },
      select: {
        mode: true,
        difficulty: true,
        passingScore: true,
        questions: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            text: true,
            type: true,
            difficulty: true,
            points: true,
            bloomLevel: true,
            options: { select: { id: true, text: true, isCorrect: true, order: true } },
          },
        },
      },
    })

    if (!test || (test.mode !== 'ADAPTIVE' && test.difficulty !== 'ADAPTIVE')) {
      throw new AppError('Adaptive test not found', 404)
    }
    const currentQuestion = test.questions.find(q => q.id === questionId)
    if (!currentQuestion) throw new AppError('Question not found in test', 404)
    const correct = currentQuestion.options.filter(o => o.isCorrect)
    const submittedIds = normalizeAnswerIds(selectedOptionId)
    if (
      !submittedIds.length ||
      !correct.length ||
      (currentQuestion.type !== 'MSQ' && submittedIds.length !== 1)
    ) {
      throw new AppError('Select a valid answer for this question', 400)
    }
    const numerical = currentQuestion.type === 'NUMERICAL'
    if (!numerical && !submittedIds.every(id => currentQuestion.options.some(o => o.id === id))) {
      throw new AppError('Choose one of the listed options', 400)
    }
    const isCorrect =
      currentQuestion.type === 'MSQ'
        ? answersMatch(
            submittedIds,
            correct.map(o => o.id)
          )
        : correct.some(
            o => o.id === submittedIds[0] || (numerical && o.text.trim() === submittedIds[0])
          )
    const response = {
      selectedOptions: submittedIds,
      textAnswer: null,
      isCorrect,
      marksObtained: isCorrect ? currentQuestion.points : 0,
      timeSpent: timeSpentSeconds,
    }

    return prisma.$transaction(async tx => {
      const active = await lockDraft(tx, userId, testId, attemptId)
      if (!active) throw new AppError('Attempt is no longer active', 409)
      const elapsed = Math.max(0, Math.floor((Date.now() - active.startedAt.getTime()) / 1000))
      if (active.timeLimit > 0 && elapsed > active.timeLimit * 60 + 60) {
        throw new AppError('Time has expired. Submit your saved answers.', 403)
      }
      const rows = await tx.testAttemptAnswer.findMany({
        where: { testResultId: attemptId },
        select: { questionId: true, isCorrect: true, textAnswer: true, selectedOptions: true },
      })
      const draft = draftSnapshot(attemptId, active.draftRevision, rows)
      if (
        draftRevision !== undefined &&
        draftRevision !== active.draftRevision &&
        !answersMatch(submittedIds, normalizeAnswerIds(draft.answers[questionId]))
      ) {
        throw new DraftConflict(draft)
      }
      await tx.testAttemptAnswer.upsert({
        where: { testResultId_questionId: { testResultId: attemptId, questionId } },
        update: response,
        create: { testResultId: attemptId, questionId, ...response },
      })
      draft.answers[questionId] = submittedIds.length === 1 ? submittedIds[0] : submittedIds
      draft.draft_revision++
      // Only graded questions are evidence. An autosaved answer or clear is still a draft.
      const answeredMap = new Map<string, number>()
      for (const row of rows) {
        if (row.isCorrect !== null) answeredMap.set(row.questionId, Number(row.isCorrect))
      }
      answeredMap.set(questionId, Number(isCorrect))

      const responses: number[] = []
      const parameters: ItemParameters[] = []

      for (const q of test.questions) {
        if (answeredMap.has(q.id)) {
          const val = answeredMap.get(q.id)
          if (typeof val === 'number') {
            responses.push(val)
            parameters.push(this.mapQuestionToIRT(q))
          }
        }
      }

      // 5. Calculate updated ability theta and SEM
      const { theta, sem } = this.estimateAbilityEAP(responses, parameters)
      const normalizedScore = this.thetaToNormalizedScore(theta)
      const percentile = this.thetaToPercentile(theta)
      const abilityBand = this.getAbilityBand(theta)

      const MIN_QUESTIONS = 5
      const MAX_QUESTIONS = Math.min(15, test.questions.length)
      const TARGET_SEM = 0.3

      const poolRemaining = test.questions.filter(q => !answeredMap.has(q.id))
      const isPrecisionReached = responses.length >= MIN_QUESTIONS && sem <= TARGET_SEM
      const isCapReached = responses.length >= MAX_QUESTIONS || poolRemaining.length === 0

      const isCompleted = isPrecisionReached || isCapReached

      const summary = {
        abilityBand,
        finalTheta: theta,
        finalSem: sem,
        confidenceInterval: [
          Math.round((theta - 1.96 * sem) * 100) / 100,
          Math.round((theta + 1.96 * sem) * 100) / 100,
        ] as [number, number],
        stoppingReason: isPrecisionReached
          ? 'The target precision was reached.'
          : 'The available question set or test limit was reached.',
      }
      await tx.testResult.update({
        where: { id: attemptId },
        data: {
          draftRevision: { increment: 1 },
          ...(isCompleted
            ? {
                adaptiveSummary: summary,
                score: normalizedScore,
                totalPoints: 100,
                timeTaken: elapsed,
                percentage: normalizedScore,
                passed: normalizedScore >= test.passingScore,
                status: 'COMPLETED' as const,
                completedAt: new Date(),
              }
            : {}),
        },
      })
      if (isCompleted) {
        return {
          draft,
          isCompleted: true,
          isCorrect,
          currentTheta: theta,
          normalizedScore,
          sem,
          percentile,
          questionsAnswered: responses.length,
          totalQuestionsPool: test.questions.length,
          nextQuestion: null,
          diagnostics: summary,
        }
      }

      // 6. Select next best question using Fisher Information maximization at current theta
      // One pass over the remaining pool. Keep the first in test order on a tie.
      let chosen = poolRemaining[0]
      let best = -Infinity
      for (const candidate of poolRemaining) {
        const info = this.calculateFisherInformation(theta, this.mapQuestionToIRT(candidate))
        if (info > best) {
          chosen = candidate
          best = info
        }
      }

      return {
        draft,
        isCompleted: false,
        isCorrect,
        currentTheta: theta,
        normalizedScore,
        sem,
        percentile,
        questionsAnswered: responses.length,
        totalQuestionsPool: test.questions.length,
        nextQuestion: {
          id: chosen.id,
          text: chosen.text,
          type: chosen.type,
          difficulty: chosen.difficulty ?? 0.5,
          bloomLevel: chosen.bloomLevel ?? 'UNDERSTAND',
          points: chosen.points,
          order: responses.length + 1,
          options: chosen.options.map((o: any) => ({ id: o.id, text: o.text, order: o.order })),
        },
        diagnostics: {
          abilityBand,
          confidenceInterval: [
            Math.round((theta - 1.96 * sem) * 100) / 100,
            Math.round((theta + 1.96 * sem) * 100) / 100,
          ],
        },
      }
    })
  }
}

export const adaptiveAssessmentEngine = new AdaptiveAssessmentEngine()
