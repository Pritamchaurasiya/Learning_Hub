import { Prisma } from '@prisma/client'
import { readAdaptiveState, type AdaptiveState } from '../../services/adaptivePolicy'
import { numericalMatch, validNumericalAnswer } from '../../services/assessmentPolicy'
import { finalizeAssessment, invalidateProgress } from '../../services/assessmentProgress'
import { prisma } from '../../prismaClient'
import { AppError } from '../../middleware/errorHandler'
import { draftSnapshot, DraftConflict } from '../../services/attemptPersistence'
import { answersMatch, normalizeAnswerIds, mapQuestionSafe } from '../../utils/testsHelper'
import { IRTScoringEngine } from '../../services/IRTScoringEngine'

export interface ItemParameters {
  a: number // discrimination (typically 0.5 - 2.5)
  b: number // difficulty in logits (-3.0 to +3.0)
  c: number // guessing probability (0.0 - 0.35)
}

export interface AdaptiveStepResult {
  draft: ReturnType<typeof draftSnapshot>
  isCompleted: boolean
  incomplete?: boolean
  isCorrect: boolean
  currentTheta: number // -3.0 to +3.0
  normalizedScore: number | null // 0 to 100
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

type Item = { id: string; type: string; difficulty: number }
type Action = {
  testId: string
  userId: string
  attemptId?: string
  questionId?: string
  selectedOptionId?: string | string[]
  draftRevision?: number
  confidence?: string
  timeSpentSeconds?: number
  finish?: boolean
  telemetry?: Prisma.InputJsonValue
}
type LockedAttempt = {
  id: string
  startedAt: Date
  timeLimit: number
  status: string
  adaptiveState: Prisma.JsonValue
  draftRevision: number
  passingScore: number
  shuffleOptions: boolean
  adaptiveSummary: Prisma.JsonValue
  score: number
}
type DB = Prisma.TransactionClient
type GradingItem = {
  type: string
  points: number
  options: Array<{ id: string; text: string; isCorrect: boolean }>
}
type Answer = {
  questionId: string
  selectedOptions: string[]
  textAnswer: string | null
  isCorrect: boolean | null
}
type StepData = { pool: Item[]; rows: Answer[]; key: GradingItem | null }
type PublicItem = NonNullable<AdaptiveStepResult['nextQuestion']>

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
    // Legacy imports can have out-of-range values. Never rewrite a historical grade.
    const rawDiff = Math.max(0, Math.min(1, q.difficulty ?? 0.5))
    const b = (rawDiff - 0.5) * 5.0
    const a = q.type === 'MSQ' ? 1.4 : q.type === 'NUMERICAL' ? 1.3 : 1.1
    const c = q.type === 'NUMERICAL' || q.type === 'SUBJECTIVE' ? 0.0 : 0.2
    return { a, b, c }
  }

  // Input is ordered by paper position, then ID. Equal IRT parameters have
  // identical information, so only the first unseen item in each group can win.
  selectItem(pool: Item[], seen: ReadonlySet<string>, theta: number) {
    const groups = new Set<string>()
    let best: Item | undefined
    let maximum = -Infinity
    for (const item of pool) {
      if (seen.has(item.id)) continue
      const key = `${item.type}/${item.difficulty}`
      if (groups.has(key)) continue
      groups.add(key)
      const info = this.calculateFisherInformation(theta, this.mapQuestionToIRT(item))
      if (info > maximum) {
        maximum = info
        best = item
      }
    }
    return best
  }

  // Always read answers in a separate statement AFTER obtaining FOR UPDATE.
  // A statement that waited on the lock may have an older READ COMMITTED snapshot.
  private async stepData(tx: DB, id: string, testId: string, questionId?: string) {
    const [data] = await tx.$queryRaw<StepData[]>`
      SELECT coalesce((SELECT json_agg(json_build_object('id',q.id,'type',q.type,'difficulty',q.difficulty)
          ORDER BY q."order",q.id) FROM questions q
          WHERE q."testId"=${testId} AND q.type IN ('MCQ','MSQ','NUMERICAL')
          AND EXISTS(SELECT 1 FROM options o WHERE o."questionId"=q.id AND o."isCorrect")), '[]') AS pool,
        coalesce((SELECT json_agg(json_build_object('questionId',a."questionId",'isCorrect',a."isCorrect",
            'textAnswer',a."textAnswer",'selectedOptions',a."selectedOptions") ORDER BY a."createdAt",a.id)
          FROM test_attempt_answers a WHERE a."testResultId"=${id}), '[]') AS rows,
        (SELECT json_build_object('type',q.type,'points',q.points,'options',coalesce((
            SELECT json_agg(json_build_object('id',o.id,'text',o.text,'isCorrect',o."isCorrect"))
            FROM options o WHERE o."questionId"=q.id),'[]'))
          FROM questions q WHERE q.id=${questionId ?? null}::text AND q."testId"=${testId}) AS key`
    return data
  }

  // Carry forward the cursor and return the next public item in one round trip.
  // Answer keys never enter the public projection, including numerical options.
  private async advance(
    tx: DB,
    attempt: LockedAttempt,
    testId: string,
    state: AdaptiveState,
    response?: {
      questionId: string
      textAnswer: null
      selectedOptions: string[]
      isCorrect: boolean
      marksObtained: number
      timeSpent: number
      confidence: string | null
    }
  ) {
    const write = response
      ? Prisma.sql`accepted AS (
        INSERT INTO test_attempt_answers (id,"testResultId","questionId","selectedOptions","isCorrect","marksObtained","timeSpent","confidence","updatedAt")
        VALUES (gen_random_uuid()::text,${attempt.id},${response.questionId},${response.selectedOptions}::text[],
          ${response.isCorrect},${response.marksObtained},${response.timeSpent},${response.confidence},CURRENT_TIMESTAMP)
        ON CONFLICT ("testResultId","questionId") DO UPDATE SET "selectedOptions"=excluded."selectedOptions",
          "textAnswer"=NULL,"isCorrect"=excluded."isCorrect","marksObtained"=excluded."marksObtained",
          "timeSpent"=excluded."timeSpent",confidence=excluded.confidence,"updatedAt"=CURRENT_TIMESTAMP),`
      : Prisma.empty
    const prior = readAdaptiveState(attempt.adaptiveState)
    const update =
      response || prior?.current !== state.current
        ? Prisma.sql`WITH ${write} advanced AS (
        UPDATE test_results SET "adaptiveState"=${JSON.stringify(state)}::jsonb,
          "draftRevision"=${attempt.draftRevision + (response ? 1 : 0)}, "updatedAt"=CURRENT_TIMESTAMP
          WHERE id=${attempt.id})`
        : Prisma.empty
    const [q] = await tx.$queryRaw<PublicItem[]>`
      ${update}
      SELECT q.id,q.type::text,q.text,q.difficulty,q."bloomLevel"::text,q.points,q."order",
        CASE WHEN q.type='NUMERICAL' THEN '[]'::json ELSE
          (SELECT json_agg(json_build_object('id',o.id,'text',o.text,'order',o."order")
            ORDER BY o."order",o.id) FROM options o WHERE o."questionId"=q.id) END AS options
        FROM questions q WHERE q.id=${state.current} AND q."testId"=${testId}`
    if (!q || !q.options) throw new AppError('Question unavailable. Reopen this test.', 409)
    return {
      ...mapQuestionSafe(q, attempt.id, attempt.shuffleOptions),
      bloomLevel: q.bloomLevel,
      order: state.confirmed.length + 1,
    }
  }

  private grade(q: GradingItem | null, submitted: string[]) {
    if (!q) throw new AppError('Question unavailable', 409)
    const keys = q.options.filter(o => o.isCorrect)
    if (!keys.length || !submitted.length || (q.type !== 'MSQ' && submitted.length !== 1))
      throw new AppError('Select a valid answer for this question', 400)
    let isCorrect: boolean
    if (q.type === 'NUMERICAL') {
      if (!validNumericalAnswer(submitted[0])) throw new AppError('Enter a number', 400)
      isCorrect = keys.some(o => numericalMatch(submitted, o.text))
    } else {
      const allowed = new Set(q.options.map(o => o.id))
      if (!submitted.every(id => allowed.has(id))) throw new AppError('Choose a listed option', 400)
      isCorrect =
        q.type === 'MSQ'
          ? answersMatch(
              submitted,
              keys.map(o => o.id)
            )
          : keys.some(o => o.id === submitted[0])
    }
    return { isCorrect, marksObtained: isCorrect ? q.points : 0 }
  }

  // Start, resume, reads, answers and terminal transitions share this lock.
  // An already accepted answer is immutable even when an old autosave arrives.
  async transition(tx: DB, action: Action) {
    const { testId, userId, attemptId, questionId, finish } = action
    const [attempt] = await tx.$queryRaw<LockedAttempt[]>`
      SELECT r.id,r.status::text,r."startedAt",r."draftRevision",r."adaptiveState",
        r."adaptiveSummary",r.score,t."timeLimit",t."passingScore",t."shuffleOptions"
      FROM test_results r JOIN tests t ON r."testId"=t.id
      WHERE r."userId"=${userId} AND t.id=${testId}
        AND t."deletedAt" IS NULL AND t."isPublished"
        AND (t.mode='ADAPTIVE' OR t.difficulty='ADAPTIVE')
        AND (r.id=${attemptId ?? null}::text OR (${attemptId ?? null}::text IS NULL AND r.status='IN_PROGRESS'))
      ORDER BY r."attemptNumber" DESC LIMIT 1 FOR UPDATE OF r`
    if (!attempt) throw new AppError('Attempt is no longer active', 409)
    const id = attempt.id
    const saved = readAdaptiveState(attempt.adaptiveState)
    const { rows, pool, key } = await this.stepData(tx, id, testId, questionId)
    const evidence = new Map<string, number>()
    for (const r of rows) if (r.isCorrect !== null) evidence.set(r.questionId, Number(r.isCorrect))
    const draft = draftSnapshot(id, attempt.draftRevision, rows)
    const submitted = normalizeAnswerIds(action.selectedOptionId)
    const replay = !!questionId && evidence.has(questionId)
    if (replay && !answersMatch(submitted, normalizeAnswerIds(draft.answers[questionId!])))
      throw new DraftConflict(draft)
    const answered = questionId ? evidence.get(questionId) === 1 : false
    if (attempt.status !== 'IN_PROGRESS') {
      if (!(finish || replay) || !attempt.adaptiveSummary)
        throw new AppError('Attempt is no longer active', 409)
      const summary = attempt.adaptiveSummary as unknown as NonNullable<
        AdaptiveStepResult['diagnostics']
      > & { finalTheta: number; finalSem: number }
      const incomplete = attempt.status === 'ABANDONED'
      return {
        changed: false,
        result: {
          draft,
          isCompleted: true,
          incomplete,
          isCorrect: answered,
          currentTheta: summary.finalTheta,
          sem: summary.finalSem,
          percentile: this.thetaToPercentile(summary.finalTheta),
          normalizedScore: incomplete ? null : attempt.score,
          questionsAnswered: evidence.size,
          totalQuestionsPool: saved?.poolSize ?? evidence.size,
          nextQuestion: null,
          diagnostics: summary,
        },
      }
    }
    const elapsed = Math.max(0, Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000))
    const expired = attempt.timeLimit > 0 && elapsed >= attempt.timeLimit * 60
    if (!pool.length) throw new AppError('No gradable adaptive questions', 400)
    const poolSize = saved?.poolSize ?? pool.length
    const items = new Map(pool.map(q => [q.id, q]))
    const confirmed = saved?.confirmed ?? [...evidence.keys()]
    if (
      confirmed.length !== evidence.size ||
      confirmed.some(key => !items.has(key) || !evidence.has(key))
    )
      throw new AppError('The question bank changed. Reopen this test.', 409)
    const estimate = () =>
      this.estimateAbilityEAP(
        confirmed.map(key => evidence.get(key)!),
        confirmed.map(key => this.mapQuestionToIRT(items.get(key)!))
      )
    const choose = (theta: number) => this.selectItem(pool, new Set(confirmed), theta)?.id ?? null
    // An older attempt may have a single unconfirmed draft and no versioned state.
    const legacy = rows.find(
      r => r.isCorrect === null && items.has(r.questionId) && draft.answers[r.questionId]
    )
    let current = saved?.current ?? legacy?.questionId ?? choose(estimate().theta)
    let response
    let isCorrect = answered
    const accepting = !!questionId && !replay
    if (questionId && accepting) {
      if (expired) throw new AppError('Time has expired. Submit your saved answers.', 403)
      if (questionId !== current || !items.has(questionId)) throw new DraftConflict(draft)
      if (
        action.draftRevision !== undefined &&
        action.draftRevision !== draft.draft_revision &&
        !answersMatch(submitted, normalizeAnswerIds(draft.answers[questionId]))
      )
        throw new DraftConflict(draft)
      const grade = this.grade(key, submitted)
      isCorrect = grade.isCorrect
      response = {
        ...grade,
        questionId,
        selectedOptions: submitted,
        textAnswer: null,
        confidence: action.confidence ?? null,
        timeSpent: action.timeSpentSeconds ?? 0,
      }
      draft.answers[questionId] = submitted.length === 1 ? submitted[0] : submitted
      draft.draft_revision++
      evidence.set(questionId, Number(isCorrect))
      confirmed.push(questionId)
    }
    const { theta, sem } = estimate()
    const n = confirmed.length
    const minimum = Math.min(5, poolSize)
    const precision = n >= minimum && sem <= 0.3
    const capped = n >= Math.min(15, poolSize)
    const done = !!finish || precision || capped
    const incomplete = done && n < minimum
    if (done) current = null
    else if (accepting || !current || !items.has(current)) current = choose(theta)
    if (!current && !done) throw new AppError('Question bank changed', 409)
    const state: AdaptiveState = { version: 1, current, confirmed, poolSize }
    const score = this.thetaToNormalizedScore(theta)
    const diagnostics = {
      abilityBand: this.getAbilityBand(theta),
      finalTheta: theta,
      finalSem: sem,
      confidenceInterval: [
        Math.round((theta - 1.96 * sem) * 100) / 100,
        Math.round((theta + 1.96 * sem) * 100) / 100,
      ] as [number, number],
      ...(done
        ? {
            incomplete,
            stoppingReason: incomplete
              ? 'Not enough confirmed answers for a score.'
              : expired
                ? 'Time expired.'
                : precision
                  ? 'The target precision was reached.'
                  : capped
                    ? 'The available question set or test limit was reached.'
                    : 'You finished the test early.',
          }
        : {}),
    }
    const passed = !incomplete && score >= attempt.passingScore
    let nextQuestion = null
    if (done) {
      if (response)
        await tx.testAttemptAnswer.upsert({
          where: { testResultId_questionId: { testResultId: id, questionId: response.questionId } },
          update: response,
          create: { testResultId: id, ...response },
        })
      await tx.testResult.update({
        where: { id },
        data: {
          adaptiveState: state,
          draftRevision: draft.draft_revision,
          adaptiveSummary: diagnostics,
          score: incomplete ? 0 : score,
          percentage: incomplete ? 0 : score,
          passed,
          totalPoints: incomplete ? 0 : 100,
          timeTaken: elapsed,
          telemetry: action.telemetry,
          status: incomplete ? 'ABANDONED' : expired ? 'TIMEOUT' : 'COMPLETED',
          completedAt: new Date(),
        },
      })
      if (!incomplete) await finalizeAssessment(tx, userId, id, { passed, score, totalPoints: 100 })
    } else nextQuestion = await this.advance(tx, attempt, testId, state, response)
    const result: AdaptiveStepResult = {
      draft,
      isCompleted: done,
      incomplete,
      isCorrect,
      currentTheta: theta,
      sem,
      normalizedScore: incomplete ? null : score,
      percentile: this.thetaToPercentile(theta),
      questionsAnswered: n,
      totalQuestionsPool: poolSize,
      diagnostics,
      nextQuestion,
    }
    return { result, changed: done }
  }

  async run(action: Action): Promise<AdaptiveStepResult> {
    const { result, changed } = await prisma.$transaction(tx => this.transition(tx, action))
    if (changed) await invalidateProgress(action.userId)
    return result
  }

  processAdaptiveStep(
    action: Action & { attemptId: string; questionId: string; selectedOptionId: string | string[] }
  ) {
    return this.run(action)
  }
}

export const adaptiveAssessmentEngine = new AdaptiveAssessmentEngine()
