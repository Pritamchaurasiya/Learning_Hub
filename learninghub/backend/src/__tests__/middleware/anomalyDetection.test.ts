import type { Request, Response } from 'express'
import { anomalyDetection, getSuspiciousPathThreshold } from '../../middleware/anomalyDetection'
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

  it('allows normal 60 req/min SPA traffic without triggering a 15-minute IP ban', async () => {
    process.env.NODE_ENV = 'production'
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(60)
    const req = {
      headers: {},
      ip: '203.0.113.10',
      socket: { remoteAddress: '203.0.113.10' },
      path: '/api/v1/auth/login',
      method: 'POST',
    } as unknown as Request
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response
    const next = jest.fn()

    await anomalyDetection(req, res, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(cacheService.set).not.toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('blocks requests with 429 when traffic hits the raised flood threshold', async () => {
    process.env.NODE_ENV = 'production'
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(180)
    const req = {
      headers: {},
      ip: '203.0.113.11',
      socket: { remoteAddress: '203.0.113.11' },
      path: '/api/v1/auth/login',
      method: 'POST',
    } as unknown as Request
    const json = jest.fn()
    const status = jest.fn().mockReturnValue({ json })
    const res = { status, json } as unknown as Response
    const next = jest.fn()

    await anomalyDetection(req, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(cacheService.set).toHaveBeenCalledWith(
      'anomaly:block:203.0.113.11',
      'suspicious-activity',
      900
    )
    expect(status).toHaveBeenCalledWith(429)
  })

  it('bounds and strictly parses ANOMALY_PATH_THRESHOLD', () => {
    const prev = process.env.ANOMALY_PATH_THRESHOLD
    try {
      delete process.env.ANOMALY_PATH_THRESHOLD
      expect(getSuspiciousPathThreshold()).toBe(180)
      process.env.ANOMALY_PATH_THRESHOLD = '200abc'
      expect(getSuspiciousPathThreshold()).toBe(180)
      process.env.ANOMALY_PATH_THRESHOLD = '999999'
      expect(getSuspiciousPathThreshold()).toBe(500)
      process.env.ANOMALY_PATH_THRESHOLD = '2'
      expect(getSuspiciousPathThreshold()).toBe(10)
      process.env.ANOMALY_PATH_THRESHOLD = '179'
      expect(getSuspiciousPathThreshold()).toBe(179)
    } finally {
      if (prev === undefined) delete process.env.ANOMALY_PATH_THRESHOLD
      else process.env.ANOMALY_PATH_THRESHOLD = prev
    }
  })
})
