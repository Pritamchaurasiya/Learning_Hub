/**
 * errorHandler must report server failures to Sentry exactly once and must not
 * spend quota on expected client errors.
 */
import { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import { Prisma } from '@prisma/client'
import { errorHandler, AppError } from '../../src/middleware/errorHandler'
import { sentryCaptureException } from '../../src/utils/sentry'

jest.mock('../../src/utils/sentry', () => ({
  sentryCaptureException: jest.fn(),
}))

jest.mock('../../src/utils/logger', () => {
  const mockLogger = {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
    audit: jest.fn(),
  }
  return { ...mockLogger, default: mockLogger }
})

const captureMock = sentryCaptureException as jest.Mock

function run(err: Error, user?: { userId: string }) {
  const json = jest.fn()
  const res = { status: jest.fn().mockReturnValue({ json }), json } as unknown as Response
  const req = {
    requestId: 'req-1',
    method: 'POST',
    originalUrl: '/api/v1/tests/t1/autosave',
    user,
  } as unknown as Request
  errorHandler(err, req, res, jest.fn() as NextFunction)
  return res
}

describe('errorHandler → Sentry', () => {
  beforeEach(() => jest.clearAllMocks())

  it('reports an unexpected error once with request context and only the user id', () => {
    const err = new Error('kaboom')
    run(err, { userId: 'u1' })

    expect(captureMock).toHaveBeenCalledTimes(1)
    expect(captureMock).toHaveBeenCalledWith(
      err,
      expect.objectContaining({ requestId: 'req-1' }),
      expect.objectContaining({
        userId: 'u1',
        tags: { statusCode: '500', method: 'POST' },
      })
    )
  })

  it('reports AppError 5xx with its code, but not 4xx', () => {
    const serverErr = new AppError('db down', 503, 'DB_DOWN', true)
    run(serverErr)
    expect(captureMock).toHaveBeenCalledTimes(1)
    expect(captureMock.mock.calls[0][1]).toMatchObject({ code: 'DB_DOWN' })

    captureMock.mockClear()
    run(new AppError('nope', 403, 'FORBIDDEN', true))
    run(new AppError('missing', 404, 'NOT_FOUND', true))
    expect(captureMock).not.toHaveBeenCalled()
  })

  it('does not report validation failures', () => {
    const res = run(new ZodError([]))
    expect(res.status).toHaveBeenCalledWith(400)
    expect(captureMock).not.toHaveBeenCalled()
  })

  it.each([
    ['P2002', 409],
    ['P2025', 404],
    ['P2003', 400],
  ])('does not report expected Prisma error %s (HTTP %i)', (code, status) => {
    const err = new Prisma.PrismaClientKnownRequestError('expected', {
      code,
      clientVersion: 'test',
    })
    const res = run(err)
    expect(res.status).toHaveBeenCalledWith(status)
    expect(captureMock).not.toHaveBeenCalled()
  })
})
