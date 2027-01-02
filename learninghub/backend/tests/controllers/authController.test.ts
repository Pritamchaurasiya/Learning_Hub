import { Request, Response } from 'express'
import { mockDeep, DeepMockProxy } from 'jest-mock-extended'
import jwt from 'jsonwebtoken'
import {
  register,
  login,
  demoLogin,
  refresh,
  me,
  setupMfa,
  verifyAndEnableMfa,
  disableMfa,
  verifyMfaLogin,
  deleteAccount,
} from '../../src/controllers/authController'
import { createUser } from '../factories/user.factory'
import { prisma } from '../../src/prismaClient'
import { MfaService } from '../../src/services/MfaService'
import { config } from '../../src/utils/env'

jest.mock('../../src/middleware/anomalyDetection', () => ({
  trackFailedAuth: jest.fn().mockResolvedValue(undefined),
  clearFailedAuth: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('../../src/services/MfaService', () => ({
  MfaService: {
    generateSecret: jest.fn(),
    verifyAndEnable: jest.fn(),
    validateToken: jest.fn(),
  },
}))

// Mock AuthService – factory is self-contained (jest.mock is hoisted above all code)
var _svc: Record<string, jest.Mock>
jest.mock('../../src/services/AuthService', () => {
  const inst = {
    register: jest.fn(),
    login: jest.fn(),
    completeLogin: jest.fn(),
    logout: jest.fn().mockResolvedValue(undefined),
    changePassword: jest.fn().mockResolvedValue(undefined),
    updateProfile: jest.fn().mockResolvedValue({}),
    deleteAccount: jest.fn().mockResolvedValue(undefined),
    resetPassword: jest.fn().mockResolvedValue(undefined),
    refreshToken: jest
      .fn()
      .mockResolvedValue({ accessToken: 'new-access', refreshToken: 'new-refresh' }),
  }
  _svc = inst
  return { __esModule: true, AuthService: jest.fn(() => inst) }
})

jest.mock('../../src/utils/auth', () => ({
  generateToken: jest.fn().mockReturnValue('mock-token'),
  generateRefreshToken: jest.fn().mockReturnValue('mock-refresh-token'),
  verifyRefreshToken: jest.fn(),
  verifyMfaSessionToken: jest.fn().mockReturnValue('user-123'),
  hashToken: jest.fn().mockReturnValue('hashed-token'),
}))

jest.mock('../../src/utils/logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    audit: jest.fn(),
  },
}))

jest.mock('../../src/services/EmailService', () => ({
  emailService: {
    sendVerificationEmail: jest.fn().mockResolvedValue(true),
    sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
  },
}))

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(true),
    setNX: jest.fn().mockResolvedValue(true),
    generateKey: jest.fn().mockReturnValue('mock-key'),
    delete: jest.fn().mockResolvedValue(true),
    incrementWithExpiry: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(true),
  },
}))

jest.mock('../../src/services/QueryOptimizationService', () => ({
  queryOptimizationService: {
    getUserPerformanceSummary: jest.fn().mockResolvedValue({
      test_stats: { total_tests: 0, average_score: 0, best_score: 0, worst_score: 0 },
      recent_tests: [],
    }),
  },
}))

jest.mock('../../src/config', () => ({
  __esModule: true,
  bcryptConfig: { rounds: 10 },
  validatePasswordStrength: jest.fn().mockReturnValue({ valid: true, errors: [] }),
  getUserBlacklistTtlSeconds: jest.fn().mockReturnValue(900),
  parseDurationToSeconds: jest.fn((_raw: string | undefined, fallback: number) => fallback),
}))

describe('AuthController', () => {
  let mockReq: DeepMockProxy<Request>
  let mockRes: DeepMockProxy<Response>
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  beforeEach(() => {
    jsonMock = jest.fn().mockReturnThis()
    statusMock = jest.fn().mockReturnValue({ json: jsonMock })
    mockReq = mockDeep<Request>()
    mockReq.cookies = {}
    mockRes = mockDeep<Response>()
    mockRes.status = statusMock as any
    mockRes.json = jsonMock as any
    jest.clearAllMocks()
  })

  describe('demoLogin', () => {
    it.each(['production', 'test', undefined])(
      'fails closed when NODE_ENV is %s without touching demo users',
      async nodeEnv => {
        const previousNodeEnv = process.env.NODE_ENV
        if (nodeEnv === undefined) delete process.env.NODE_ENV
        else process.env.NODE_ENV = nodeEnv
        try {
          mockReq.body = { role: 'ADMIN' }
          await demoLogin(mockReq as any, mockRes as any, jest.fn())
          expect(statusMock).toHaveBeenCalledWith(404)
          expect(prisma.user.findUnique).not.toHaveBeenCalled()
          expect(prisma.user.create).not.toHaveBeenCalled()
          expect(prisma.user.update).not.toHaveBeenCalled()
          expect(_svc.login).not.toHaveBeenCalled()
          expect(mockRes.cookie).not.toHaveBeenCalled()
        } finally {
          process.env.NODE_ENV = previousNodeEnv
        }
      }
    )
  })

  describe('register', () => {
    it('should register a new user successfully', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'StrongPass123!',
        username: 'testuser',
      }
      const createdUser = createUser({
        id: 'user-123',
        email: userData.email,
        username: userData.username,
        role: 'STUDENT',
      })

      _svc.register.mockResolvedValue({
        user: createdUser,
        tokens: { accessToken: 'mock-token', refreshToken: 'mock-refresh-token', expiresIn: 900 },
      })
      mockReq.body = userData
      ;(mockReq as any).ip = '127.0.0.1'

      await register(mockReq as any, mockRes as any, jest.fn())

      expect(mockRes.cookie).toHaveBeenCalledWith('access_token', 'mock-token', expect.any(Object))
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'mock-refresh-token',
        expect.any(Object)
      )
      expect(statusMock).toHaveBeenCalledWith(201)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          message: 'Registration successful',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: createdUser.id,
              email: createdUser.email,
              username: createdUser.username,
              role: createdUser.role,
            }),
          }),
        })
      )
    })

    it('should return 400 when email or password is missing', async () => {
      mockReq.body = { email: 'test@example.com' }

      await register(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(400)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Email and password are required' })
      )
    })

    it.each([
      new Error('Registration failed: Invalid request'),
      { code: 'P2002', meta: { target: ['email'] } },
      { code: 'P2002', meta: { target: ['username'] } },
    ])('offers the same recovery without a session for signup conflicts (%#)', async error => {
      _svc.register.mockRejectedValueOnce(error)
      mockReq.body = { email: 'existing@example.com', password: 'StrongPass123!' }

      await register(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(409)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        code: 'REGISTRATION_CONFLICT',
        message:
          'If you already have an account, sign in or reset your password. Otherwise, use a different email.',
      })
    })

    it('does not send a new student to login on a session storage conflict', async () => {
      _svc.register.mockRejectedValueOnce({ code: 'P2002', meta: { target: ['token'] } })
      mockReq.body = { email: 'new@example.com', password: 'StrongPass123!' }
      await register(mockReq as any, mockRes as any, jest.fn())
      expect(statusMock).toHaveBeenCalledWith(500)
      expect(mockRes.cookie).not.toHaveBeenCalled()
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Could not create your account. Please try again.',
      })
    })

    it('should return 500 on database error', async () => {
      _svc.register.mockRejectedValue(new Error('Database error'))
      mockReq.body = { email: 'test@example.com', password: 'StrongPass123!', username: 'testuser' }

      await register(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
    })
  })

  describe('login', () => {
    it('issues a session even when optional study preferences fail to load', async () => {
      _svc.login.mockResolvedValue({
        user: createUser({ id: 'user-123', mfaEnabled: false }),
        tokens: { accessToken: 'access', refreshToken: 'refresh' },
      })
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockRejectedValueOnce(
        new Error('offline')
      )
      mockReq.body = { email: 'test@example.com', password: 'StrongPass123!' }
      await login(mockReq as any, mockRes as any, jest.fn())
      expect(statusMock).toHaveBeenCalledWith(200)
      expect(mockRes.cookie).toHaveBeenCalledWith('access_token', 'access', expect.any(Object))
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user: expect.objectContaining({ examPreference: null }),
          }),
        })
      )
    })

    it('should login successfully with valid credentials', async () => {
      const existingUser = createUser({
        id: 'user-123',
        email: 'test@example.com',
        password: 'hashed-password',
      })

      _svc.login.mockResolvedValue({
        user: existingUser,
        tokens: { accessToken: 'mock-token', refreshToken: 'mock-refresh-token', expiresIn: 900 },
      })
      mockReq.body = { email: 'test@example.com', password: 'StrongPass123!' }

      await login(mockReq as any, mockRes as any, jest.fn())

      expect(mockRes.cookie).toHaveBeenCalledWith('access_token', 'mock-token', expect.any(Object))
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'mock-refresh-token',
        expect.any(Object)
      )
      expect(statusMock).toHaveBeenCalledWith(200)
      // Frontend canonical contract: tokens must also be in body, not just cookies
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          message: 'Login successful',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: existingUser.id,
              email: existingUser.email,
              username: existingUser.username,
              role: existingUser.role,
            }),
            token: 'mock-token',
            accessToken: 'mock-token',
            refreshToken: 'mock-refresh-token',
            tokens: expect.objectContaining({
              access: 'mock-token',
              refresh: 'mock-refresh-token',
            }),
          }),
        })
      )
    })

    it('should return mfaRequired challenge if user has mfaEnabled', async () => {
      const mfaUser = createUser({ id: 'user-mfa', email: 'mfa@example.com', mfaEnabled: true })
      _svc.login.mockResolvedValue({
        user: mfaUser,
        tokens: { accessToken: 'mock-token', refreshToken: 'mock-refresh-token', expiresIn: 900 },
      })
      mockReq.body = { email: 'mfa@example.com', password: 'StrongPass123!' }

      await login(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        message: 'MFA verification required',
        data: {
          mfaRequired: true,
          mfaSessionToken: expect.any(String),
        },
      })
    })

    it('should return 401 for non-existent user', async () => {
      _svc.login.mockRejectedValue(new Error('Invalid credentials'))
      mockReq.body = { email: 'nonexistent@example.com', password: 'StrongPass123!' }

      await login(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Invalid email or password' })
      )
    })

    it('should return 401 for invalid password', async () => {
      _svc.login.mockRejectedValue(new Error('Invalid credentials'))
      mockReq.body = { email: 'test@example.com', password: 'wrongpassword' }

      await login(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Invalid email or password' })
      )
    })

    it('should return 500 on database error', async () => {
      _svc.login.mockRejectedValue(new Error('Database error'))
      mockReq.body = { email: 'test@example.com', password: 'StrongPass123!' }

      await login(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
    })
  })

  describe('refresh', () => {
    const { verifyRefreshToken } = jest.requireMock('../../src/utils/auth')

    it('should refresh token successfully', async () => {
      const refreshToken = 'valid-refresh-token'
      const user = createUser({ id: 'user-123' })

      mockReq.body = { refresh_token: refreshToken }
      verifyRefreshToken.mockReturnValue({ userId: user.id })
      ;(prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'hashed-token',
        userId: user.id,
        revokedAt: null,
        usedAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      ;(prisma.refreshToken.update as jest.Mock).mockResolvedValue({})
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({ id: 'rt-2' })
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(user)

      await refresh(mockReq as any, mockRes as any, jest.fn())

      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.any(Object)
      )
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.any(String),
        expect.any(Object)
      )
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({ message: 'Token refreshed' }),
        })
      )
    })

    it('should accept refresh key for backward compatibility', async () => {
      const user = createUser({ id: 'user-123' })

      mockReq.body = { refresh: 'valid-refresh-token' }
      verifyRefreshToken.mockReturnValue({ userId: user.id })
      ;(prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-1',
        token: 'hashed-token',
        userId: user.id,
        revokedAt: null,
        usedAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      ;(prisma.refreshToken.update as jest.Mock).mockResolvedValue({})
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({ id: 'rt-2' })
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(user)

      await refresh(mockReq as any, mockRes as any, jest.fn())

      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.any(Object)
      )
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.any(String),
        expect.any(Object)
      )
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({ message: 'Token refreshed' }),
        })
      )
    })

    it('should return 400 when refresh token is missing', async () => {
      mockReq.body = {}
      await refresh(mockReq as any, mockRes as any, jest.fn())
      expect(statusMock).toHaveBeenCalledWith(400)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Refresh token is required' })
      )
    })

    it('should accept refreshToken (camelCase) — frontend canonical contract', async () => {
      const user = createUser({ id: 'user-frontend' })

      mockReq.body = { refreshToken: 'frontend-canonical-token' }
      verifyRefreshToken.mockReturnValue({ userId: user.id })
      ;(prisma.refreshToken.findUnique as jest.Mock).mockResolvedValue({
        id: 'rt-fe',
        token: 'hashed-token',
        userId: user.id,
        revokedAt: null,
        usedAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      ;(prisma.refreshToken.update as jest.Mock).mockResolvedValue({})
      ;(prisma.refreshToken.create as jest.Mock).mockResolvedValue({ id: 'rt-fe2' })
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(user)

      await refresh(mockReq as any, mockRes as any, jest.fn())

      // Cookies set (defense in depth)
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        expect.any(String),
        expect.any(Object)
      )
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.any(String),
        expect.any(Object)
      )
      // Tokens returned in body so frontend can use them directly
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            token: expect.any(String),
            accessToken: expect.any(String),
            refreshToken: expect.any(String),
            message: 'Token refreshed',
          }),
        })
      )
    })

    it('should return 401 for invalid refresh token', async () => {
      mockReq.body = { refresh_token: 'invalid-token' }
      _svc.refreshToken.mockRejectedValue(new Error('Invalid refresh token'))

      await refresh(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Invalid or expired refresh token' })
      )
    })

    it('should return 401 when user no longer exists', async () => {
      mockReq.body = { refresh_token: 'valid-refresh-token' }
      _svc.refreshToken.mockRejectedValue(new Error('User not found or deleted'))

      await refresh(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Invalid or expired refresh token' })
      )
    })

    it('should return 401 on token verification error', async () => {
      mockReq.body = { refresh_token: 'token' }
      _svc.refreshToken.mockRejectedValue(new Error('Invalid or expired refresh token'))

      await refresh(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Invalid or expired refresh token' })
      )
    })
  })

  describe('me', () => {
    it('should return user profile successfully', async () => {
      const user = createUser({ id: 'user-123' })

      ;(mockReq as any).user = { userId: user.id, email: user.email, role: user.role }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(user)
      ;(prisma.userAchievement.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.questionBookmark.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.user.update as jest.Mock).mockResolvedValue(user)

      await me(mockReq as any, mockRes as any, jest.fn())

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: expect.objectContaining({
            user: expect.objectContaining({
              id: user.id,
              email: user.email,
              username: user.username,
              role: user.role,
            }),
            bookmarks: [],
            achievements: [],
          }),
        })
      )
    })

    it('should return 404 when user not found', async () => {
      ;(mockReq as any).user = { userId: 'non-existent-id' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.userAchievement.findMany as jest.Mock).mockResolvedValue([])

      await me(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(404)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'User not found' })
      )
    })

    it('should return 500 on database error', async () => {
      ;(mockReq as any).user = { userId: 'user-123' }
      ;(prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error('Database error'))

      await me(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', message: 'Internal server error' })
      )
    })
  })

  describe('MFA Endpoints', () => {
    it('setupMfa should return secret and qrCodeUrl when user does not have mfa enabled', async () => {
      ;(mockReq as any).user = { userId: 'user-123' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        mfaEnabled: false,
      })
      ;(MfaService.generateSecret as jest.Mock).mockResolvedValue({
        secret: 'MOCKSECRET',
        qrCodeUrl: 'data:image/png;base64,mock',
      })

      await setupMfa(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: { secret: 'MOCKSECRET', qrCodeUrl: 'data:image/png;base64,mock' },
        })
      )
    })

    it('verifyAndEnableMfa should return 200 when token is verified', async () => {
      ;(mockReq as any).user = { userId: 'user-123' }
      mockReq.body = { token: '123456' }
      ;(MfaService.verifyAndEnable as jest.Mock).mockResolvedValue(true)

      await verifyAndEnableMfa(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }))
    })

    it('keeps a temporary refresh outage distinct from invalid credentials', async () => {
      mockReq.body = { refresh_token: 'valid-token' }
      _svc.refreshToken.mockRejectedValueOnce(new Error('Database temporarily unavailable'))
      await refresh(mockReq as any, mockRes as any, jest.fn())
      expect(statusMock).toHaveBeenCalledWith(503)
    })

    it('verifyMfaLogin should return access and refresh cookies when mfa token is valid', async () => {
      const mfaSessionToken = jwt.sign(
        {
          userId: 'user-123',
          purpose: 'mfa_login',
          jti: 'jti-valid',
          iat: Math.floor(Date.now() / 1000),
        },
        config.jwtRefreshSecret,
        { expiresIn: '5m' }
      )
      _svc.completeLogin.mockResolvedValueOnce({
        tokens: { accessToken: 'mock-token', refreshToken: 'mock-refresh-token' },
      })
      mockReq.body = { mfaSessionToken, token: '123456' }
      ;(MfaService.validateToken as jest.Mock).mockResolvedValue(true)
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        email: 'test@example.com',
        mfaEnabled: true,
        username: 'testuser',
        role: 'STUDENT',
      })

      await verifyMfaLogin(mockReq as any, mockRes as any, jest.fn())

      const { cacheService } = jest.requireMock('../../src/services/CacheService')
      expect(cacheService.setNX).toHaveBeenCalledWith('mfa:used:jti-valid', '1', 300)
      expect(cacheService.delete).toHaveBeenCalledWith('mfa_attempts:user-123')
      expect(mockRes.cookie).toHaveBeenCalledWith('access_token', 'mock-token', expect.any(Object))
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'mock-refresh-token',
        expect.any(Object)
      )
      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'success',
          data: {
            user: expect.objectContaining({
              id: 'user-123',
              email: 'test@example.com',
              username: 'testuser',
              role: 'STUDENT',
            }),
          },
        })
      )
    })

    it('verifyMfaLogin rejects concurrent replay when setNX returns false', async () => {
      const mfaSessionToken = jwt.sign(
        { userId: 'user-123', purpose: 'mfa_login', jti: 'jti-race' },
        config.jwtRefreshSecret,
        { expiresIn: '5m' }
      )
      mockReq.body = { mfaSessionToken, token: '123456' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        id: 'user-123',
        email: 'test@example.com',
        mfaEnabled: true,
        deletedAt: null,
        lockedUntil: null,
      })
      ;(MfaService.validateToken as jest.Mock).mockResolvedValueOnce(true)
      const { cacheService } = jest.requireMock('../../src/services/CacheService')
      cacheService.setNX.mockResolvedValueOnce(false)

      await verifyMfaLogin(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(mockRes.cookie).not.toHaveBeenCalled()
    })

    it('verifyMfaLogin should reject locked user before validating TOTP', async () => {
      const mfaSessionToken = jwt.sign(
        { userId: 'user-123', purpose: 'mfa_login', jti: 'jti-locked' },
        config.jwtRefreshSecret,
        { expiresIn: '5m' }
      )
      mockReq.body = { mfaSessionToken, token: '123456' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        id: 'user-123',
        email: 'test@example.com',
        mfaEnabled: true,
        lockedUntil: new Date(Date.now() + 60_000),
      })

      await verifyMfaLogin(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(MfaService.validateToken).not.toHaveBeenCalled()
    })

    it('verifyMfaLogin should reject invalid MFA code with 401 and track failed auth', async () => {
      const mfaSessionToken = jwt.sign(
        { userId: 'user-123', purpose: 'mfa_login', jti: 'jti-bad' },
        config.jwtRefreshSecret,
        { expiresIn: '5m' }
      )
      mockReq.body = { mfaSessionToken, token: '000000' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce({
        id: 'user-123',
        email: 'test@example.com',
        mfaEnabled: true,
        deletedAt: null,
        lockedUntil: null,
      })
      ;(MfaService.validateToken as jest.Mock).mockResolvedValueOnce(false)

      await verifyMfaLogin(mockReq as any, mockRes as any, jest.fn())

      const { trackFailedAuth } = jest.requireMock('../../src/middleware/anomalyDetection')
      const { cacheService } = jest.requireMock('../../src/services/CacheService')
      expect(trackFailedAuth).toHaveBeenCalled()
      expect(cacheService.setNX).not.toHaveBeenCalled()
      expect(statusMock).toHaveBeenCalledWith(401)
      expect(mockRes.cookie).not.toHaveBeenCalled()
    })

    it('verifyMfaLogin rejects tokens missing jti claim', async () => {
      const mfaSessionToken = jwt.sign(
        { userId: 'user-123', purpose: 'mfa_login' },
        config.jwtRefreshSecret,
        { expiresIn: '5m' }
      )
      mockReq.body = { mfaSessionToken, token: '123456' }

      await verifyMfaLogin(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(401)
      expect(MfaService.validateToken).not.toHaveBeenCalled()
      expect(mockRes.cookie).not.toHaveBeenCalled()
    })
  })

  describe('deleteAccount', () => {
    it('clears auth and studio cookies when deleting an account', async () => {
      ;(mockReq as any).user = { userId: 'user-123' }
      await deleteAccount(mockReq as any, mockRes as any, jest.fn())

      expect(_svc.deleteAccount).toHaveBeenCalledWith('user-123', expect.any(String))
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'access_token',
        expect.objectContaining({ httpOnly: true, path: '/', sameSite: 'lax' })
      )
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.objectContaining({ httpOnly: true, path: '/api/v1/auth', sameSite: 'lax' })
      )
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        '__Secure-lh_studio',
        expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'strict', path: '/api/studio' })
      )
      expect(statusMock).toHaveBeenCalledWith(200)
    })
  })
})
