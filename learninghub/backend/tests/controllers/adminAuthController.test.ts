import { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { prisma } from '../../src/prismaClient'
import { adminLogin, adminRegister, verifyMfa } from '../../src/controllers/adminAuthController'
import { MfaService } from '../../src/services/MfaService'
import { cacheService } from '../../src/services/CacheService'
import { jwtConfig } from '../../src/config/security'
import { verifyMfaSchema } from '../../src/validations/schemas'

jest.mock('../../src/config/database', () => ({
  prisma: {},
}))
jest.mock('../../src/middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('../../src/middleware/anomalyDetection', () => ({
  trackFailedAuth: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('../../src/services/MfaService')
jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    setNX: jest.fn().mockResolvedValue(true),
    incrementWithExpiry: jest.fn().mockResolvedValue(1),
    delete: jest.fn().mockResolvedValue(true),
  },
}))

describe('AdminAuthController', () => {
  let mockReq: Partial<Request>
  let mockRes: Partial<Response>
  let nextFn: jest.Mock

  beforeEach(() => {
    jest.resetAllMocks()
    process.env.ADMIN_SECRET = 'test-admin-secret-key-32charslong!!'

    ;(prisma.$transaction as jest.Mock).mockImplementation(async (arg: any) =>
      Array.isArray(arg) ? Promise.all(arg) : arg(prisma)
    )
    ;(cacheService.get as jest.Mock).mockResolvedValue(null)
    ;(cacheService.set as jest.Mock).mockResolvedValue(true)
    ;(cacheService.setNX as jest.Mock).mockResolvedValue(true)
    ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValue(1)
    ;(cacheService.delete as jest.Mock).mockResolvedValue(true)
    const { invalidateUserAccountStatus } = jest.requireMock('../../src/middleware/authMiddleware')
    const { trackFailedAuth } = jest.requireMock('../../src/middleware/anomalyDetection')
    ;(invalidateUserAccountStatus as jest.Mock).mockResolvedValue(undefined)
    ;(trackFailedAuth as jest.Mock).mockResolvedValue(undefined)

    mockReq = {
      body: {},
      headers: {},
    }
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis(),
    }
    nextFn = jest.fn()
  })

  describe('adminLogin', () => {
    it('should return 400 when email or password is missing', async () => {
      mockReq.body = { email: 'admin@example.com' }
      await adminLogin(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(400)
    })

    it('should return 401 when admin user does not exist or has non-admin role', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-1',
        email: 'student@example.com',
        role: 'STUDENT',
      })

      mockReq.body = { email: 'student@example.com', password: 'password123' }
      await adminLogin(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(401)
    })

    it('should return 401 and lock account after failed login threshold', async () => {
      const hashedPassword = await bcrypt.hash('correctPassword', 10)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        password: hashedPassword,
        role: 'ADMIN',
        failedLogins: 4,
        lockedUntil: null,
      })
      ;(prisma.user.update as jest.Mock).mockResolvedValueOnce({ failedLogins: 5 })
      ;(prisma.user.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 })

      mockReq.body = { email: 'admin@example.com', password: 'wrongPassword' }
      await adminLogin(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'admin-1' },
          data: { failedLogins: { increment: 1 } },
        })
      )
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ id: 'admin-1' }),
          data: { lockedUntil: expect.any(Date) },
        })
      )
      const { invalidateUserAccountStatus } = jest.requireMock('../../src/middleware/authMiddleware')
      expect(invalidateUserAccountStatus).toHaveBeenCalledWith('admin-1')
    })

    it('should login successfully for valid admin credentials', async () => {
      const hashedPassword = await bcrypt.hash('adminPass123', 10)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        password: hashedPassword,
        role: 'ADMIN',
        username: 'AdminUser',
        failedLogins: 2,
        lockedUntil: null,
        mfaEnabled: false,
      })
      ;(prisma.user.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({})

      mockReq.headers = { 'x-forwarded-proto': 'https' }
      mockReq.body = { email: 'admin@example.com', password: 'adminPass123' }
      await adminLogin(mockReq as Request, mockRes as Response, nextFn)

      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'admin-1',
            deletedAt: null,
            role: { in: ['ADMIN', 'SUPERADMIN'] },
          }),
          data: expect.objectContaining({
            failedLogins: 0,
            lockedUntil: null,
            loginCount: { increment: 1 },
          }),
        })
      )
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.objectContaining({ secure: true, httpOnly: true })
      )
      expect(mockRes.status).toHaveBeenCalledWith(200)
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: 'admin-1',
              email: 'admin@example.com',
              role: 'ADMIN',
            }),
          }),
        })
      )
    })

    it('should require MFA when user has mfaEnabled without resetting failedLogins', async () => {
      const hashedPassword = await bcrypt.hash('adminPass123', 10)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        password: hashedPassword,
        role: 'ADMIN',
        username: 'AdminUser',
        failedLogins: 3,
        lockedUntil: null,
        mfaEnabled: true,
      })

      mockReq.body = { email: 'admin@example.com', password: 'adminPass123' }
      await adminLogin(mockReq as Request, mockRes as Response, nextFn)

      expect(prisma.user.update).not.toHaveBeenCalled()
      expect(mockRes.status).toHaveBeenCalledWith(200)
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            mfaRequired: true,
            userId: 'admin-1',
          }),
        })
      )
    })
  })

  describe('verifyMfa', () => {
    it('should verify valid MFA token for admin with a valid mfaSessionToken', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })
      ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValue(1)
      ;(MfaService.validateToken as jest.Mock).mockResolvedValue(true)
      ;(prisma.user.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({})

      const mfaSessionToken = jwt.sign(
        { userId: 'admin-1', type: 'admin_mfa', jti: 'admin-jti-1' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
      )
      const parsed = verifyMfaSchema.parse({
        body: { userId: 'admin-1', token: '123456', mfaSessionToken },
      })
      expect(parsed.body.mfaSessionToken).toBe(mfaSessionToken)
      mockReq.body = parsed.body
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(200)
      expect(cacheService.setNX).toHaveBeenCalledWith('admin_mfa:used:admin-jti-1', '1', 300)
      expect(cacheService.delete).toHaveBeenCalledWith('admin_mfa_attempts:admin-1')
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.objectContaining({ httpOnly: true })
      )
      expect(prisma.user.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'admin-1',
            deletedAt: null,
            role: { in: ['ADMIN', 'SUPERADMIN'] },
          }),
          data: expect.objectContaining({
            failedLogins: 0,
            lockedUntil: null,
            loginCount: { increment: 1 },
          }),
        })
      )
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: 'admin-1',
            }),
          }),
        })
      )
    })

    it('should reject unauthenticated verifyMfa when mfaSessionToken is missing jti', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })

      const noJtiToken = jwt.sign(
        { userId: 'admin-1', type: 'admin_mfa' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: 'HS256' }
      )
      mockReq.body = { userId: 'admin-1', token: '123456', mfaSessionToken: noJtiToken }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })

    it('should reject concurrent admin MFA replay when setNX returns false', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })
      ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValueOnce(1)
      ;(MfaService.validateToken as jest.Mock).mockResolvedValueOnce(true)
      ;(cacheService.setNX as jest.Mock).mockResolvedValueOnce(false)

      const replayToken = jwt.sign(
        { userId: 'admin-1', type: 'admin_mfa', jti: 'admin-jti-replay' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: 'HS256' }
      )
      mockReq.body = { userId: 'admin-1', token: '123456', mfaSessionToken: replayToken }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(prisma.user.updateMany).not.toHaveBeenCalled()
      expect(prisma.refreshToken.create).not.toHaveBeenCalled()
    })

    it('should reject unauthenticated verifyMfa when mfaSessionToken is missing', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })

      mockReq.body = { userId: 'admin-1', token: '123456' }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })

    it('should reject unauthenticated verifyMfa when mfaSessionToken is for another user', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })

      const wrongToken = jwt.sign(
        { userId: 'admin-2', type: 'admin_mfa', jti: 'admin-jti-wrong' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
      )
      mockReq.body = { userId: 'admin-1', token: '123456', mfaSessionToken: wrongToken }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })

    it('should reject verifyMfa for locked admin accounts even with valid mfaSessionToken', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
        lockedUntil: new Date(Date.now() + 60_000),
      })

      const mfaSessionToken = jwt.sign(
        { userId: 'admin-1', type: 'admin_mfa', jti: 'admin-jti-locked' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
      )
      mockReq.body = { userId: 'admin-1', token: '123456', mfaSessionToken }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(401)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })

    it('should rate limit verifyMfa after 5 attempts per minute', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        username: 'AdminUser',
        role: 'ADMIN',
        mfaEnabled: true,
      })
      ;(cacheService.incrementWithExpiry as jest.Mock).mockResolvedValue(6)

      const mfaSessionToken = jwt.sign(
        { userId: 'admin-1', type: 'admin_mfa', jti: 'admin-jti-rl' },
        jwtConfig.accessSecret,
        { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
      )
      mockReq.body = { userId: 'admin-1', token: '000000', mfaSessionToken }
      await verifyMfa(mockReq as Request, mockRes as Response, nextFn)

      expect(mockRes.status).toHaveBeenCalledWith(429)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })
  })

  describe('adminRegister', () => {
    it('should reject registration when secret is invalid', async () => {
      mockReq.body = {
        email: 'newadmin@example.com',
        password: 'Password123!',
        username: 'NewAdmin',
        adminSecret: 'wrong-secret',
      }
      await adminRegister(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(403)
    })

    it('should register new admin when secret is valid and email is unique', async () => {
      ;(prisma.user.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.user.create as jest.Mock).mockResolvedValue({
        id: 'new-admin-1',
        email: 'newadmin@example.com',
        username: 'NewAdmin',
        role: 'ADMIN',
        createdAt: new Date(),
      })
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({})

      mockReq.body = {
        email: 'newadmin@example.com',
        password: 'Password123!',
        username: 'NewAdmin',
        adminSecret: 'test-admin-secret-key-32charslong!!',
      }

      await adminRegister(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(201)
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.objectContaining({ httpOnly: true })
      )
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: 'new-admin-1',
              role: 'ADMIN',
            }),
          }),
        })
      )
    })

    it('should not overwrite cookies when an authenticated admin registers another admin', async () => {
      mockReq.user = { userId: 'admin-1', email: 'admin@example.com', role: 'ADMIN' }
      ;(prisma.user.count as jest.Mock).mockResolvedValue(1)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.user.create as jest.Mock).mockResolvedValue({
        id: 'new-admin-2',
        email: 'second@example.com',
        username: 'SecondAdmin',
        role: 'ADMIN',
        createdAt: new Date(),
      })

      mockReq.body = {
        email: 'second@example.com',
        password: 'Password123!',
        username: 'SecondAdmin',
        adminSecret: 'test-admin-secret-key-32charslong!!',
      }

      await adminRegister(mockReq as Request, mockRes as Response, nextFn)
      expect(mockRes.status).toHaveBeenCalledWith(201)
      expect(prisma.refreshToken.create).not.toHaveBeenCalled()
      expect(mockRes.cookie).not.toHaveBeenCalled()
    })
  })
})
