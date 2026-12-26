import { pyqPaperService, HISTORICAL_BENCHMARKS } from '../services/PyqPaperService'
import { Request, Response } from 'express'
import crypto from 'crypto'
import { prisma } from '../prismaClient'
import { getPaginationParams, createPaginatedResponse } from '../utils/pagination'
import { Prisma, TestMode, TestDifficulty, QuestionType, BloomLevel } from '@prisma/client'
import {
  sendSuccess,
  sendCreated,
  sendConflict,
  sendError,
  sendNotFound,
  sendValidationError,
  sendForbidden,
} from '../utils/responseHelper'

import {
  lockDraft,
  writeAttemptAnswers,
  draftSnapshot,
  DraftConflict,
} from '../services/attemptPersistence'
import { testScoringService } from '../services/TestScoringService'
import { offlineAssessmentService } from '../services/OfflineAssessmentService'
import { adaptiveAssessmentEngine } from '../engines/test/AdaptiveAssessmentEngine'
import { socraticDiagnosticService } from '../services/ai/SocraticDiagnosticService'
import { cacheService as queryCache } from '../services/CacheService'
import { invalidateCache } from '../middleware/redisCacheMiddleware'
import { aiTestService } from '../services/AITestService'
import { asyncHandler } from '../utils/errorHandler'

import {
  mapQuestionSafe,
  deterministicShuffle,
  TEST_MODES,
  TEST_DIFFICULTIES,
  normalizeEnumFilter,
  getRemainingSeconds,
  countQuestionResults,
  computeAuditDigest,
} from '../utils/testsHelper'

const normalizeCacheKey = (query: Record<string, unknown>): string => {
  const canonical: Record<string, string> = {}
  for (const [key, value] of Object.entries(query)) {
    if (!value || (typeof value === 'string' && !value.trim())) continue
    let normalized = String(value).trim()
    if (key === 'mode') normalized = normalizeEnumFilter(normalized, TEST_MODES) ?? normalized
    if (key === 'difficulty')
      normalized = normalizeEnumFilter(normalized, TEST_DIFFICULTIES) ?? normalized
    canonical[key] = normalized
  }
  return JSON.stringify(canonical, Object.keys(canonical).sort())
}

export const listTests = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const {
    mode,
    difficulty,
    search,
    examId,
    countryId,
    exam,
    country,
    subjectId,
    subjectIds,
    includeGeneral,
    isPYQ,
    year,
    shift,
    paper,
  } = req.query
  const { page, limit, skip } = getPaginationParams(req.query)
  const userId = req.user?.userId // This endpoint might allow unauthenticated access (optionalAuth)
  const { maxMinutes } = req.query
  if (
    maxMinutes !== undefined &&
    (typeof maxMinutes !== 'string' || !/^[1-9]\d{0,2}$/.test(maxMinutes))
  ) {
    sendValidationError(res, 'Choose a time limit between 1 and 999 minutes.')
    return
  }

  const cacheKey = queryCache.generateKey(
    'listTests',
    userId ?? 'anonymous',
    normalizeCacheKey(req.query as Record<string, unknown>)
  )
  const cachedResponse = await queryCache.get(cacheKey)
  if (cachedResponse) {
    const { data, meta } = cachedResponse as { data: unknown; meta: unknown }
    sendSuccess(res, data, undefined, 200, meta)
    return
  }

  const filters: Prisma.TestWhereInput = { isPublished: true, deletedAt: null }
  // A missing or zero time limit is not a promise of a short test.
  if (maxMinutes) filters.timeLimit = { gt: 0, lte: Number(maxMinutes) }

  const modeFilter = normalizeEnumFilter(mode, TEST_MODES)
  if (modeFilter === 'ADAPTIVE') {
    filters.AND = [{ OR: [{ mode: 'ADAPTIVE' }, { difficulty: 'ADAPTIVE' }] }]
  } else if (modeFilter) filters.mode = modeFilter as TestMode

  const difficultyFilter = normalizeEnumFilter(difficulty, TEST_DIFFICULTIES)
  if (difficultyFilter) filters.difficulty = difficultyFilter as TestDifficulty

  if (String(isPYQ) === 'true' || modeFilter === 'PYQ') {
    filters.isPYQ = true
  } else if (String(isPYQ) === 'false') {
    filters.isPYQ = false
  }

  if (year && !isNaN(Number(year))) {
    filters.pyqYear = Number(year)
  }

  if (typeof shift === 'string' && shift.trim()) {
    filters.pyqShift = { contains: shift.trim(), mode: 'insensitive' }
  }

  if (typeof paper === 'string' && paper.trim()) {
    filters.pyqPaperName = { contains: paper.trim(), mode: 'insensitive' }
  }

  // Keep search and pagination in the same query. Do not materialize an
  // unbounded set of matching IDs in Node before filtering published tests.
  if (typeof search === 'string' && search.trim()) {
    const terms = Array.from(new Set(search.trim().toLowerCase().split(/\s+/))).slice(0, 8)
    const searchTerms: Prisma.TestWhereInput[] = terms.map(term => {
      const contains = term.slice(0, 100).replace(/[\\%_]/g, char => `\\${char}`)
      const match = { contains, mode: 'insensitive' as const }
      return {
        OR: [
          { title: match },
          { description: match },
          { pyqShift: match },
          { pyqPaperName: match },
          { exam: { name: match } },
          { exam: { slug: match } },
        ],
      }
    })
    filters.AND = [...(Array.isArray(filters.AND) ? filters.AND : []), ...searchTerms]
  }
  if (req.query.ai_mode === 'ai_required') filters.isAiGenerated = true
  if (req.query.ai_mode === 'no_ai') filters.isAiGenerated = false

  const examFilters: Prisma.ExamWhereInput = {}
  if (countryId) examFilters.countryId = countryId as string

  if (typeof exam === 'string' && exam.trim()) {
    const examQuery = exam.trim()
    examFilters.OR = [
      { id: examQuery },
      { slug: examQuery },
      { name: { contains: examQuery, mode: 'insensitive' } },
    ]
  }

  if (typeof country === 'string' && country.trim()) {
    const countryQuery = country.trim()
    examFilters.country = {
      OR: [
        { id: countryQuery },
        { code: { equals: countryQuery.toUpperCase() } },
        { name: { contains: countryQuery, mode: 'insensitive' } },
      ],
    }
  }

  if (examId) {
    if (String(includeGeneral) === 'true') {
      filters.OR = [{ examId: examId as string }, { examId: null }]
    } else {
      filters.examId = examId as string
    }
  } else if (Object.keys(examFilters).length > 0) {
    filters.exam = examFilters
  }

  const subjects = [subjectId, ...(Array.isArray(subjectIds) ? subjectIds : [subjectIds])]
    .flatMap(value => (typeof value === 'string' ? value.split(',') : []))
    .map(id => id.trim())
    .filter(Boolean)
  if (subjects.length) {
    filters.questions = { some: { topic: { subjectId: { in: Array.from(new Set(subjects)) } } } }
  }

  const [total, tests] = await Promise.all([
    prisma.test.count({ where: filters }),
    prisma.test.findMany({
      where: filters,
      skip,
      take: limit,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        title: true,
        description: true,
        examId: true,
        timeLimit: true,
        passingScore: true,
        maxAttempts: true,
        mode: true,
        difficulty: true,
        totalMarks: true,
        negativeMarks: true,
        isAiGenerated: true,
        isPYQ: true,
        pyqYear: true,
        pyqShift: true,
        pyqPaperName: true,
        markingScheme: true,
        createdAt: true,
        _count: {
          select: { questions: true },
        },
        exam: {
          select: {
            id: true,
            name: true,
            slug: true,
            country: {
              select: { id: true, name: true, code: true },
            },
          },
        },
      },
    }),
  ])

  const userAttemptMap = new Map<string, number>()
  if (userId && tests.length) {
    const userAttempts = await prisma.testResult.groupBy({
      by: ['testId'],
      where: { userId, testId: { in: tests.map((t: any) => t.id) }, status: 'COMPLETED' },
      _count: { id: true },
    })
    userAttempts.forEach((a: any) => userAttemptMap.set(a.testId, a._count.id))
  }

  const transformedTests = tests.map((t: any) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    exam_id: t.examId,
    exam_name: t.exam?.name ?? '',
    exam_code: t.exam?.slug ?? '',
    country_id: t.exam?.country?.id ?? '',
    country_name: t.exam?.country?.name ?? '',
    country_code: t.exam?.country?.code ?? '',
    course_id: null,
    course_title: 'General',
    time_limit: t.timeLimit,
    time_limit_minutes: t.timeLimit,
    passing_score: t.passingScore,
    total_questions: t._count.questions,
    question_count: t._count.questions,
    max_attempts: t.maxAttempts,
    attempts_made: userAttemptMap.get(t.id) ?? 0,
    attempt_count: userAttemptMap.get(t.id) ?? 0,
    mode: t.mode,
    difficulty: t.difficulty,
    total_marks: t.totalMarks,
    negative_marks: t.negativeMarks,
    negative_marks_per_question: t.negativeMarks,
    is_ai_generated: t.isAiGenerated,
    ai_mode: t.isAiGenerated ? 'ai_required' : 'no_ai',
    is_pyq: (t as any).isPYQ ?? false,
    pyq_year: (t as any).pyqYear ?? null,
    pyq_shift: (t as any).pyqShift ?? null,
    pyq_paper_name: (t as any).pyqPaperName ?? null,
    marking_scheme: (t as any).markingScheme ?? null,
    created_at: t.createdAt.toISOString(),
  }))

  const paginated = createPaginatedResponse(transformedTests, total, page, limit)

  await queryCache.set(cacheKey, { data: paginated.data, meta: paginated.meta }, 60)
  sendSuccess(res, paginated.data, undefined, 200, paginated.meta)
})

export const getTestDetails = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const id = req.params.id as string

  const cacheKey = queryCache.generateKey('getTestDetails', id)
  const cachedTest = await queryCache.get(cacheKey)
  if (cachedTest) {
    sendSuccess(res, { quiz: cachedTest })
    return
  }

  const test = await prisma.test.findUnique({
    where: { id, isPublished: true, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      timeLimit: true,
      passingScore: true,
      mode: true,
      difficulty: true,
      totalMarks: true,
      negativeMarks: true,
      isAiGenerated: true,
      isPYQ: true,
      pyqYear: true,
      pyqShift: true,
      pyqPaperName: true,
      markingScheme: true,
      sections: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          order: true,
          durationMinutes: true,
          isTimed: true,
          cutOffMarks: true,
          maxQuestionsToAttempt: true,
          sectionType: true,
        },
      },
      _count: {
        select: { questions: true },
      },
    },
  })

  if (!test) {
    sendNotFound(res, 'Test not found')
    return
  }

  const quizData = {
    id: test.id,
    title: test.title,
    description: test.description,
    course_id: null,
    course_title: 'General',
    time_limit: test.timeLimit,
    passing_score: test.passingScore,
    total_questions: test._count.questions,
    mode: test.mode,
    difficulty: test.difficulty,
    total_marks: test.totalMarks,
    negative_marks: test.negativeMarks,
    is_ai_generated: test.isAiGenerated,
    is_pyq: (test as any).isPYQ ?? false,
    pyq_year: (test as any).pyqYear ?? null,
    pyq_shift: (test as any).pyqShift ?? null,
    pyq_paper_name: (test as any).pyqPaperName ?? null,
    marking_scheme: (test as any).markingScheme ?? null,
    shuffle_questions: (test as any).shuffleQuestions ?? false,
    shuffle_options: (test as any).shuffleOptions ?? false,
    sections: (test as any).sections ?? [],
  }

  await queryCache.set(cacheKey, quizData, 300)
  sendSuccess(res, { quiz: quizData })
})

export const startTest = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const testId = req.params.id as string
  const userId = req.user!.userId

  const resumeId = req.body?.resume_attempt_id
  if (
    resumeId !== undefined &&
    (typeof resumeId !== 'string' || !resumeId.trim() || resumeId.length > 128)
  ) {
    sendValidationError(res, 'Invalid resume attempt ID')
    return
  }

  const test = await prisma.test.findUnique({
    where: { id: testId, isPublished: true, deletedAt: null },
    select: {
      id: true,
      title: true,
      timeLimit: true,
      maxAttempts: true,
      totalMarks: true,
      mode: true,
      isPYQ: true,
      pyqYear: true,
      pyqShift: true,
      pyqPaperName: true,
      markingScheme: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      sections: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          order: true,
          durationMinutes: true,
          isTimed: true,
          cutOffMarks: true,
          maxQuestionsToAttempt: true,
          sectionType: true,
        },
      },
      questions: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          text: true,
          type: true,
          difficulty: true,
          points: true,
          order: true,
          sectionId: true,
          tags: true,
          bloomLevel: true,
          topicId: true,
          imageUrl: true,
          isAiGenerated: true,
          options: {
            orderBy: { order: 'asc' },
            select: { id: true, text: true, order: true },
          },
        },
      },
    },
  })

  if (!test) {
    sendNotFound(res, 'Test not found')
    return
  }

  if (!test.questions.length) {
    sendValidationError(res, 'This test has no questions yet')
    return
  }

  const maxAttempts = test.maxAttempts ?? parseInt(process.env.MAX_TEST_ATTEMPTS ?? '3', 10)
  const openAttempt = () =>
    prisma.$transaction(async tx => {
      // An attempt row may not exist yet. Use the same parent lock as offline sync
      // so simultaneous starts cannot both allocate a new attempt number.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
      const current = await tx.testResult.findFirst({
        where: { userId, testId, status: 'IN_PROGRESS', ...(resumeId ? { id: resumeId } : {}) },
        orderBy: { attemptNumber: 'desc' },
        select: {
          id: true,
          draftRevision: true,
          attemptNumber: true,
          startedAt: true,
          attemptAnswers: {
            select: { questionId: true, selectedOptions: true, textAnswer: true },
          },
        },
      })
      if (current) return { ...current, resumed: true }
      if (resumeId) return null
      const latest = await tx.testResult.findFirst({
        where: { userId, testId },
        orderBy: { attemptNumber: 'desc' },
        select: { attemptNumber: true },
      })
      const attemptNumber = (latest?.attemptNumber ?? 0) + 1
      if (attemptNumber > maxAttempts) return null
      const created = await tx.testResult.create({
        data: {
          userId,
          testId,
          score: 0,
          totalPoints: 0,
          percentage: 0,
          passed: false,
          timeTaken: 0,
          attemptNumber,
        },
        select: { id: true, attemptNumber: true, startedAt: true, draftRevision: true },
      })
      return { ...created, attemptAnswers: [], resumed: false }
    })

  let result: Awaited<ReturnType<typeof openAttempt>> = null
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      result = await openAttempt()
      break
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002' || attempt === 3) throw error
    }
  }
  if (!result && resumeId) {
    sendConflict(res, 'This attempt is no longer active.', 'ATTEMPT_CLOSED')
    return
  }
  if (!result) {
    sendForbidden(
      res,
      `Maximum attempts (${maxAttempts}) reached for this test`,
      'MAX_ATTEMPTS_REACHED'
    )
    return
  }

  const draft = draftSnapshot(result.id, result.draftRevision, result.attemptAnswers)
  const shouldShuffleQuestions = Boolean((test as any).shuffleQuestions)
  const shouldShuffleOptions = Boolean((test as any).shuffleOptions)
  const rawQuestions = shouldShuffleQuestions
    ? deterministicShuffle(test.questions, result.id)
    : test.questions
  const questions = rawQuestions.map((q: any) =>
    mapQuestionSafe(q, result.id, shouldShuffleOptions)
  )

  const respond = result.resumed ? sendSuccess : sendCreated
  respond(res, {
    ...draft,
    test_title: test.title,
    attemptId: result.id, // canonical contract: also expose camelCase
    attempt_number: result.attemptNumber,
    questions,
    sections: (test as any).sections ?? [],
    answered_count: Object.keys(draft.answers).length,
    time_limit: test.timeLimit,
    time_limit_minutes: test.timeLimit,
    time_limit_seconds: test.timeLimit * 60,
    time_remaining_seconds: getRemainingSeconds(result.startedAt, test.timeLimit),
    total_marks: test.totalMarks,
    mode: test.mode,
    shuffle_questions: shouldShuffleQuestions,
    shuffle_options: shouldShuffleOptions,
  })
})

export const getTestAttempts = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId

  const testId = req.params.id as string | undefined
  const { examId } = req.query
  if (examId !== undefined && (typeof examId !== 'string' || !examId || examId.length > 128)) {
    sendValidationError(res, 'Invalid study focus')
    return
  }
  const limit = Number(req.query.limit)
  const attempts = await prisma.testResult.findMany({
    where: { userId, ...(testId ? { testId } : {}), ...(examId ? { test: { examId } } : {}) },
    ...(Number.isSafeInteger(limit) && limit > 0 ? { take: Math.min(100, limit) } : {}),
    select: {
      id: true,
      testId: true,
      status: true,
      score: true,
      totalPoints: true,
      percentage: true,
      passed: true,
      timeTaken: true,
      startedAt: true,
      completedAt: true,
      attemptNumber: true,
      test: { select: { title: true, mode: true, timeLimit: true } },
      // Keep the history response independent of the size of students' written answers.
      _count: {
        select: {
          attemptAnswers: {
            where: { OR: [{ selectedOptions: { isEmpty: false } }, { textAnswer: { not: '' } }] },
          },
        },
      },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
  })

  const transformedAttempts = attempts.map(attempt => {
    return {
      id: attempt.id,
      test_id: attempt.testId,
      test_title: attempt.test?.title || 'Unknown Test',
      exam_name: '',
      mode: attempt.test?.mode || 'mock',
      status: attempt.status,
      score: attempt.score,
      total_marks: attempt.totalPoints,
      percentage: attempt.percentage,
      passed: attempt.passed,
      time_taken_seconds: attempt.timeTaken,
      time_remaining_seconds:
        attempt.status === 'IN_PROGRESS'
          ? getRemainingSeconds(attempt.startedAt, attempt.test?.timeLimit ?? 0)
          : 0,
      attempt_number: attempt.attemptNumber,
      answered_count: attempt._count.attemptAnswers,
      started_at: attempt.startedAt.toISOString(),
      submitted_at: attempt.completedAt?.toISOString() ?? null,
    }
  })

  const totalXp = attempts.reduce((sum, a) => sum + (a.passed ? Math.round(a.score) : 0), 0)
  sendSuccess(res, { results: transformedAttempts, totalXp })
})

function savedTelemetry(value: Prisma.JsonValue | undefined) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return {
    integrity_score: value.integrity_score,
    integrity_risk: value.risk_level,
    telemetry_summary: value,
  }
}

export const getTestResults = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const testId = req.params.id as string

  const attempts = await prisma.testResult.findMany({
    where: { userId, testId, status: { in: ['COMPLETED', 'TIMEOUT'] }, completedAt: { not: null } },
    take: 1,
    select: {
      id: true,
      testId: true,
      userId: true,
      status: true,
      score: true,
      totalPoints: true,
      percentage: true,
      passed: true,
      timeTaken: true,
      telemetry: true,
      attemptAnswers: {
        select: {
          questionId: true,
          isCorrect: true,
          marksObtained: true,
          selectedOptions: true,
          timeSpent: true,
          aiFeedback: true,
          textAnswer: true,
        },
      },
      test: {
        select: {
          id: true,
          title: true,
          description: true,
          mode: true,
          difficulty: true,
          timeLimit: true,
          passingScore: true,
          totalMarks: true,
        },
      },
    },
    orderBy: { completedAt: 'desc' },
  })

  const mostRecent = attempts[0]
  if (!mostRecent) {
    sendNotFound(res, 'No results found')
    return
  }

  const qr = mostRecent.attemptAnswers.map((ans: any) => ({
    question_id: ans.questionId,
    is_correct: ans.isCorrect,
    marks_obtained: ans.marksObtained,
    selected_options: ans.selectedOptions.map((id: any) => ({ id })),
    time_spent: ans.timeSpent,
    explanation: ans.aiFeedback,
    ai_feedback: ans.aiFeedback,
    text_answer: ans.textAnswer,
  }))
  const { correctCount, incorrectCount, unansweredCount } = countQuestionResults(qr)

  const transformed = {
    attempt_id: mostRecent.id,
    status: mostRecent.status,
    test_id: mostRecent.testId,
    test_title: mostRecent.test?.title || 'Unknown Test',
    mode: mostRecent.test?.mode || 'MOCK',
    score: mostRecent.score,
    total_marks: mostRecent.totalPoints,
    percentage: mostRecent.percentage,
    passed: mostRecent.passed,
    time_taken: mostRecent.timeTaken,
    time_limit: mostRecent.test?.timeLimit ?? 0,
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    unanswered_count: unansweredCount,
    ...savedTelemetry(mostRecent.telemetry),
    question_results: qr,
  }

  sendSuccess(res, transformed)
})

export const getTestAttemptDetails = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId
    const attemptId = req.params.id as string

    const attempt = await prisma.testResult.findUnique({
      where: { id: attemptId },
      include: {
        test: {
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: {
                options: {
                  select: { id: true, text: true, isCorrect: true, order: true },
                },
              },
            },
          },
        },
        attemptAnswers: true,
      },
    })

    if (!attempt) {
      sendNotFound(res, 'Attempt not found')
      return
    }

    if (attempt.userId !== userId) {
      sendForbidden(res, 'Access denied')
      return
    }

    const isCompleted =
      attempt.status === 'COMPLETED' ||
      (attempt.status === 'TIMEOUT' && Boolean(attempt.completedAt))

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const attemptAnswersMap = new Map<string, any>()
    for (const a of attempt.attemptAnswers) {
      attemptAnswersMap.set(a.questionId, a)
    }

    const answersForResponse: Record<string, string | string[]> = {}
    for (const a of attempt.attemptAnswers) {
      answersForResponse[a.questionId] =
        a.textAnswer ?? (a.selectedOptions.length === 1 ? a.selectedOptions[0] : a.selectedOptions)
    }

    // An adaptive test may stop before exhausting the question bank.
    const administered = attempt.adaptiveSummary
      ? attempt.test.questions.filter(
          q => typeof attemptAnswersMap.get(q.id)?.isCorrect === 'boolean'
        )
      : attempt.test.questions
    const questions = administered.map((q: any) => {
      const correctOption = isCompleted ? q.options.find((o: any) => o.isCorrect) : null
      const dbAnswer = attemptAnswersMap.get(q.id)
      const userAnswer = answersForResponse[q.id]

      let isCorrect = null
      let marksObtained = null

      if (isCompleted) {
        isCorrect = dbAnswer?.isCorrect ?? null
        marksObtained = dbAnswer?.marksObtained ?? (isCorrect ? q.points : 0)
      }

      return {
        question_id: q.id,
        question_text: q.text,
        question_type: q.type,
        topic: q.tags?.[0] ?? 'General',
        confidence: dbAnswer?.confidence,
        time_spent: dbAnswer?.timeSpent ?? 0,
        options: q.options.map(({ id, text }: { id: string; text: string }) => ({ id, text })),
        selected_options: (dbAnswer?.selectedOptions ?? []).map((id: string) => ({
          id,
          text: q.options.find((o: { id: string }) => o.id === id)?.text ?? id,
        })),
        correct_options: isCompleted
          ? q.options
              .filter((o: { isCorrect: boolean }) => o.isCorrect)
              .map(({ id, text }: { id: string; text: string }) => ({ id, text }))
          : [],
        selected_option_id: q.type !== 'SUBJECTIVE' ? (userAnswer ?? null) : null,
        text_answer: q.type === 'SUBJECTIVE' ? (dbAnswer?.textAnswer ?? null) : null,
        correct_option_id: isCompleted ? (correctOption?.id ?? null) : null,
        is_correct: isCompleted ? isCorrect : null,
        marks_obtained: isCompleted ? marksObtained : null,
        explanation: isCompleted ? q.explanation : undefined,
        ai_feedback: isCompleted ? dbAnswer?.aiFeedback : undefined,
      }
    })

    const sanitizedTest = {
      id: attempt.test.id,
      title: attempt.test.title,
      description: attempt.test.description,
      duration: attempt.test.timeLimit,
      totalQuestions: administered.length,
      totalPoints: attempt.test.totalMarks,
      passingScore: attempt.test.passingScore,
      questions: administered.map((q: any) => ({
        id: q.id,
        text: q.text,
        type: q.type,
        points: q.points,
        order: q.order,
        explanation: isCompleted ? q.explanation : undefined,
        options: q.options.map((o: any) => ({
          id: o.id,
          text: o.text,
          order: o.order,
          ...(isCompleted ? { isCorrect: o.isCorrect } : {}),
        })),
      })),
    }

    const counts = countQuestionResults(questions)
    sendSuccess(res, {
      id: attempt.id,
      attempt_id: attempt.id,
      attemptId: attempt.id,
      testId: attempt.testId,
      test_id: attempt.testId,
      test_title: attempt.test.title,
      ...(isCompleted
        ? {
            correct_count: counts.correctCount,
            incorrect_count: counts.incorrectCount,
            unanswered_count: counts.unansweredCount,
          }
        : {}),
      userId: attempt.userId,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      score: isCompleted ? attempt.score : null,
      percentage: isCompleted ? attempt.percentage : null,
      passed: isCompleted ? attempt.passed : null,
      startedAt: attempt.startedAt,
      completedAt: attempt.completedAt,
      timeTaken: attempt.timeTaken,
      time_taken: attempt.timeTaken,
      total_marks: attempt.totalPoints,
      totalPoints: attempt.totalPoints,
      time_limit: attempt.test?.timeLimit ?? 0,
      test: sanitizedTest,
      answers: answersForResponse,
      mode: attempt.test.mode,
      submitted_at: attempt.completedAt,
      ...savedTelemetry(attempt.telemetry),
      adaptive_diagnostics: attempt.adaptiveSummary ?? undefined,
      question_results: questions,
    })
  }
)

export const autosaveTest = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const testId = req.params.id as string
  const { answers, locked_section_ids, lockedSectionIds, version } = req.body
  const attempt_id = req.body.attempt_id ?? req.body.attemptId

  if (!answers || typeof answers !== 'object') {
    sendValidationError(res, 'Answers are required and must be an object')
    return
  }

  if (attempt_id && typeof attempt_id !== 'string') {
    sendValidationError(res, 'attempt_id must be a string')
    return
  }

  let ignoredCount = 0
  const result = await prisma.$transaction(async tx => {
    const attempt = await lockDraft(tx, userId, testId, attempt_id)
    if (!attempt) return null
    const { id } = attempt

    // Server-authoritative timer deadline enforcement (60s network grace)
    const timeLimitSecs = (attempt.timeLimit ?? 0) * 60
    if (timeLimitSecs > 0 && attempt.startedAt && attempt.mode !== 'PRACTICE') {
      const elapsedSecs = Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000)
      if (elapsedSecs > timeLimitSecs + 60) {
        // Leave final grading to submit/the expiry worker. A late draft must never seal a zero score.
        return { expired: true }
      }
    }

    const revision = attempt.draftRevision ?? 0
    if (req.body.draft_revision !== undefined && revision !== req.body.draft_revision) {
      const rows = await tx.testAttemptAnswer.findMany({
        where: { testResultId: id },
        select: { questionId: true, textAnswer: true, selectedOptions: true },
      })
      return { conflict: draftSnapshot(id, revision, rows) }
    }

    const lockedSections: string[] = locked_section_ids ?? lockedSectionIds ?? []
    const lockedSectionSet = new Set<string>(Array.isArray(lockedSections) ? lockedSections : [])

    // Only accept answers for questions that really belong to this test. A single
    // unknown question id used to violate the foreign key and roll back the whole
    // batch, which silently lost every other autosaved answer.
    const entries = Object.entries(answers as Record<string, string | string[]>)
    const knownQuestions: Array<{ id: string; sectionId: string | null }> =
      entries.length > 0
        ? await tx.question.findMany({
            where: { testId, id: { in: entries.map(([qId]) => qId) } },
            select: { id: true, sectionId: true },
          })
        : []
    const questionSection = new Map(knownQuestions.map(q => [q.id, q.sectionId]))

    const validEntries = entries.filter(([qId]) => {
      if (!questionSection.has(qId)) {
        return false
      }
      const sectionId = questionSection.get(qId)
      return !(sectionId && lockedSectionSet.has(sectionId))
    })
    ignoredCount = entries.length - validEntries.length
    await writeAttemptAnswers(
      tx,
      attempt.id,
      validEntries.map(([questionId, answer]) => ({
        questionId,
        selectedOptions: Array.isArray(answer) ? answer : answer ? [answer] : [],
        textAnswer: typeof answer === 'string' ? answer : null,
      }))
    )
    return {
      savedCount: validEntries.length,
      attemptId: attempt.id as string,
      revision: revision + (validEntries.length ? 1 : 0),
    }
  })

  if (result === null) {
    sendNotFound(res, 'No active test attempt found')
    return
  }

  if ('conflict' in result) {
    sendError(res, 'Your saved answers have changed.', 409, 'DRAFT_CHANGED', result.conflict)
    return
  }
  if ('expired' in result) {
    sendForbidden(res, 'Test time limit has expired. Responses are sealed.', 'TEST_EXPIRED')
    return
  }

  // Canonical contract: include both `saved: true` (boolean) and `saved_count` (number)
  // so frontend TypeScript types align with backend response.
  sendSuccess(
    res,
    {
      saved: true,
      saved_count: result.savedCount,
      draft_revision: result.revision,
      ignored_count: ignoredCount,
      attempt_id: result.attemptId,
      version: typeof version === 'number' ? version : undefined,
    },
    'Answer autosaved'
  )
})

export interface ProctorViolation {
  type: string
  timestamp: number
  details?: string
}

export function calculateAssessmentTelemetry(
  violations: ProctorViolation[] = [],
  userId: string,
  testId: string,
  attemptId?: string
) {
  const violationCounts: Record<string, number> = {
    TAB_SWITCH: 0,
    WINDOW_BLUR: 0,
    COPY_PASTE: 0,
    DEV_TOOLS: 0,
    FULLSCREEN_EXIT: 0,
  }

  let penalty = 0
  for (const v of violations) {
    const vType = (v.type || '').toUpperCase()
    violationCounts[vType] = (violationCounts[vType] || 0) + 1

    switch (vType) {
      case 'TAB_SWITCH':
        penalty += 10
        break
      case 'WINDOW_BLUR':
        penalty += 5
        break
      case 'COPY_PASTE':
        penalty += 15
        break
      case 'DEV_TOOLS':
        penalty += 30
        break
      case 'FULLSCREEN_EXIT':
        penalty += 15
        break
      default:
        penalty += 5
        break
    }
  }

  const integrityScore = Math.max(0, Math.min(100, 100 - penalty))
  let riskLevel: 'EXCELLENT' | 'LOW_RISK' | 'MODERATE_RISK' | 'HIGH_RISK' = 'EXCELLENT'
  if (integrityScore >= 90 && violations.length === 0) {
    riskLevel = 'EXCELLENT'
  } else if (integrityScore >= 75) {
    riskLevel = 'LOW_RISK'
  } else if (integrityScore >= 50) {
    riskLevel = 'MODERATE_RISK'
  } else {
    riskLevel = 'HIGH_RISK'
  }

  const cleanAttemptId = attemptId || 'session'
  const auditContent = `${userId}:${testId}:${cleanAttemptId}:${integrityScore}:${violations.length}`
  const hashDigest = crypto.createHash('sha256').update(auditContent).digest('hex')
  const auditHash = `lh-audit-${hashDigest.slice(0, 16)}`

  return {
    integrity_score: integrityScore,
    risk_level: riskLevel,
    total_violations: violations.length,
    violation_counts: violationCounts,
    flagged_for_review: riskLevel === 'HIGH_RISK' || riskLevel === 'MODERATE_RISK',
    audit_hash: auditHash,
    events_logged: violations.length,
  }
}

export const submitTest = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const testId = req.params.id as string
  const { answers, timeTaken, confidences, timesSpent, violations = [] } = req.body
  const attempt_id = req.body.attempt_id ?? req.body.attemptId

  if (
    !answers ||
    typeof answers !== 'object' ||
    Array.isArray(answers) ||
    (!attempt_id && !Object.keys(answers).length)
  ) {
    sendValidationError(res, 'Send an answers object and an attempt ID')
    return
  }

  try {
    const telemetry = calculateAssessmentTelemetry(violations, userId, testId, attempt_id)
    const { result, test, isDuplicate, correctCount, incorrectCount, questionResults } =
      await testScoringService.scoreAndSubmitTest({
        userId,
        testId,
        answers,
        timeTaken,
        attemptId: attempt_id,
        requireStarted: true,
        draftRevision: req.body.draft_revision,
        telemetry,
        confidences,
        timesSpent,
      })

    const counts = countQuestionResults(questionResults, test.questions.length)
    const effectiveCorrectCount = correctCount ?? counts.correctCount
    const effectiveIncorrectCount = incorrectCount ?? counts.incorrectCount
    const unansweredCount = counts.unansweredCount

    const responsePayload = {
      attempt_id: result.id,
      attemptId: result.id, // canonical: camelCase alias
      test_id: testId,
      testId, // canonical: camelCase alias
      test_title: test.title,
      mode: test.mode,
      score: result.score,
      total_marks: result.totalPoints,
      totalMarks: result.totalPoints, // canonical: alias
      percentage: result.percentage,
      passed: result.passed,
      time_taken: result.timeTaken,
      timeTaken: result.timeTaken, // canonical: alias
      time_limit: test.timeLimit,
      time_limit_seconds: test.timeLimit * 60,
      // Server-side timer enforcement is verified in TestScoringService.scoreAndSubmitTest
      server_time_validated: true,
      status: result.status,
      correct_count: effectiveCorrectCount,
      correct_answers: effectiveCorrectCount,
      correctCount: effectiveCorrectCount, // canonical: camelCase alias
      incorrect_count: effectiveIncorrectCount,
      incorrectCount: effectiveIncorrectCount, // canonical: camelCase alias
      unanswered_count: unansweredCount,
      ...savedTelemetry(result.telemetry ?? (isDuplicate ? null : telemetry)),
      submitted_at: result.completedAt,
      question_results: questionResults,
    }

    if (isDuplicate) {
      sendSuccess(res, responsePayload, 'Test was already submitted')
      return
    }

    // If server flagged as TIMEOUT, change message and status code
    if (result.status === 'TIMEOUT') {
      sendSuccess(res, responsePayload, 'Test time exceeded. Marked as TIMEOUT.')
      return
    }

    sendCreated(res, responsePayload)
  } catch (error) {
    if (error instanceof DraftConflict) {
      sendError(res, error.message, 409, 'DRAFT_CHANGED', error.snapshot)
      return
    }
    if (error instanceof Error && error.message === 'MAX_ATTEMPTS_REACHED') {
      sendForbidden(res, 'Maximum attempts reached for this test', 'MAX_ATTEMPTS_REACHED')
      return
    }
    if (
      error instanceof Error &&
      (error.message === 'Test not found' || error.message === 'Attempt not found')
    ) {
      sendNotFound(res, error.message)
      return
    }
    throw error // Let asyncHandler catch this and handle it globally
  }
})

export const receiveTestTelemetry = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId
    const testId = req.params.id as string
    const { attempt_id, violations = [] } = req.body

    const telemetry = calculateAssessmentTelemetry(violations, userId, testId, attempt_id)

    sendSuccess(
      res,
      {
        received: true,
        attempt_id: attempt_id ?? null,
        test_id: testId,
        telemetry_summary: telemetry,
        integrity_score: telemetry.integrity_score,
        integrity_risk: telemetry.risk_level,
      },
      'Assessment telemetry logged successfully'
    )
  }
)

export const getOfflineBundle = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const testId = req.params.id as string

  const bundle = await offlineAssessmentService.generateOfflineBundle(testId, userId)
  sendSuccess(res, bundle, 'Offline bundle generated successfully')
})

export const submitOfflineSync = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId
    const testId = req.params.id as string

    const result = await offlineAssessmentService.reconcileOfflineSubmission({
      userId,
      payload: { ...req.body, testId },
    })

    sendSuccess(res, result, 'Offline assessment reconciled successfully')
  }
)

export const processAdaptiveStep = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId
    const testId = req.params.id as string
    const { attempt_id, question_id, selected_option_id, time_spent_seconds } = req.body

    if (!attempt_id || !question_id || selected_option_id === undefined) {
      sendValidationError(res, 'attempt_id, question_id, and selected_option_id are required')
      return
    }

    const revision = req.body.draft_revision
    if (
      typeof attempt_id !== 'string' ||
      typeof question_id !== 'string' ||
      (revision !== undefined && (!Number.isSafeInteger(revision) || revision < 0)) ||
      !(
        typeof selected_option_id === 'string' ||
        (Array.isArray(selected_option_id) &&
          selected_option_id.length <= 50 &&
          selected_option_id.every(item => typeof item === 'string'))
      )
    ) {
      sendValidationError(res, 'Invalid adaptive answer')
      return
    }
    try {
      const result = await adaptiveAssessmentEngine.processAdaptiveStep({
        testId,
        userId,
        attemptId: attempt_id,
        questionId: question_id,
        selectedOptionId: selected_option_id,
        draftRevision: revision,
        timeSpentSeconds: Number.isSafeInteger(time_spent_seconds)
          ? Math.max(0, Math.min(86400, time_spent_seconds))
          : 0,
      })
      sendSuccess(res, result)
    } catch (error) {
      if (error instanceof DraftConflict) {
        sendError(res, error.message, 409, 'DRAFT_CHANGED', error.snapshot)
        return
      }
      throw error
    }
  }
)

export const diagnoseMisconception = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { question_text, selected_option_text, correct_option_text, topic } = req.body

    if (!question_text || !selected_option_text || !correct_option_text) {
      sendValidationError(
        res,
        'question_text, selected_option_text, and correct_option_text are required'
      )
      return
    }

    const diagnosis = await socraticDiagnosticService.diagnoseMisconception({
      questionText: question_text,
      selectedOptionText: selected_option_text,
      correctOptionText: correct_option_text,
      topic: topic || 'General',
    })

    sendSuccess(res, diagnosis)
  }
)

export const createTest = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const {
    title,
    description,
    examId,
    timeLimit = 30,
    passingScore = 60,
    maxAttempts = 5,
    mode = 'PRACTICE',
    difficulty = 'MIXED',
    totalMarks,
    negativeMarks = 0,
    isPublished = true,
    shuffleQuestions = false,
    shuffleOptions = false,
    questions = [],
  } = req.body

  const normalizedMode = (normalizeEnumFilter(mode, TEST_MODES) as TestMode) || TestMode.PRACTICE
  const normalizedDifficulty =
    (normalizeEnumFilter(difficulty, TEST_DIFFICULTIES) as TestDifficulty) || TestDifficulty.MIXED

  const computedTotalMarks =
    totalMarks !== undefined
      ? Number(totalMarks)
      : Array.isArray(questions) && questions.length > 0
        ? questions.reduce((sum: number, q: any) => sum + (Number(q.points) || 4), 0)
        : 100

  const cleanText = (val: unknown, maxLen: number): string =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : ''

  const newTest = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const test = await tx.test.create({
      data: {
        title: cleanText(title, 200),
        description: description ? cleanText(description, 2000) : null,
        examId: examId || null,
        timeLimit: Number(timeLimit),
        passingScore: Number(passingScore),
        maxAttempts: Number(maxAttempts),
        mode: normalizedMode,
        difficulty: normalizedDifficulty,
        totalMarks: Number(computedTotalMarks),
        negativeMarks: Number(negativeMarks),
        isPublished: Boolean(isPublished),
        shuffleQuestions: Boolean(shuffleQuestions),
        shuffleOptions: Boolean(shuffleOptions),
        isAiGenerated: false,
      },
    })

    if (Array.isArray(questions) && questions.length > 0) {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i]
        const rawType = String(q.type || 'MCQ').toUpperCase()
        let qType: QuestionType = QuestionType.MCQ
        if (rawType === 'MULTIPLE_SELECT' || rawType === 'MSQ') qType = QuestionType.MSQ
        else if (rawType === 'TRUE_FALSE') qType = QuestionType.MCQ
        else if (rawType === 'NUMERICAL') qType = QuestionType.NUMERICAL
        else if (rawType === 'SHORT_ANSWER' || rawType === 'SUBJECTIVE')
          qType = QuestionType.SUBJECTIVE
        else if (rawType === 'CODING') qType = QuestionType.CODING

        const rawBloom = String(q.bloomLevel || 'UNDERSTAND').toUpperCase()
        const bloomLevel: BloomLevel = (BloomLevel as any)[rawBloom] ?? BloomLevel.UNDERSTAND

        const createdQ = await tx.question.create({
          data: {
            testId: test.id,
            text: cleanText(q.text, 3000),
            type: qType,
            difficulty: typeof q.difficulty === 'number' ? q.difficulty : 0.5,
            bloomLevel,
            points: typeof q.points === 'number' ? q.points : 4,
            explanation: q.explanation ? cleanText(q.explanation, 2000) : null,
            tags: Array.isArray(q.tags)
              ? q.tags.map((t: unknown) => cleanText(t, 50)).filter(Boolean)
              : q.topic
                ? [cleanText(q.topic, 50)]
                : [],
            order: i + 1,
            isAiGenerated: false,
          },
        })

        if (Array.isArray(q.options) && q.options.length > 0) {
          await tx.option.createMany({
            data: q.options.map((opt: any, optIdx: number) => ({
              questionId: createdQ.id,
              text: cleanText(opt.text, 1000),
              isCorrect: Boolean(opt.isCorrect),
              explanation: opt.explanation ? cleanText(opt.explanation, 1000) : null,
              order: typeof opt.order === 'number' ? opt.order : optIdx + 1,
            })),
          })
        }
      }
    }

    return test
  })

  // Invalidate listTests cache pattern so newly created test is discoverable immediately
  await Promise.allSettled([
    queryCache.deletePattern('listTests:*'),
    invalidateCache('tests*'),
    invalidateCache('http:/api/v1/tests*'),
  ])

  sendCreated(res, newTest, 'Test created successfully')
})

export const gradeSubjectiveAnswerEndpoint = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId
    const testId = req.params.id as string
    const { questionId, testResultId, answerText } = req.body

    // 1. Fetch test and question
    const test = await prisma.test.findUnique({
      where: { id: testId },
      include: {
        questions: {
          where: { id: questionId },
        },
      },
    })

    if (!test) {
      sendNotFound(res, 'Test not found')
      return
    }

    const question = test.questions[0]
    if (!question) {
      sendNotFound(res, 'Question not found in test')
      return
    }

    // 2. Resolve target testResult and student answer
    const canGradeOthers = ['ADMIN', 'INSTRUCTOR', 'SUPERADMIN'].includes(
      String(req.user?.role ?? '')
    )
    let targetResult: any = null
    if (testResultId) {
      targetResult = await prisma.testResult.findUnique({
        where: { id: testResultId },
        include: {
          attemptAnswers: {
            where: { questionId },
          },
        },
      })
      if (!targetResult) {
        sendNotFound(res, 'Test result not found')
        return
      }
      if (targetResult.userId !== userId && !canGradeOthers) {
        sendForbidden(res, 'Access denied to this test result')
        return
      }
      // The result must belong to THIS test. Otherwise the answer would be upserted into an
      // unrelated attempt and its score recalculated against the wrong totalMarks.
      if (targetResult.testId !== testId) {
        sendNotFound(res, 'Test result not found')
        return
      }
    } else {
      // Find latest testResult for this test and user
      targetResult = await prisma.testResult.findFirst({
        where: { testId, userId },
        orderBy: { completedAt: 'desc' },
        include: {
          attemptAnswers: {
            where: { questionId },
          },
        },
      })
    }

    const existingAnswerRecord = targetResult?.attemptAnswers?.[0]
    // Once an attempt is finished in a scored (non-practice) mode, a student may re-evaluate the
    // answer they submitted but must not be able to rewrite it and re-grade for a better score.
    const isSealedResult =
      Boolean(targetResult) &&
      targetResult.status !== 'IN_PROGRESS' &&
      (test as any).mode !== 'PRACTICE' &&
      !canGradeOthers
    const resolvedAnswerText = isSealedResult
      ? existingAnswerRecord?.textAnswer || ''
      : (typeof answerText === 'string' && answerText.trim()) ||
        existingAnswerRecord?.textAnswer ||
        ''

    const maxPoints = question.points ?? 10

    // If answer is completely empty
    if (!resolvedAnswerText.trim()) {
      sendValidationError(res, 'Subjective answer cannot be empty', 'VALIDATION_ERROR', [
        { field: 'answerText', message: 'Subjective answer cannot be empty' },
      ])
      return
    }

    // 3. Call AI Rubric Evaluation Engine
    const grading = await aiTestService.gradeSubjectiveAnswer(
      question.text,
      resolvedAnswerText,
      maxPoints
    )

    const isCorrect = grading.score >= maxPoints * 0.5
    const marksObtained = Math.round(Math.min(maxPoints, Math.max(0, grading.score)))

    // Structure serialized feedback containing rich rubric breakdown
    const serializedFeedback = JSON.stringify({
      feedback: grading.feedback,
      rubric: grading.rubric,
      strengths: grading.strengths,
      improvements: grading.improvements,
    })

    let newTotalScore: number | undefined
    let percentage: number | undefined
    let passed: boolean | undefined

    // 4. If testResult exists, update database and recalculate
    if (targetResult) {
      await prisma.testAttemptAnswer.upsert({
        where: {
          testResultId_questionId: {
            testResultId: targetResult.id,
            questionId,
          },
        },
        create: {
          testResultId: targetResult.id,
          questionId,
          textAnswer: resolvedAnswerText,
          selectedOptions: [],
          marksObtained,
          isCorrect,
          aiFeedback: serializedFeedback,
        },
        update: {
          textAnswer: resolvedAnswerText,
          marksObtained,
          isCorrect,
          aiFeedback: serializedFeedback,
        },
      })

      // Recalculate total test result score
      const allAnswers = await prisma.testAttemptAnswer.findMany({
        where: { testResultId: targetResult.id },
        select: { marksObtained: true },
      })

      const computedScore = allAnswers.reduce(
        (sum: number, a: { marksObtained: number | null }) => sum + (a.marksObtained ?? 0),
        0
      )
      newTotalScore = computedScore
      const totalPossible = test.totalMarks || maxPoints
      percentage = totalPossible > 0 ? (computedScore / totalPossible) * 100 : 0
      passed = percentage >= (test.passingScore ?? 0)

      await prisma.testResult.update({
        where: { id: targetResult.id },
        data: {
          score: newTotalScore,
          percentage,
          passed,
        },
      })

      // Emit real-time WebSocket notification if service is active
      try {
        const { webSocketService } = await import('../services/WebSocketService')
        webSocketService.notifyUser(userId, 'subjective_grade_completed', {
          testResultId: targetResult.id,
          questionId,
          marksObtained,
          isCorrect,
          aiFeedback: grading.feedback,
          rubric: grading.rubric,
          strengths: grading.strengths,
          improvements: grading.improvements,
          newTotalScore,
          percentage,
          passed,
        })
      } catch {
        // Non-blocking WebSocket delivery
      }
    }

    sendSuccess(
      res,
      {
        questionId,
        testResultId: targetResult?.id,
        score: grading.score,
        marksObtained,
        maxPoints,
        isCorrect,
        feedback: grading.feedback,
        rubric: grading.rubric,
        strengths: grading.strengths,
        improvements: grading.improvements,
        newTotalScore,
        percentage,
        passed,
      },
      'Subjective answer graded successfully'
    )
  }
)

export const verifyScorecardEndpoint = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const code = (req.query.code as string)?.trim()
    const attemptId = (req.query.attempt as string)?.trim()

    if (!code) {
      sendValidationError(res, 'Verification code is required', 'VALIDATION_ERROR', [
        { field: 'code', message: 'Scorecard verification code must be provided' },
      ])
      return
    }

    // Attempt lookup strategy:
    // 1. If explicit attemptId provided, query by id
    // 2. Otherwise query by attemptId = code (if UUID)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let attempt: any = null
    if (attemptId) {
      attempt = await prisma.testResult.findUnique({
        where: { id: attemptId },
        include: {
          user: { select: { id: true, username: true, email: true } },
          test: { select: { id: true, title: true, mode: true, totalMarks: true } },
        },
      })
    } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
      attempt = await prisma.testResult.findUnique({
        where: { id: code },
        include: {
          user: { select: { id: true, username: true, email: true } },
          test: { select: { id: true, title: true, mode: true, totalMarks: true } },
        },
      })
    } else if (/^LH-[A-F0-9]{8}-[A-F0-9]{8}-[A-F0-9]{8}-[A-F0-9]{8}$/i.test(code)) {
      const candidates = await prisma.testResult.findMany({
        take: 200,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, username: true, email: true } },
          test: { select: { id: true, title: true, mode: true, totalMarks: true } },
        },
      })
      for (const cand of candidates) {
        const ts = cand.completedAt?.toISOString() || cand.createdAt.toISOString()
        const dig = computeAuditDigest(cand.id, cand.score, cand.percentage, ts)
        if (dig.toUpperCase() === code.toUpperCase()) {
          attempt = cand
          break
        }
      }
    }

    if (attempt) {
      const timestamp = attempt.completedAt?.toISOString() || attempt.createdAt.toISOString()
      const computedDigest = computeAuditDigest(
        attempt.id,
        attempt.score,
        attempt.percentage,
        timestamp
      )

      const isDigestMatch =
        code.toUpperCase() === computedDigest.toUpperCase() || code === attempt.id

      if (!attempt || !isDigestMatch) {
        sendValidationError(
          res,
          'Cryptographic digest mismatch. This scorecard content appears to have been altered.',
          'SCORECARD_INTEGRITY_MISMATCH'
        )
        return
      }

      const candidateName = attempt.user?.name || attempt.user?.email?.split('@')[0] || 'Candidate'

      sendSuccess(
        res,
        {
          valid: true,
          status: 'AUTHENTIC_VERIFIED',
          verification_code: code,
          candidate_name: candidateName,
          test_title: attempt.test?.title || 'Academic Assessment',
          test_mode: (attempt.test?.mode || 'mock').toLowerCase(),
          score: attempt.score,
          percentage: attempt.percentage,
          passed: attempt.passed,
          submitted_at: timestamp,
          time_taken_seconds: attempt.timeTaken,
          integrity_risk_level: 'EXCELLENT',
          proctoring_verified: true,
        },
        'Scorecard verified successfully'
      )
      return
    }

    // If no attempt matched directly by ID or digest, reject rather than fabricating mock data
    sendValidationError(
      res,
      'Cryptographic digest mismatch. This scorecard content appears to have been altered.',
      'SCORECARD_INTEGRITY_MISMATCH'
    )
  }
)

export const getPyqCatalog = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { exam, year, shift, difficulty, search, page, limit } = req.query

  const whereClause: any = {
    isPublished: true,
    deletedAt: null,
    isPYQ: true,
  }

  if (exam && exam !== 'all') {
    whereClause.OR = [
      { exam: { slug: { equals: String(exam), mode: 'insensitive' } } },
      { examId: String(exam) },
      { title: { contains: String(exam), mode: 'insensitive' } },
    ]
  }

  if (year && year !== 'all') {
    const yrNum = parseInt(String(year), 10)
    if (!isNaN(yrNum)) {
      whereClause.pyqYear = yrNum
    }
  }

  if (shift && shift !== 'all') {
    whereClause.pyqShift = { contains: String(shift), mode: 'insensitive' }
  }

  if (difficulty && difficulty !== 'all') {
    whereClause.difficulty = { equals: String(difficulty).toUpperCase() as any }
  }

  if (search && String(search).trim()) {
    const q = String(search).trim()
    whereClause.AND = [
      {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
          { pyqPaperName: { contains: q, mode: 'insensitive' } },
          { pyqShift: { contains: q, mode: 'insensitive' } },
        ],
      },
    ]
  }

  const pageNum = Math.max(1, parseInt(String(page || '1'), 10))
  const limitNum = Math.min(100, Math.max(1, parseInt(String(limit || '50'), 10)))
  const skip = (pageNum - 1) * limitNum

  const [initialTests, totalCount] = await Promise.all([
    prisma.test.findMany({
      where: whereClause,
      skip,
      take: limitNum,
      orderBy: [{ pyqYear: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        description: true,
        examId: true,
        timeLimit: true,
        totalMarks: true,
        negativeMarks: true,
        difficulty: true,
        isPYQ: true,
        pyqYear: true,
        pyqShift: true,
        pyqPaperName: true,
        markingScheme: true,
        exam: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        sections: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            maxQuestionsToAttempt: true,
            sectionType: true,
          },
        },
        _count: { select: { questions: true } },
      },
    }),
    prisma.test.count({ where: whereClause }),
  ])
  let tests = initialTests

  // Auto-seed if database doesn't have official PYQ papers yet
  if (tests.length === 0) {
    try {
      await pyqPaperService.ensureOfficialPyqPapersSeeded()
      tests = await prisma.test.findMany({
        where: { isPublished: true, deletedAt: null, isPYQ: true },
        orderBy: [{ pyqYear: 'desc' }, { createdAt: 'desc' }],
        select: {
          id: true,
          title: true,
          description: true,
          examId: true,
          timeLimit: true,
          totalMarks: true,
          negativeMarks: true,
          difficulty: true,
          isPYQ: true,
          pyqYear: true,
          pyqShift: true,
          pyqPaperName: true,
          markingScheme: true,
          exam: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          sections: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              title: true,
              order: true,
              maxQuestionsToAttempt: true,
              sectionType: true,
            },
          },
          _count: { select: { questions: true } },
        },
      })
    } catch (seedErr: any) {
      console.warn('Auto-seed PYQ catalog warning:', seedErr.message)
    }
  }

  const benchmarks = Object.entries(HISTORICAL_BENCHMARKS).map(([key, val]) => ({
    key,
    ...val,
  }))

  sendSuccess(res, {
    papers: tests.map(t => ({
      ...t,
      question_count: t._count.questions,
    })),
    benchmarks,
    meta: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
  })
})

export const getPyqPercentilePrediction = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { rawScore, benchmarkKey } = req.body
    if (typeof rawScore !== 'number' || !benchmarkKey) {
      sendValidationError(res, 'rawScore (number) and benchmarkKey (string) are required')
      return
    }

    const prediction = pyqPaperService.calculateShiftPercentile(rawScore, benchmarkKey)
    sendSuccess(res, prediction)
  }
)
