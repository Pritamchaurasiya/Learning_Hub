import crypto from 'node:crypto'
import { Request, Response } from 'express'
import { prisma } from '../prismaClient'
import { asyncHandler } from '../utils/errorHandler'
import { sendSuccess, sendNotFound, sendValidationError, sendError } from '../utils/responseHelper'
import { getPaginationParams, createPaginatedResponse } from '../utils/pagination'
import { cacheService } from '../services/CacheService'
import { Prisma, DifficultyLevel } from '@prisma/client'
import logger from '../utils/logger'
import { CodeSandboxService } from '../services/CodeSandboxService'
import { growthEngineService } from '../services/GrowthEngineService'

const ALLOWED_LANGUAGES = new Set([
  'python',
  'python3',
  'javascript',
  'js',
  'node',
  'typescript',
  'ts',
  'java',
  'cpp',
  'c++',
  'c',
  'go',
  'rust',
])
// Support both UI labels (EASY/MEDIUM/HARD) and Prisma DifficultyLevel enum names.
const DIFFICULTY_FILTER_MAP: Record<string, DifficultyLevel> = {
  EASY: 'BEGINNER',
  MEDIUM: 'INTERMEDIATE',
  HARD: 'ADVANCED',
  BEGINNER: 'BEGINNER',
  INTERMEDIATE: 'INTERMEDIATE',
  ADVANCED: 'ADVANCED',
  EXPERT: 'EXPERT',
}
const ALLOWED_STATUSES = new Set<string>(['ALL', 'SOLVED', 'ATTEMPTED', 'UNATTEMPTED'])
const MAX_SEARCH_LEN = 200
const MAX_CUSTOM_INPUT_LEN = 10_000

function mapExecutionStatus(status: string): string {
  switch (status) {
    case 'accepted':
      return 'ACCEPTED'
    case 'wrong_answer':
      return 'WRONG_ANSWER'
    case 'compilation_error':
      return 'COMPILATION_ERROR'
    case 'time_limit_exceeded':
      return 'TIME_LIMIT_EXCEEDED'
    // Prisma SubmissionStatus enum does not yet contain MEMORY_LIMIT_EXCEEDED.
    case 'memory_limit_exceeded':
    default:
      return 'RUNTIME_ERROR'
  }
}

export const listProblems = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { difficulty, search, status } = req.query
  const { page: rawPage, limit } = getPaginationParams(req.query)
  const page = Math.min(100_000, Math.max(1, rawPage))
  const skip = (page - 1) * limit
  const userId = req.user?.userId

  if (Array.isArray(difficulty) || Array.isArray(status)) {
    sendValidationError(res, 'difficulty and status filters must be single values')
    return
  }

  const rawDifficulty = typeof difficulty === 'string' ? difficulty.trim().toUpperCase() : undefined
  const mappedDifficulty =
    rawDifficulty && rawDifficulty !== 'ALL' ? DIFFICULTY_FILTER_MAP[rawDifficulty] : undefined
  if (rawDifficulty && rawDifficulty !== 'ALL' && !mappedDifficulty) {
    sendValidationError(
      res,
      'Invalid difficulty filter. Expected EASY, MEDIUM, HARD, BEGINNER, INTERMEDIATE, ADVANCED, EXPERT, or ALL.'
    )
    return
  }

  const normStatus = typeof status === 'string' ? status.trim().toUpperCase() : undefined
  if (normStatus && !ALLOWED_STATUSES.has(normStatus)) {
    sendValidationError(
      res,
      'Invalid status filter. Expected SOLVED, ATTEMPTED, UNATTEMPTED, or ALL.'
    )
    return
  }

  const normSearch = typeof search === 'string' ? search.trim().slice(0, MAX_SEARCH_LEN) : undefined

  // Bounded SHA-256 filter digest prevents unbounded search strings from exhausting cache keys.
  const filterDigest = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        difficulty: mappedDifficulty ?? 'ALL',
        search: normSearch ?? '',
        status: userId ? (normStatus ?? 'ALL') : 'ALL',
        page,
        limit,
      })
    )
    .digest('hex')
    .slice(0, 24)
  const scope = userId ? `user:${userId}` : 'anonymous'
  const cacheKey = cacheService.generateKey('problems', scope, filterDigest)
  const cachedData = await cacheService.get<any>(cacheKey)

  if (cachedData) {
    sendSuccess(res, cachedData.data, undefined, 200, cachedData.meta)
    return
  }

  const where: Prisma.ProblemWhereInput = { deletedAt: null }

  if (mappedDifficulty) {
    where.difficulty = mappedDifficulty
  }

  if (normSearch) {
    where.OR = [
      { title: { contains: normSearch, mode: 'insensitive' } },
      { description: { contains: normSearch, mode: 'insensitive' } },
      { category: { contains: normSearch, mode: 'insensitive' } },
    ]
  }

  if (normStatus && normStatus !== 'ALL' && userId) {
    if (normStatus === 'SOLVED') {
      where.submissions = { some: { userId, status: 'ACCEPTED' } }
    } else if (normStatus === 'ATTEMPTED') {
      where.submissions = { some: { userId } }
    } else if (normStatus === 'UNATTEMPTED') {
      where.submissions = { none: { userId } }
    }
  }

  // Read-only pagination does not need an interactive DB transaction; Promise.all avoids
  // Prisma P2028 transaction-start timeouts under Neon serverless cold-starts/pooling.
  const [total, problems] = await Promise.all([
    prisma.problem.count({ where }),
    prisma.problem.findMany({
      where,
      skip,
      take: limit,
      orderBy: { points: 'asc' },
    }),
  ])

  // Attach user status via O(P+S) map using distinct (problemId, status) rows
  let mappedProblems = problems as any[]
  if (userId && problems.length > 0) {
    const userSubmissions = await prisma.problemSubmission.findMany({
      where: { userId, problemId: { in: problems.map((p: any) => p.id) } },
      select: { problemId: true, status: true },
      distinct: ['problemId', 'status'],
      take: Math.max(100, problems.length * 10),
    })

    const statusByProblem = new Map<string, 'SOLVED' | 'ATTEMPTED'>()
    for (const s of userSubmissions) {
      if (s.status === 'ACCEPTED') {
        statusByProblem.set(s.problemId, 'SOLVED')
      } else if (!statusByProblem.has(s.problemId)) {
        statusByProblem.set(s.problemId, 'ATTEMPTED')
      }
    }

    mappedProblems = problems.map((p: any) => ({
      ...p,
      user_status: statusByProblem.get(p.id) ?? 'UNATTEMPTED',
    }))
  } else {
    mappedProblems = problems.map((p: any) => ({ ...p, user_status: 'UNATTEMPTED' }))
  }

  const paginatedResult = createPaginatedResponse(mappedProblems, total, page, limit)

  await cacheService.set(cacheKey, { data: paginatedResult.data, meta: paginatedResult.meta }, 300) // Cache for 5 mins

  sendSuccess(res, paginatedResult.data, undefined, 200, paginatedResult.meta)
})

export const getProblem = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const slug = req.params.slug as string

  const cacheKey = cacheService.generateKey('problem', slug)
  const cachedData = await cacheService.get<any>(cacheKey)

  if (cachedData) {
    sendSuccess(res, cachedData)
    return
  }

  const problem = await prisma.problem.findFirst({
    where: { slug, deletedAt: null },
    select: {
      id: true,
      slug: true,
      title: true,
      description: true,
      difficulty: true,
      category: true,
      tags: true,
      points: true,
      starterCode: true,
      createdAt: true,
      updatedAt: true,
    },
  })

  if (!problem) {
    sendNotFound(res, 'Problem not found')
    return
  }

  await cacheService.set(cacheKey, problem, 600) // Cache for 10 mins
  sendSuccess(res, problem)
})

export const runSolution = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const problemId = req.params.id as string
  const { code, language, customInput } = req.body

  const resolvedLanguage = typeof language === 'string' && language ? language : 'javascript'
  if (typeof code !== 'string' || code.length === 0 || code.length > 100_000) {
    sendValidationError(res, 'Code must be 1-100000 chars')
    return
  }
  if (resolvedLanguage.length > 32 || !ALLOWED_LANGUAGES.has(resolvedLanguage.toLowerCase())) {
    sendValidationError(res, 'Unsupported language')
    return
  }
  if (typeof customInput === 'string' && customInput.length > MAX_CUSTOM_INPUT_LEN) {
    sendValidationError(res, 'customInput must be at most 10000 chars')
    return
  }

  let problem = await prisma.problem.findFirst({ where: { id: problemId, deletedAt: null } })
  if (!problem) {
    problem = await prisma.problem.findFirst({ where: { slug: problemId, deletedAt: null } })
  }
  if (!problem) {
    sendNotFound(res, 'Problem not found')
    return
  }

  let testCases = []
  if (problem.testCases) {
    try {
      testCases = JSON.parse(problem.testCases)
    } catch (e) {
      logger.error(
        `Failed to parse test cases for problem ${problemId}`,
        e instanceof Error ? e : new Error(String(e))
      )
    }
  }

  if (!Array.isArray(testCases) || testCases.length === 0) {
    testCases = [{ input: '', output: '' }]
  }

  // If user provided a custom test input, run against it; otherwise use the first 1-2 sample test cases
  const isCustomInput = typeof customInput === 'string' && customInput.trim().length > 0
  const sampleTestCases = isCustomInput
    ? [{ input: customInput.trim(), output: '' }]
    : testCases.slice(0, Math.min(testCases.length, 2))

  const executionResult = await CodeSandboxService.execute({
    code,
    language: resolvedLanguage,
    testCases: sampleTestCases,
    timeLimit: 5000,
    memoryLimit: 256,
  })

  const status = mapExecutionStatus(executionResult.status)

  sendSuccess(res, {
    id: `run-${Date.now()}`,
    problem: problem.id,
    problemId: problem.id,
    code,
    language: resolvedLanguage,
    is_custom_input: isCustomInput,
    status,
    passed_tests: executionResult.testCasesPassed,
    total_tests: executionResult.testCasesTotal,
    execution_time_ms: executionResult.executionTime,
    memory_kb: executionResult.memoryUsed,
    feedback:
      executionResult.message ||
      (isCustomInput
        ? 'Custom Testcase executed successfully.'
        : status === 'ACCEPTED'
          ? 'Sample Test Cases Passed! You are ready to Submit.'
          : `Sample test execution returned ${status}`),
    output: executionResult.output || '',
    created_at: new Date().toISOString(),
  })
})

export const submitSolution = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const problemId = req.params.id as string
  const { code, language } = req.body
  const userId = req.user!.userId

  if (typeof code !== 'string' || code.length === 0 || code.length > 100_000) {
    sendValidationError(res, 'Code must be 1-100000 chars')
    return
  }
  if (
    typeof language !== 'string' ||
    language.length === 0 ||
    language.length > 32 ||
    !ALLOWED_LANGUAGES.has(language.toLowerCase())
  ) {
    sendValidationError(res, 'Unsupported language')
    return
  }

  let problem = await prisma.problem.findFirst({ where: { id: problemId, deletedAt: null } })
  if (!problem) {
    problem = await prisma.problem.findFirst({ where: { slug: problemId, deletedAt: null } })
  }
  if (!problem) {
    sendNotFound(res, 'Problem not found')
    return
  }

  let testCases: unknown = []
  if (problem.testCases) {
    try {
      testCases = JSON.parse(problem.testCases)
    } catch (e) {
      logger.error(
        `Failed to parse test cases for problem ${problemId}`,
        e instanceof Error ? e : new Error(String(e))
      )
      sendError(res, 'Problem test cases are temporarily unavailable', 422, 'TEST_CASES_MISSING')
      return
    }
  }

  if (!Array.isArray(testCases) || testCases.length === 0) {
    // Fail closed rather than running an empty test case and awarding full points.
    sendError(res, 'Problem test cases are not configured', 422, 'TEST_CASES_MISSING')
    return
  }

  const executionResult = await CodeSandboxService.execute({
    code,
    language,
    testCases,
    timeLimit: 5000,
    memoryLimit: 256,
  })

  const status = mapExecutionStatus(executionResult.status)

  const executionTime = executionResult.executionTime
  const memoryUsed = executionResult.memoryUsed
  const score =
    status === 'ACCEPTED'
      ? problem.points
      : executionResult.testCasesTotal === 0
        ? 0
        : Math.floor(
            problem.points * (executionResult.testCasesPassed / executionResult.testCasesTotal)
          )

  const result = await prisma.$transaction(async (tx: any) => {
    const submission = await tx.problemSubmission.create({
      data: {
        problemId: problem!.id,
        userId,
        code,
        language,
        status,
        score,
        executionTime,
        memoryUsed,
      },
    })

    if (status === 'ACCEPTED') {
      // FIRST-SOLVE ONLY: serialize concurrent ACCEPTED submissions per (user, problem)
      // inside the transaction to prevent TOCTOU double-XP awards.
      if (typeof tx.$executeRaw === 'function') {
        const lockKey = `problem-xp:${userId}:${problem!.id}`
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
      }
      const priorAccepted = await tx.problemSubmission.findFirst({
        where: { problemId: problem!.id, userId, status: 'ACCEPTED', id: { not: submission.id } },
        select: { id: true },
      })
      if (!priorAccepted) {
        await growthEngineService.awardXP(userId, 'practice_session', tx)
      }
    }

    return submission
  })

  // Invalidate only the submitting user's cached problem views instead of globally flushing all users.
  await cacheService.deletePattern(`problems:user:${userId}:*`)
  await cacheService.delete(cacheService.generateKey('dsaStats', userId))

  // Harmonized response supporting both DB submission properties and frontend workspace state
  sendSuccess(res, {
    ...result,
    problem: problem.id,
    passed_tests: executionResult.testCasesPassed,
    total_tests: executionResult.testCasesTotal,
    execution_time_ms: executionTime,
    memory_kb: memoryUsed,
    feedback:
      executionResult.message ||
      (status === 'ACCEPTED'
        ? 'Solution Accepted! All test cases passed.'
        : `Submission ${status}: ${executionResult.testCasesPassed}/${executionResult.testCasesTotal} test cases passed`),
    output: executionResult.output || '',
  })
})

export const getSubmissions = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const problemIdOrSlug = req.params.id as string
  const userId = req.user!.userId

  let problem = await prisma.problem.findFirst({
    where: { id: problemIdOrSlug, deletedAt: null },
    select: { id: true },
  })
  if (!problem) {
    problem = await prisma.problem.findFirst({
      where: { slug: problemIdOrSlug, deletedAt: null },
      select: { id: true },
    })
  }
  if (!problem) {
    sendNotFound(res, 'Problem not found')
    return
  }

  const submissions = await prisma.problemSubmission.findMany({
    where: { problemId: problem.id, userId },
    orderBy: { submittedAt: 'desc' },
    take: 100,
  })

  sendSuccess(res, submissions)
})
