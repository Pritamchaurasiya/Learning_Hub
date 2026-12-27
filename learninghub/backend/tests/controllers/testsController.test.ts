/**
 * Tests Controller — Integration Tests
 * Uses the global prisma mock from tests/setup.ts (jest-mock-extended mockDeep).
 */
import request from 'supertest'
import express, { Router } from 'express'
import { prisma } from '../../src/prismaClient'

jest.mock('../../src/utils/logger', () => {
  const mockLogger = {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    audit: jest.fn(),
    debug: jest.fn(),
  }
  return {
    __esModule: true,
    default: mockLogger,
    logger: mockLogger,
  }
})

jest.mock('../../src/services/GrowthEngineService', () => ({
  growthEngineService: {
    checkAndUpdateStreak: jest.fn().mockResolvedValue(true),
    checkAchievements: jest.fn().mockResolvedValue(true),
    updateDailyGoal: jest.fn().mockResolvedValue(true),
    calculateLevel: jest.fn().mockReturnValue(1),
    awardXP: jest.fn().mockResolvedValue({}),
    getUserStats: jest.fn().mockResolvedValue({}),
  },
}))

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    generateKey: jest.fn().mockReturnValue('mock-key'),
    coursesListKey: jest.fn().mockReturnValue('mock-key'),
    courseDetailsKey: jest.fn().mockReturnValue('mock-key'),
    courseKey: jest.fn().mockReturnValue('mock-key'),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    deletePattern: jest.fn().mockResolvedValue(undefined),
    invalidatePattern: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(true),
  },
}))

import {
  listTests,
  getTestDetails,
  startTest,
  lockTestSection,
  submitTest,
  getTestAttempts,
  autosaveTest,
  verifyScorecardEndpoint,
} from '../../src/controllers/testsController'
import { computeAuditDigest } from '../../src/utils/testsHelper'

// ─── App factory ──────────────────────────────────────────────────────────────
function makeApp(userId = 'user-123') {
  const app = express()
  app.use(express.json())
  app.use((req: any, _res: any, next: any) => {
    req.user = { userId, email: 'test@test.com', role: 'STUDENT' }
    next()
  })
  const r = Router()
  r.get('/tests', listTests)
  r.get('/tests/attempts', getTestAttempts) // static BEFORE /:id
  r.get('/tests/verify-scorecard', verifyScorecardEndpoint) // static BEFORE /:id
  r.get('/tests/:id', getTestDetails)
  r.post('/tests/:id/start', startTest)
  r.post('/tests/:id/lock-section', lockTestSection)
  r.post('/tests/:id/autosave', autosaveTest)
  r.post('/tests/:id/submit', submitTest)
  app.use('/api', r)
  return app
}

// ─── Shared fixtures ──────────────────────────────────────────────────────────
const Q1 = {
  id: 'q1',
  text: 'What is 2+2?',
  type: 'mcq',
  difficulty: 0.3,
  bloomLevel: 'remember',
  points: 10,
  order: 1,
  explanation: '4',
  options: [
    { id: 'o1', text: '3', isCorrect: false, order: 0 },
    { id: 'o2', text: '4', isCorrect: true, order: 1 },
  ],
}
const TEST = {
  id: 'test-1',
  title: 'Sample',
  description: 'desc',
  examId: 'e1',
  timeLimit: 30,
  passingScore: 60,
  totalMarks: 10,
  negativeMarks: 0,
  mode: 'mock',
  difficulty: 'medium',
  isPublished: true,
  isAiGenerated: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  _count: { questions: 1, results: 0 },
  questions: [Q1],
}

// ─── GET /tests ───────────────────────────────────────────────────────────────
describe('GET /tests', () => {
  it('returns 200 with test list', async () => {
    ;(prisma.test.count as jest.Mock).mockResolvedValue(1)
    ;(prisma.test.findMany as jest.Mock).mockResolvedValue([TEST])
    ;(prisma.testResult.groupBy as jest.Mock).mockResolvedValue([])

    const res = await request(makeApp()).get('/api/tests')
    expect(res.status).toBe(200)
    expect(res.body.data[0].id).toBe('test-1')
  })

  it('returns 500 on DB error', async () => {
    ;(prisma.test.count as jest.Mock).mockRejectedValue(new Error('DB down'))
    const res = await request(makeApp()).get('/api/tests')
    expect(res.status).toBe(500)
  })
})

// ─── GET /tests/:id ───────────────────────────────────────────────────────────
describe('GET /tests/:id', () => {
  it('returns 200 with quiz data', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    const res = await request(makeApp()).get('/api/tests/test-1')
    expect(res.status).toBe(200)
    expect(res.body.data.quiz.id).toBe('test-1')
    expect(res.body.data.quiz.total_questions).toBe(1)
    // getTestDetails does NOT return questions array (use startTest for that)
    expect(res.body.data.quiz).not.toHaveProperty('isCorrect')
  })

  it('returns 404 when not found', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(null)
    const res = await request(makeApp()).get('/api/tests/nope')
    expect(res.status).toBe(404)
  })
})

// ─── POST /tests/:id/start ────────────────────────────────────────────────────
describe('POST /tests/:id/start', () => {
  it('creates new attempt → 201', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    ;(prisma.testResult.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // no in-progress
      .mockResolvedValueOnce(null) // no previous (attempt #1)
    ;(prisma.testResult.create as jest.Mock).mockResolvedValue({ id: 'a1', attemptNumber: 1 })

    const res = await request(makeApp()).post('/api/tests/test-1/start')
    expect(res.status).toBe(201)
    expect(res.body.data.attempt_id).toBe('a1')
    expect(res.body.data.questions).toHaveLength(1)
  })

  it('resumes in-progress attempt → 200', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValueOnce({
      id: 'existing',
      attemptNumber: 1,
      completedAt: null,
      startedAt: new Date(),
      lockedSectionIds: ['section-chemistry'],
      attemptAnswers: [],
    })

    const res = await request(makeApp()).post('/api/tests/test-1/start')
    expect(res.status).toBe(200)
    expect(res.body.data.attempt_id).toBe('existing')
    expect(res.body.data.locked_section_ids).toEqual(['section-chemistry'])
    expect(prisma.testResult.create).not.toHaveBeenCalled()
  })

  it('returns 404 when test not found', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(null)
    const res = await request(makeApp()).post('/api/tests/bad/start')
    expect(res.status).toBe(404)
  })

  it('returns 403 when max attempts reached', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    ;(prisma.testResult.findFirst as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ attemptNumber: 3 })

    const res = await request(makeApp()).post('/api/tests/test-1/start')
    expect(res.status).toBe(403)
    expect(res.body.code).toBe('MAX_ATTEMPTS_REACHED')
  })

  it('retries on unique constraint violation (attemptNumber race condition)', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    ;(prisma.testResult.findFirst as jest.Mock)
      .mockResolvedValueOnce(null) // tx attempt 1: concurrent in-progress
      .mockResolvedValueOnce(null) // tx attempt 1: latestAttempt (attemptNumber = 1)
      .mockResolvedValueOnce(null) // tx attempt 2: concurrent in-progress
      .mockResolvedValueOnce({ attemptNumber: 1 }) // tx attempt 2: latestAttempt found attempt #1 -> next is #2!

    // First create fails with P2002, second succeeds
    const prismaError = new Error('P2002: Unique constraint violation') as any
    prismaError.code = 'P2002'

    const createMock = jest
      .fn()
      .mockRejectedValueOnce(prismaError)
      .mockResolvedValueOnce({ id: 'a1', attemptNumber: 1 })

    ;(prisma.testResult.create as jest.Mock) = createMock

    const res = await request(makeApp()).post('/api/tests/test-1/start')
    expect(res.status).toBe(201)
    expect(res.body.data.attempt_id).toBe('a1')
    expect(createMock).toHaveBeenCalledTimes(2)
    // Second call should have attemptNumber: 2
    expect(createMock.mock.calls[1][0].data.attemptNumber).toBe(2)
  })
})

// ─── POST /tests/:id/submit ───────────────────────────────────────────────────
describe('POST /tests/:id/submit', () => {
  // submitTest uses prisma.$transaction — mock it to run the callback with a tx proxy
  function mockTx(overrides: Record<string, jest.Mock> = {}) {
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'a1' }]),
        $executeRaw: jest.fn().mockResolvedValue(1),
        testResult: {
          findUnique: overrides.findUnique ?? jest.fn().mockResolvedValue(null),
          findFirst: overrides.findFirst ?? jest.fn().mockResolvedValue(null),
          update: overrides.update ?? jest.fn().mockResolvedValue({}),
          create: overrides.create ?? jest.fn().mockResolvedValue({}),
        },
        testAttemptAnswer: {
          createMany: jest.fn().mockResolvedValue({ count: 1 }),
          upsert: jest.fn().mockResolvedValue({}),
        },
        user: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'user-123', xp: 0, level: 1, streak: 0, longestStreak: 0 }),
          update: jest.fn().mockResolvedValue({}),
        },
        achievement: {
          findMany: jest.fn().mockResolvedValue([]),
        },
        userAchievement: {
          findMany: jest.fn().mockResolvedValue([]),
          createMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        topicPerformance: {
          findMany: jest.fn().mockResolvedValue([]),
        },
      }
      return cb(tx)
    })
  }

  it('scores correctly, passes, awards XP → 201', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(TEST)
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'a1',
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 120000),
      attemptNumber: 1,
    })
    const mockUpdate = jest.fn().mockResolvedValue({
      id: 'a1',
      score: 10,
      totalPoints: 10,
      percentage: 100,
      passed: true,
      timeTaken: 120,
      completedAt: new Date(),
      attemptNumber: 1,
      questionResults: '[]',
    })
    mockTx({
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', status: 'IN_PROGRESS' }),
      findUnique: jest.fn().mockResolvedValue({
        id: 'a1',
        status: 'IN_PROGRESS',
        score: 0,
        totalPoints: 0,
        percentage: 0,
        passed: false,
        timeTaken: 0,
        attemptNumber: 1,
      }),
      update: mockUpdate,
    })

    const res = await request(makeApp())
      .post('/api/tests/test-1/submit')
      .send({ answers: { q1: 'o2' }, timeTaken: 120, attempt_id: 'a1' })
    if (res.status === 500) console.error('TEXT:', res.text)
    expect(res.status).toBe(201)
    expect(res.body.data.passed).toBe(true)
    expect(res.body.data.correct_count).toBe(1)
    expect(res.body.data.incorrect_count).toBe(0)
  })

  it('applies negative marking for wrong answer → 201', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({ ...TEST, negativeMarks: 2 })
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'a1',
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 120000),
      attemptNumber: 1,
    })
    mockTx({
      findUnique: jest.fn().mockResolvedValue({
        id: 'a1',
        status: 'IN_PROGRESS',
        score: 0,
        totalPoints: 0,
        percentage: 0,
        passed: false,
        timeTaken: 0,
        attemptNumber: 1,
      }),
      update: jest.fn().mockResolvedValue({
        id: 'a1',
        score: 0,
        totalPoints: 10,
        percentage: 0,
        passed: false,
        timeTaken: 60,
        completedAt: new Date(),
        attemptNumber: 1,
        questionResults: '[]',
      }),
    })

    const res = await request(makeApp())
      .post('/api/tests/test-1/submit')
      .send({ answers: { q1: 'o1' }, timeTaken: 60, attempt_id: 'a1' })
    if (res.status === 500) console.error('TEXT:', res.text)
    expect(res.status).toBe(201)
    expect(res.body.data.incorrect_count).toBe(1)
    expect(res.body.data.passed).toBe(false)
  })

  it('returns 400 when answers missing', async () => {
    const res = await request(makeApp()).post('/api/tests/test-1/submit').send({ timeTaken: 60 })
    expect(res.status).toBe(400)
  })

  it('returns 404 when test not found', async () => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(null)
    const res = await request(makeApp())
      .post('/api/tests/bad/submit')
      .send({ answers: { q1: 'a' }, timeTaken: 0, attempt_id: 'a1' })
    if (res.status === 500) console.error('TEXT:', res.text)
    expect(res.status).toBe(404)
  })

  it('enforces server-side timer: marks TIMEOUT when over time limit', async () => {
    // 60-minute test (timeLimit: 60)
    const test60min = { ...TEST, timeLimit: 60 }
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(test60min)
    // Started 65 minutes ago — over time limit
    const startedAt = new Date(Date.now() - 65 * 60 * 1000)
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'a1',
      status: 'IN_PROGRESS',
      startedAt,
      attemptNumber: 1,
    })
    const mockUpdate = jest.fn().mockResolvedValue({
      id: 'a1',
      status: 'TIMEOUT',
      score: 5,
      totalPoints: 10,
      percentage: 50,
      passed: false,
      timeTaken: 65 * 60, // 65 minutes
      attemptNumber: 1,
      questionResults: '[]',
    })
    mockTx({
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', status: 'IN_PROGRESS', startedAt }),
      findUnique: jest.fn().mockResolvedValue({
        id: 'a1',
        status: 'IN_PROGRESS',
        score: 0,
        totalPoints: 0,
        percentage: 0,
        passed: false,
        timeTaken: 0,
        attemptNumber: 1,
        startedAt,
      }),
      update: mockUpdate,
    })

    // Cheater claims they took only 30 seconds (lie!)
    const res = await request(makeApp())
      .post('/api/tests/test-1/submit')
      .send({ answers: { q1: 'o2' }, timeTaken: 30, attempt_id: 'a1' })
    if (res.status === 500) console.error('TEXT:', res.text)

    // Server should have computed actual time (65 min) and marked TIMEOUT
    expect(res.status).toBe(200)
    expect(res.body.data.status).toBe('TIMEOUT')
    expect(res.body.data.server_time_validated).toBe(true)
    // Server time wins over client lie
    expect(res.body.data.time_taken).toBeGreaterThanOrEqual(60 * 60)
  })

  it('anti-cheat: server time wins over client-supplied time', async () => {
    const test60min = { ...TEST, timeLimit: 60 }
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(test60min)
    // Started 10 minutes ago
    const startedAt = new Date(Date.now() - 10 * 60 * 1000)
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'a1',
      status: 'IN_PROGRESS',
      startedAt,
      attemptNumber: 1,
    })
    const mockUpdate = jest.fn().mockResolvedValue({
      id: 'a1',
      status: 'COMPLETED',
      score: 8,
      totalPoints: 10,
      percentage: 80,
      passed: true,
      timeTaken: 10 * 60,
      attemptNumber: 1,
      questionResults: '[]',
    })
    mockTx({
      findFirst: jest.fn().mockResolvedValue({ id: 'a1', status: 'IN_PROGRESS', startedAt }),
      findUnique: jest.fn().mockResolvedValue({
        id: 'a1',
        status: 'IN_PROGRESS',
        score: 0,
        totalPoints: 0,
        percentage: 0,
        passed: false,
        timeTaken: 0,
        attemptNumber: 1,
        startedAt,
      }),
      update: mockUpdate,
    })

    // Client lies: claims 60 seconds
    const res = await request(makeApp())
      .post('/api/tests/test-1/submit')
      .send({ answers: { q1: 'o2' }, timeTaken: 60, attempt_id: 'a1' })
    if (res.status === 500) console.error('TEXT:', res.text)

    // Server should use the actual time (10 min), not client's claim
    expect(res.status).toBe(201)
    expect(res.body.data.time_taken).toBeGreaterThanOrEqual(10 * 60)
    expect(res.body.data.server_time_validated).toBe(true)
  })
})

// ─── POST /tests/:id/lock-section ────────────────────────────────────────────
describe('POST /tests/:id/lock-section', () => {
  it('persists a section lock against the active owner attempt', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'attempt-1', draftRevision: 1 })
    const findSection = jest.fn().mockResolvedValue({ id: 'section-1' })
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn().mockResolvedValue([
          { id: 'attempt-1', draftRevision: 0, lockedSectionIds: [] },
        ]),
        testSection: { findFirst: findSection },
        testResult: { update },
      })
    )

    const res = await request(makeApp())
      .post('/api/tests/test-1/lock-section')
      .send({ attempt_id: 'attempt-1', section_id: 'section-1', draft_revision: 0 })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      locked: true,
      section_id: 'section-1',
      attempt_id: 'attempt-1',
      draft_revision: 1,
      locked_section_ids: ['section-1'],
    })
    expect(findSection).toHaveBeenCalledWith({
      where: { id: 'section-1', testId: 'test-1' },
      select: { id: true },
    })
    expect(update).toHaveBeenCalledWith({
      where: { id: 'attempt-1' },
      data: { lockedSectionIds: ['section-1'], draftRevision: { increment: 1 } },
      select: { draftRevision: true },
    })
  })

  it('is idempotent and does not rewrite an already locked section', async () => {
    const update = jest.fn()
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn().mockResolvedValue([
          { id: 'attempt-1', draftRevision: 1, lockedSectionIds: ['section-1'] },
        ]),
        testSection: { findFirst: jest.fn().mockResolvedValue({ id: 'section-1' }) },
        testResult: { update },
      })
    )

    const res = await request(makeApp())
      .post('/api/tests/test-1/lock-section')
      .send({ attempt_id: 'attempt-1', section_id: 'section-1', draft_revision: 0 })

    expect(res.status).toBe(200)
    expect(res.body.data.locked_section_ids).toEqual(['section-1'])
    expect(res.body.data.draft_revision).toBe(1)
    expect(update).not.toHaveBeenCalled()
  })

  it('rejects a stale draft revision before committing a section lock', async () => {
    const update = jest.fn()
    const findAnswers = jest.fn().mockResolvedValue([
      { questionId: 'q1', textAnswer: null, selectedOptions: ['saved-option'] },
    ])
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn().mockResolvedValue([
          { id: 'attempt-1', draftRevision: 2, lockedSectionIds: [] },
        ]),
        testSection: { findFirst: jest.fn().mockResolvedValue({ id: 'section-1' }) },
        testAttemptAnswer: { findMany: findAnswers },
        testResult: { update },
      })
    )

    const res = await request(makeApp())
      .post('/api/tests/test-1/lock-section')
      .send({ attempt_id: 'attempt-1', section_id: 'section-1', draft_revision: 1 })

    expect(res.status).toBe(409)
    expect(res.body.code).toBe('DRAFT_CHANGED')
    expect(res.body.details).toMatchObject({
      attempt_id: 'attempt-1',
      draft_revision: 2,
      answers: { q1: 'saved-option' },
    })
    expect(findAnswers).toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('does not lock a section belonging to another test', async () => {
    const update = jest.fn()
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) =>
      cb({
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'attempt-1', draftRevision: 0, lockedSectionIds: [] }]),
        testSection: { findFirst: jest.fn().mockResolvedValue(null) },
        testResult: { update },
      })
    )

    const res = await request(makeApp())
      .post('/api/tests/test-1/lock-section')
      .send({ attempt_id: 'attempt-1', section_id: 'foreign-section', draft_revision: 0 })

    expect(res.status).toBe(404)
    expect(update).not.toHaveBeenCalled()
  })
})

// ─── POST /tests/:id/autosave ─────────────────────────────────────────────────
describe('POST /tests/:id/autosave', () => {
  function mockTx(
    overrides: {
      upsert?: jest.Mock
      questions?: Array<{ id: string; sectionId: string | null }>
      lockedSectionIds?: string[]
    } = {}
  ) {
    const questions = overrides.questions ?? [
      { id: 'q-1', sectionId: null },
      { id: 'q-2', sectionId: null },
      { id: 'q-3', sectionId: null },
    ]
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([
          {
            id: 'attempt-1',
            draftRevision: 2,
            lockedSectionIds: overrides.lockedSectionIds ?? [],
          },
        ]),
        question: {
          findMany: jest.fn().mockImplementation(async (args: any) => {
            const requested: string[] = args.where.id.in
            return questions.filter(q => requested.includes(q.id))
          }),
        },
        $executeRaw: overrides.upsert ?? jest.fn().mockResolvedValue(1),
      }
      return cb(tx)
    })
  }

  it('returns canonical contract: saved: true and saved_count', async () => {
    mockTx()
    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({
        answers: { 'q-1': 'opt-a', 'q-2': 'opt-b' },
        attempt_id: 'attempt-1',
      })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('success')
    expect(res.body.data).toEqual(
      expect.objectContaining({
        saved: true,
        saved_count: 2,
        draft_revision: 3,
        attempt_id: 'attempt-1',
      })
    )
  })

  it('handles multiple answer types (string and array)', async () => {
    const upsertMock = jest.fn().mockResolvedValue({})
    mockTx({ upsert: upsertMock })
    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({
        answers: {
          'q-1': 'opt-a',
          'q-2': ['opt-a', 'opt-b'], // multi-select
          'q-3': 'free text answer', // text answer
        },
        attempt_id: 'attempt-1',
      })

    expect(res.status).toBe(200)
    expect(res.body.data.saved_count).toBe(3)
    expect(upsertMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(upsertMock.mock.calls[0][2])).toEqual([
      { questionId: 'q-1', selectedOptions: ['opt-a'], textAnswer: 'opt-a' },
      { questionId: 'q-2', selectedOptions: ['opt-a', 'opt-b'], textAnswer: null },
      { questionId: 'q-3', selectedOptions: ['free text answer'], textAnswer: 'free text answer' },
    ])
  })

  it('uses server-persisted section locks even when the client omits them', async () => {
    const upsertMock = jest.fn().mockResolvedValue(1)
    mockTx({
      upsert: upsertMock,
      lockedSectionIds: ['sec-locked'],
      questions: [
        { id: 'q-locked', sectionId: 'sec-locked' },
        { id: 'q-active', sectionId: 'sec-active' },
      ],
    })

    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({
        answers: {
          'q-locked': 'tampered-after-lock',
          'q-active': 'valid-active-answer',
        },
        attempt_id: 'attempt-1',
        locked_section_ids: [],
      })

    expect(res.status).toBe(200)
    expect(res.body.data.saved_count).toBe(1)
    expect(res.body.data.ignored_count).toBe(1)
    expect(JSON.parse(upsertMock.mock.calls[0][2])).toEqual([
      expect.objectContaining({ questionId: 'q-active' }),
    ])
  })

  it('skips overwriting answers for questions in locked sections', async () => {
    const upsertMock = jest.fn().mockResolvedValue({})
    mockTx({
      upsert: upsertMock,
      lockedSectionIds: ['sec-locked'],
      questions: [
        { id: 'q-locked', sectionId: 'sec-locked' },
        { id: 'q-active', sectionId: 'sec-active' },
      ],
    })
    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({
        answers: {
          'q-locked': 'new-tampered-answer',
          'q-active': 'active-valid-answer',
        },
        attempt_id: 'attempt-1',
        locked_section_ids: ['sec-locked'],
      })

    expect(res.status).toBe(200)
    expect(res.body.data.saved_count).toBe(1)
    expect(res.body.data.ignored_count).toBe(1)
    expect(upsertMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(upsertMock.mock.calls[0][2])).toEqual([
      expect.objectContaining({ questionId: 'q-active' }),
    ])
  })

  it('ignores question ids that do not belong to this test instead of failing the batch', async () => {
    const upsertMock = jest.fn().mockResolvedValue({})
    mockTx({ upsert: upsertMock, questions: [{ id: 'q-1', sectionId: null }] })

    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({
        answers: { 'q-1': 'opt-a', 'q-from-another-test': 'opt-x' },
        attempt_id: 'attempt-1',
      })

    expect(res.status).toBe(200)
    expect(res.body.data.saved_count).toBe(1)
    expect(res.body.data.ignored_count).toBe(1)
    expect(upsertMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(upsertMock.mock.calls[0][2])).toEqual([
      expect.objectContaining({ questionId: 'q-1' }),
    ])
  })

  it('returns 404 when no active attempt', async () => {
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (cb: any) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([]),
        testAttemptAnswer: { upsert: jest.fn() },
      }
      return cb(tx)
    })
    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({ answers: { 'q-1': 'opt-a' } })

    expect(res.status).toBe(404)
  })

  it('returns 400 when answers missing', async () => {
    const res = await request(makeApp())
      .post('/api/tests/test-1/autosave')
      .send({ attempt_id: 'attempt-1' })

    expect(res.status).toBe(400)
  })
})

// ─── GET /tests/attempts ──────────────────────────────────────────────────────
describe('GET /tests/attempts', () => {
  beforeEach(() => {
    ;(prisma.$transaction as jest.Mock).mockImplementation(async cb => cb(prisma))
  })
  it('scopes recent scores before applying the limit and rejects repeated path IDs', async () => {
    ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([])
    await request(makeApp()).get('/api/tests/attempts?limit=10&examId=bca').expect(200)
    expect(prisma.testResult.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-123', test: { examId: 'bca' } }, take: 10 })
    )
    await request(makeApp()).get('/api/tests/attempts?examId=bca&examId=jee').expect(400)
  })
  it('returns attempt history → 200', async () => {
    ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'a1',
        testId: 'test-1',
        score: 80,
        totalPoints: 100,
        percentage: 80,
        passed: true,
        timeTaken: 900,
        attemptNumber: 1,
        status: 'COMPLETED',
        startedAt: new Date(),
        completedAt: new Date(),
        test: {
          id: 'test-1',
          title: 'Sample',
          mode: 'mock',
          difficulty: 'medium',
          timeLimit: 30,
          passingScore: 60,
          totalMarks: 100,
        },
      },
    ])
    ;(prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([
      { id: 'a1', answered: 4, grading: null },
    ])

    const res = await request(makeApp()).get('/api/tests/attempts?limit=10')
    expect(res.status).toBe(200)
    expect(res.body.data.results).toHaveLength(1)
    expect(res.body.data.results[0].score).toBe(80)
    expect(res.body.data.results[0].answered_count).toBe(4)
    expect(prisma.testResult.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10 }))
  })

  it('keeps unresolved papers out of earned results and withholds answer data', async () => {
    ;(prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([
      { id: '0', answered: 3, grading: 'review' },
      { id: '1', answered: 3, grading: 'pending' },
    ])
    ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue(
      [0, 1].map(index => ({
        id: String(index),
        testId: 'paper',
        status: 'COMPLETED',
        startedAt: new Date(),
        completedAt: new Date(),
        score: 88,
        passed: true,
      }))
    )
    const response = await request(makeApp()).get('/api/tests/attempts').expect(200)
    expect(response.body.data.totalXp).toBe(0)
    expect(
      response.body.data.results.map((row: { grading_status: string }) => row.grading_status)
    ).toEqual(['review', 'pending'])
    for (const row of response.body.data.results) {
      expect(row.passed).toBeNull()
      expect(row).not.toHaveProperty('attemptAnswers')
    }
  })
  it('returns empty list when no attempts', async () => {
    ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([])
    const res = await request(makeApp()).get('/api/tests/attempts')
    expect(res.status).toBe(200)
    expect(res.body.data.results).toHaveLength(0)
    expect(res.body.data.totalXp).toBe(0)
  })

  // ─── GET /tests/verify-scorecard ──────────────────────────────────────────
  describe('GET /tests/verify-scorecard', () => {
    it('returns 400 when verification code is missing', async () => {
      const res = await request(makeApp()).get('/api/tests/verify-scorecard')
      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/Verification code is required/i)
    })

    it('returns authentic verified scorecard details on valid cryptographic code', async () => {
      const attemptId = 'attempt-123'
      const completedAt = new Date('2026-01-01T00:00:00.000Z')
      ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
        id: attemptId,
        score: 85,
        percentage: 85,
        passed: true,
        timeTaken: 1800,
        completedAt,
        createdAt: completedAt,
        _count: { attemptAnswers: 5 },
        attemptAnswers: [{ isCorrect: true }, { isCorrect: false }, { isCorrect: null }],
        totalPoints: 100,
        user: { username: 'alice', email: 'alice@example.com' },
        test: { title: 'Maths 101', mode: 'mock', totalMarks: 100, timeLimit: 30 },
      })

      const code = computeAuditDigest(attemptId, 85, 85, completedAt.toISOString())
      const res = await request(makeApp()).get(
        `/api/tests/verify-scorecard?code=${encodeURIComponent(code)}&attempt=${attemptId}`
      )
      expect(res.status).toBe(200)
      expect(res.body.data.valid).toBe(true)
      expect(res.body.data.status).toBe('AUTHENTIC_VERIFIED')
      expect(res.body.data.verification_code).toBe(code)
      expect(res.body.data.candidate_name).toBe('alice')
      expect(res.body.data).toMatchObject({
        total_questions: 5,
        correct_count: 1,
        incorrect_count: 1,
        unanswered_count: 2,
        integrity_risk_level: null,
      })
      expect(res.body.data).not.toHaveProperty('proctoring_verified')
      expect(prisma.testResult.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            attemptAnswers: { none: { isCorrect: null, aiFeedback: { in: expect.any(Array) } } },
            completedAt: { not: null },
          }),
        })
      )
      expect(res.body.data.test_title).toBe('Maths 101')
      expect(res.body.data.score).toBe(85)
      expect(res.body.data.percentage).toBe(85)
      expect(res.body.data.passed).toBe(true)
    })

    it('returns 400 when verification code matches attempt id but digest is tampered', async () => {
      const attemptId = 'attempt-456'
      const completedAt = new Date('2026-02-01T00:00:00.000Z')
      ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
        id: attemptId,
        score: 72,
        percentage: 72,
        passed: false,
        timeTaken: 2400,
        completedAt,
        createdAt: completedAt,
        user: { username: 'bob', email: 'bob@example.com' },
        test: { title: 'Science 202', mode: 'mock', totalMarks: 100 },
      })

      // Deliberately wrong digest for the same attempt id
      const tamperedCode = computeAuditDigest(attemptId, 99, 99, '2099-12-31T00:00:00.000Z')
      const res = await request(makeApp()).get(
        `/api/tests/verify-scorecard?code=${encodeURIComponent(tamperedCode)}&attempt=${attemptId}`
      )
      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/Cryptographic digest mismatch/i)
    })

    it('returns 400 for a well-formed LH- code with no matching attempt (no fabricated data)', async () => {
      ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue(null)
      const res = await request(makeApp()).get(
        '/api/tests/verify-scorecard?code=LH-118FE82C-4BD5B272-2DB3D418-4BD5B271'
      )
      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/Cryptographic digest mismatch/i)
      expect(res.body.data).toBeUndefined()
    })

    it('returns 400 when verification code indicates tampering or invalid digest', async () => {
      const res = await request(makeApp()).get(
        '/api/tests/verify-scorecard?code=LH-INVALID-TAMPERED-CODE'
      )
      expect(res.status).toBe(400)
      expect(res.body.message).toMatch(/Cryptographic digest mismatch/i)
    })
  })
})

describe('Test time budget', () => {
  it('applies a positive duration bound to counts and rows with other filters', async () => {
    ;(prisma.test.count as jest.Mock).mockResolvedValue(0)
    ;(prisma.test.findMany as jest.Mock).mockResolvedValue([])
    await request(makeApp()).get('/api/tests?maxMinutes=10&examId=bca&mode=practice').expect(200)
    const match = expect.objectContaining({
      where: expect.objectContaining({
        timeLimit: { gt: 0, lte: 10 },
        examId: 'bca',
        mode: 'PRACTICE',
      }),
    })
    expect(prisma.test.count).toHaveBeenCalledWith(match)
    expect(prisma.test.findMany).toHaveBeenCalledWith(match)
  })
  it('rejects invalid duration filters', async () => {
    await request(makeApp()).get('/api/tests?maxMinutes=-1').expect(400)
  })
})
