import type { Request, Response } from 'express'
import { anomalyDetection } from '../../middleware/anomalyDetection'
import { cacheService } from '../../services/CacheService'

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(true),
    incrementWithExpiry: jest.fn().mockResolvedValue(1),
  },
}))

describe('anomalyDetection loopback & IPv6 subnet handling', () => {
  const originalEnv = process.env.NODE_ENV

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.NODE_ENV = 'test'
  })

  afterAll(() => {
    process.env.NODE_ENV = originalEnv
  })

  it.each(['::1', '127.0.0.1', '::ffff:127.0.0.1'])(
    'skips loopback %s in non-production even when ipKeyGenerator masks IPv6',
    async ip => {
      const req = {
        headers: {},
        ip,
        socket: { remoteAddress: ip },
        path: '/api/v1/auth/register',
        method: 'POST',
      } as unknown as Request
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response
      const next = jest.fn()

      await anomalyDetection(req, res, next)

      expect(next).toHaveBeenCalledTimes(1)
      expect(cacheService.incrementWithExpiry).not.toHaveBeenCalled()
    }
  )

  it('tracks production IPv6 requests under the masked /56 bucket key', async () => {
    process.env.NODE_ENV = 'production'
    const req = {
      headers: {},
      ip: '2001:db8:0:1::abcd',
      socket: { remoteAddress: '2001:db8:0:1::abcd' },
      path: '/api/v1/auth/login',
      method: 'POST',
    } as unknown as Request
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response
    const next = jest.fn()

    await anomalyDetection(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(cacheService.get).toHaveBeenCalledWith('anomaly:block:2001:db8::/56')
    expect(cacheService.incrementWithExpiry).toHaveBeenCalledWith(
      'anomaly:path:2001:db8::/56',
      1,
      60_000
    )
  })
})
