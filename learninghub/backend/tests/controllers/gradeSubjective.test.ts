/**
 * POST /tests/:id/grade-subjective — result ownership and test-scope checks.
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

// Never call the real AI provider from a unit test.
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
import { aiTestService } from '../../src/services/AITestService'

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
  return app
}

describe('POST /tests/:id/grade-subjective', () => {
  const body = { questionId: 'q1', testResultId: 'result-9', answerText: 'My essay' }

  beforeEach(() => {
    ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({
      id: 'test-1',
      totalMarks: 10,
      passingScore: 60,
      questions: [{ id: 'q1', text: 'Explain X', points: 10 }],
    })
  })

  it('404s when the result belongs to a different test and writes nothing', async () => {
    ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'user-123',
      testId: 'some-other-test',
      attemptAnswers: [],
    })
    const res = await request(makeApp()).post('/api/tests/test-1/grade-subjective').send(body)

    expect(res.status).toBe(404)
    expect(prisma.testAttemptAnswer.upsert).not.toHaveBeenCalled()
    expect(prisma.testResult.update).not.toHaveBeenCalled()
  })

  it("403s when a student targets another user's result", async () => {
    ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'someone-else',
      testId: 'test-1',
      attemptAnswers: [],
    })
    const res = await request(makeApp()).post('/api/tests/test-1/grade-subjective').send(body)

    expect(res.status).toBe(403)
    expect(prisma.testAttemptAnswer.upsert).not.toHaveBeenCalled()
  })

  it('lets SUPERADMIN past the role and scope checks for a result of this test', async () => {
    ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
      id: 'result-9',
      userId: 'someone-else',
      testId: 'test-1',
      attemptAnswers: [],
    })
    const res = await request(makeApp('root', 'SUPERADMIN'))
      .post('/api/tests/test-1/grade-subjective')
      .send(body)

    expect(res.status).not.toBe(403)
    expect(res.status).not.toBe(404)
  })

  describe('answer text on finished attempts', () => {
    const gradeMock = aiTestService.gradeSubjectiveAnswer as jest.Mock

    function mockFinishedResult(mode: string) {
      ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({
        id: 'test-1',
        mode,
        totalMarks: 10,
        passingScore: 60,
        questions: [{ id: 'q1', text: 'Explain X', points: 10 }],
      })
      ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
        id: 'result-9',
        userId: 'user-123',
        testId: 'test-1',
        status: 'COMPLETED',
        attemptAnswers: [{ questionId: 'q1', textAnswer: 'What I submitted' }],
      })
      ;(prisma.testAttemptAnswer.upsert as jest.Mock).mockResolvedValue({})
      ;(prisma.testAttemptAnswer.findMany as jest.Mock).mockResolvedValue([{ marksObtained: 8 }])
      ;(prisma.testResult.update as jest.Mock).mockResolvedValue({})
    }

    beforeEach(() => gradeMock.mockClear())

    it('grades the stored answer, not client text, for a finished MOCK attempt', async () => {
      mockFinishedResult('MOCK')
      const res = await request(makeApp())
        .post('/api/tests/test-1/grade-subjective')
        .send({ ...body, answerText: 'A much better answer written after the exam' })

      expect(res.status).toBe(200)
      expect(gradeMock).toHaveBeenCalledWith('Explain X', 'What I submitted', 10)
    })

    it('still accepts client text in PRACTICE mode', async () => {
      mockFinishedResult('PRACTICE')
      const res = await request(makeApp())
        .post('/api/tests/test-1/grade-subjective')
        .send({ ...body, answerText: 'Practice rewrite' })

      expect(res.status).toBe(200)
      expect(gradeMock).toHaveBeenCalledWith('Explain X', 'Practice rewrite', 10)
    })

    it('rejects an empty answer on a finished MOCK attempt instead of grading client text', async () => {
      mockFinishedResult('MOCK')
      ;(prisma.testResult.findUnique as jest.Mock).mockResolvedValue({
        id: 'result-9',
        userId: 'user-123',
        testId: 'test-1',
        status: 'COMPLETED',
        attemptAnswers: [],
      })
      const res = await request(makeApp())
        .post('/api/tests/test-1/grade-subjective')
        .send({ ...body, answerText: 'Writing it after the fact' })

      expect(res.status).toBe(400)
      expect(gradeMock).not.toHaveBeenCalled()
    })
  })
})
