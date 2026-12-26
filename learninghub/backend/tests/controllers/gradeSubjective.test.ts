/**
 * POST /tests/:id/grade-subjective — ownership, test-scope, SUPERADMIN, and sealed-answer checks
 * against PR #280's transactional gradeSubmittedAnswer service.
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
  return { __esModule: true, default: mockLogger, logger: mockLogger }
})

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    generateKey: jest.fn().mockReturnValue('mock-key'),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    invalidatePattern: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(true),
  },
}))

jest.mock('../../src/services/AITestService', () => ({
  aiTestService: {
    gradeSubjectiveAnswer: jest.fn().mockResolvedValue({
      score: 8,
      feedback: 'ok',
      rubric: [],
      strengths: [],
      improvements: [],
    }),
  },
}))

import { gradeSubjectiveAnswerEndpoint } from '../../src/controllers/testsController'
import { errorHandler } from '../../src/middleware/errorHandler'

function makeApp(userId = 'user-123', role = 'STUDENT') {
  const app = express()
  app.use(express.json())
  app.use((req: any, _res: any, next: any) => {
    req.user = { userId, email: 'test@test.com', role }
    next()
  })
  const r = Router()
  r.post('/tests/:id/grade-subjective', gradeSubjectiveAnswerEndpoint)
  app.use('/api', r)
  app.use(errorHandler)
  return app
}

describe('POST /tests/:id/grade-subjective', () => {
  const body = { questionId: 'q1', testResultId: 'result-9', answerText: 'What I submitted' }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(prisma.$transaction as jest.Mock).mockImplementation((fn: any) => fn(prisma))
  })

  it('404s and writes nothing when query finds no matching test/owner result', async () => {
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue(null)
    const res = await request(makeApp()).post('/api/tests/test-1/grade-subjective').send(body)

    expect(res.status).toBe(404)
    expect(prisma.testResult.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'result-9',
          testId: 'test-1',
          userId: 'user-123',
        }),
      })
    )
    expect(prisma.testAttemptAnswer.upsert).not.toHaveBeenCalled()
    expect(prisma.testResult.update).not.toHaveBeenCalled()
  })

  it('lets SUPERADMIN query another user result within this test without userId filter', async () => {
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'someone-else',
      testId: 'test-1',
      score: 8,
      percentage: 80,
      passed: true,
      _count: { attemptAnswers: 1 },
      attemptAnswers: [
        {
          id: 'ans-1',
          textAnswer: 'What I submitted',
          gradeTask: null,
          aiFeedback: JSON.stringify({ feedback: 'ok', score: 8 }),
          isCorrect: true,
          marksObtained: 8,
          question: { id: 'q1', points: 10, text: 'Explain X' },
        },
      ],
    })
    const res = await request(makeApp('root', 'SUPERADMIN'))
      .post('/api/tests/test-1/grade-subjective')
      .send(body)

    expect(res.status).toBe(200)
    const whereArg = (prisma.testResult.findFirst as jest.Mock).mock.calls[0][0].where
    expect(whereArg.userId).toBeUndefined()
    expect(whereArg.testId).toBe('test-1')
  })

  it('409s when client supplies altered answerText on a submitted attempt', async () => {
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'user-123',
      testId: 'test-1',
      score: 0,
      percentage: 0,
      passed: false,
      _count: { attemptAnswers: 0 },
      attemptAnswers: [
        {
          id: 'ans-1',
          textAnswer: 'What I submitted',
          gradeTask: null,
          aiFeedback: null,
          isCorrect: null,
          marksObtained: 0,
          question: { id: 'q1', points: 10, text: 'Explain X' },
        },
      ],
    })
    const res = await request(makeApp())
      .post('/api/tests/test-1/grade-subjective')
      .send({ ...body, answerText: 'A rewritten essay' })

    expect(res.status).toBe(409)
  })

  it('409s when stored answer text is empty', async () => {
    ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'user-123',
      testId: 'test-1',
      score: 0,
      percentage: 0,
      passed: false,
      _count: { attemptAnswers: 0 },
      attemptAnswers: [
        {
          id: 'ans-1',
          textAnswer: '   ',
          gradeTask: null,
          aiFeedback: null,
          isCorrect: null,
          marksObtained: 0,
          question: { id: 'q1', points: 10, text: 'Explain X' },
        },
      ],
    })
    const res = await request(makeApp()).post('/api/tests/test-1/grade-subjective').send(body)

    expect(res.status).toBe(409)
  })
})
