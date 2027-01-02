import { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'
import { asyncHandler } from '../utils/errorHandler'
import { generateToken, generateRefreshToken, hashToken } from '../utils/auth'
import { bcryptConfig, jwtConfig, parseDurationToSeconds } from '../config/security'
import type { UserRole } from '@prisma/client'
import { MfaService } from '../services/MfaService'
import {
  sendSuccess,
  sendCreated,
  sendError,
  sendUnauthorized,
  sendForbidden,
  sendConflict,
  sendValidationError,
  sendNotFound,
} from '../utils/responseHelper'
import { setAuthCookies } from '../utils/cookies'
import { getClientIpKey } from '../utils/clientIp'
import { trackFailedAuth } from '../middleware/anomalyDetection'
import { invalidateUserAccountStatus } from '../middleware/authMiddleware'
import { cacheService } from '../services/CacheService'

const refreshTokenExpiresAt = (): Date =>
  new Date(Date.now() + parseDurationToSeconds(jwtConfig.refreshExpiresIn, 7 * 86_400) * 1000)

const storeRefreshToken = (userId: string, token: string) => {
  const tokenHash = hashToken(token)
  return prisma.refreshToken.create({
    data: {
      userId,
      token: tokenHash,
      expiresAt: refreshTokenExpiresAt(),
    },
  })
}

export const adminLogin = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown }

  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    sendError(res, 'Email and password are required', 400, 'VALIDATION_ERROR')
    return
  }

  const normalizedEmail = email.toLowerCase().trim()

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      password: true,
      role: true,
      username: true,
      failedLogins: true,
      lockedUntil: true,
      mfaEnabled: true,
      deletedAt: true,
    },
  })

  if (!user || user.deletedAt || (user.role !== 'ADMIN' && user.role !== 'SUPERADMIN')) {
    logger.warn('Admin login attempt with invalid credentials', { email: normalizedEmail })
    sendUnauthorized(res, 'Invalid admin credentials')
    return
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const remainingMinutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000)
    sendError(
      res,
      `Account locked. Try again in ${remainingMinutes} minutes`,
      401,
      'ACCOUNT_LOCKED'
    )
    return
  }

  const isPasswordValid = await bcrypt.compare(password, user.password)
  if (!isPasswordValid) {
    const maxAttempts = 5
    const lockoutDuration = 30 * 60 * 1000
    const now = new Date()
    const { newFailedLogins, shouldLock } = await prisma.$transaction(async tx => {
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { failedLogins: true, lockedUntil: true },
      })
      if (current?.lockedUntil && current.lockedUntil > now) {
        return { newFailedLogins: current.failedLogins, shouldLock: false }
      }
      if (current?.lockedUntil && current.lockedUntil <= now) {
        const reset = await tx.user.updateMany({
          where: { id: user.id, lockedUntil: { lte: now } },
          data: { failedLogins: 1, lockedUntil: null },
        })
        if (reset.count === 1) {
          return { newFailedLogins: 1, shouldLock: false }
        }
      }
      const updated = await tx.user.update({
        where: { id: user.id },
        data: { failedLogins: { increment: 1 } },
        select: { failedLogins: true },
      })
      const count = updated?.failedLogins ?? (current?.failedLogins ?? user.failedLogins) + 1
      if (count >= maxAttempts) {
        const locked = await tx.user.updateMany({
          where: {
            id: user.id,
            OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
          },
          data: { lockedUntil: new Date(now.getTime() + lockoutDuration) },
        })
        return { newFailedLogins: count, shouldLock: locked.count > 0 }
      }
      return { newFailedLogins: count, shouldLock: false }
    })
    if (shouldLock) {
      await invalidateUserAccountStatus(user.id)
    }

    void trackFailedAuth(getClientIpKey(req))
    logger.warn('Admin login attempt with invalid password', {
      userId: user.id,
      failedLogins: newFailedLogins,
    })
    sendUnauthorized(res, 'Invalid admin credentials')
    return
  }

  if (user.mfaEnabled) {
    logger.info('Admin login requires MFA', { adminId: user.id, email: user.email })
    const mfaSessionToken = jwt.sign(
      {
        userId: user.id,
        email: user.email,
        role: user.role,
        type: 'admin_mfa',
        jti: crypto.randomUUID(),
      },
      jwtConfig.accessSecret,
      { expiresIn: '5m', algorithm: jwtConfig.algorithm as jwt.Algorithm }
    )
    sendSuccess(res, {
      mfaRequired: true,
      userId: user.id,
      mfaSessionToken,
    })
    return
  }

  const loginNow = new Date()
  const loginUpdate = await prisma.user.updateMany({
    where: {
      id: user.id,
      deletedAt: null,
      role: { in: ['ADMIN', 'SUPERADMIN'] },
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: loginNow } }],
    },
    data: {
      lastActive: loginNow,
      failedLogins: 0,
      lockedUntil: null,
      loginCount: { increment: 1 },
      lastLoginAt: loginNow,
    },
  })
  if (loginUpdate.count === 0) {
    sendUnauthorized(res, 'Invalid admin credentials')
    return
  }

  const token = generateToken(user.id, user.email, user.role)
  const refreshToken = generateRefreshToken(user.id, user.email, user.role)
  await storeRefreshToken(user.id, refreshToken)

  logger.info('Admin login successful', { adminId: user.id, email: user.email })

  setAuthCookies(res, { accessToken: token, refreshToken }, req)

  sendSuccess(res, {
    user: {
      id: user.id,
      email: user.email,
      username: user.username ?? 'Admin',
      role: user.role,
    },
  })
})

export const setupAdminMfa = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) {
    sendNotFound(res, 'Admin user not found')
    return
  }
  const result = await MfaService.generateSecret(userId, user.email)
  sendSuccess(res, result, 'MFA secret generated successfully')
})

export const disableAdminMfa = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId
  const { token: rawToken } = (req.body ?? {}) as { token?: unknown }
  const token = typeof rawToken === 'string' ? rawToken.trim() : ''
  if (!token) {
    sendValidationError(res, 'MFA token is required to disable MFA')
    return
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { deletedAt: true, lockedUntil: true },
  })
  if (!user || user.deletedAt || (user.lockedUntil && user.lockedUntil > new Date())) {
    sendUnauthorized(res, 'Account is not active')
    return
  }
  const mfaAttemptKey = `admin_mfa_attempts:${userId}`
  const attempts = await cacheService.incrementWithExpiry(mfaAttemptKey, 1, 60_000)
  if (attempts > 5) {
    sendError(res, 'Too many MFA attempts. Try again later.', 429, 'MFA_RATE_LIMITED')
    return
  }
  const valid = await MfaService.validateToken(userId, token)
  if (!valid) {
    sendUnauthorized(res, 'Invalid MFA token')
    return
  }
  await cacheService.delete(mfaAttemptKey)
  await prisma.user.update({
    where: { id: userId },
    data: { mfaEnabled: false, mfaSecret: null },
  })
  await invalidateUserAccountStatus(userId)
  sendSuccess(res, null, 'MFA disabled successfully')
})

export const verifyMfa = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as {
    userId?: unknown
    token?: unknown
    mfaSessionToken?: unknown
  }
  const targetUserId =
    (typeof body.userId === 'string' ? body.userId : undefined) || req.user?.userId
  const token = typeof body.token === 'string' ? body.token.trim() : undefined

  if (!targetUserId || !token) {
    sendValidationError(res, 'User ID and MFA token are required')
    return
  }

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      email: true,
      username: true,
      role: true,
      mfaEnabled: true,
      deletedAt: true,
      lockedUntil: true,
    },
  })

  if (
    !user ||
    user.deletedAt ||
    (user.lockedUntil && user.lockedUntil > new Date()) ||
    (user.role !== 'ADMIN' && user.role !== 'SUPERADMIN')
  ) {
    sendUnauthorized(res, 'Invalid request')
    return
  }

  const mfaAttemptKey = `admin_mfa_attempts:${targetUserId}`

  // If user is currently enabling MFA from the security settings panel
  if (!user.mfaEnabled && req.user?.userId === targetUserId) {
    const attempts = await cacheService.incrementWithExpiry(mfaAttemptKey, 1, 60_000)
    if (attempts > 5) {
      sendError(res, 'Too many MFA attempts. Try again later.', 429, 'MFA_RATE_LIMITED')
      return
    }
    const verified = await MfaService.verifyAndEnable(targetUserId, token)
    if (!verified) {
      sendUnauthorized(res, 'Invalid verification code')
      return
    }
    await cacheService.delete(mfaAttemptKey)
    sendSuccess(res, { mfaEnabled: true }, 'MFA enabled successfully')
    return
  }

  // If verifying MFA during login (unauthenticated request), require and validate mfaSessionToken
  const mfaSessionToken = body.mfaSessionToken
  let mfaJti: string | undefined
  const ipKey = getClientIpKey(req)
  if (!req.user) {
    if (!mfaSessionToken || typeof mfaSessionToken !== 'string') {
      void trackFailedAuth(ipKey)
      sendUnauthorized(res, 'MFA session token is required')
      return
    }
    try {
      const decoded = jwt.verify(mfaSessionToken, jwtConfig.accessSecret, {
        algorithms: [jwtConfig.algorithm as jwt.Algorithm],
      }) as {
        userId: string
        type: string
        jti?: string
      }
      if (
        decoded.type !== 'admin_mfa' ||
        decoded.userId !== targetUserId ||
        typeof decoded.jti !== 'string' ||
        decoded.jti.trim().length === 0
      ) {
        void trackFailedAuth(ipKey)
        sendUnauthorized(res, 'Invalid MFA session token')
        return
      }
      mfaJti = decoded.jti
      if (await cacheService.get(`admin_mfa:used:${mfaJti}`)) {
        void trackFailedAuth(ipKey)
        sendUnauthorized(res, 'Expired or invalid MFA session token')
        return
      }
    } catch {
      void trackFailedAuth(ipKey)
      sendUnauthorized(res, 'Expired or invalid MFA session token')
      return
    }
  } else if (req.user.userId !== targetUserId && req.user.role !== 'SUPERADMIN') {
    sendForbidden(res, 'Not authorized to verify MFA for another user')
    return
  }

  // Rate limit: max 5 MFA attempts per minute per admin user
  const attempts = await cacheService.incrementWithExpiry(mfaAttemptKey, 1, 60_000)
  if (attempts > 5) {
    sendError(res, 'Too many MFA attempts. Try again later.', 429, 'MFA_RATE_LIMITED')
    return
  }

  const isValid = await MfaService.validateToken(targetUserId, token)
  if (!isValid) {
    void trackFailedAuth(ipKey)
    logger.warn('Invalid MFA token for admin user', { adminId: targetUserId })
    sendUnauthorized(res, 'Invalid MFA token')
    return
  }

  // Atomically claim the single-use MFA challenge via SET NX after OTP validation succeeds.
  // NOTE: Multi-replica production deployments require Redis so replay claims are shared globally.
  if (mfaJti) {
    const claimed = await cacheService.setNX(`admin_mfa:used:${mfaJti}`, '1', 300)
    if (!claimed) {
      void trackFailedAuth(ipKey)
      sendUnauthorized(res, 'Expired or invalid MFA session token')
      return
    }
  }
  await cacheService.delete(mfaAttemptKey)

  const loginNow = new Date()
  const loginUpdate = await prisma.user.updateMany({
    where: {
      id: user.id,
      deletedAt: null,
      role: { in: ['ADMIN', 'SUPERADMIN'] },
      OR: [{ lockedUntil: null }, { lockedUntil: { lte: loginNow } }],
    },
    data: {
      lastActive: loginNow,
      failedLogins: 0,
      lockedUntil: null,
      loginCount: { increment: 1 },
      lastLoginAt: loginNow,
    },
  })
  if (loginUpdate.count === 0) {
    sendUnauthorized(res, 'Invalid request')
    return
  }

  const accessToken = generateToken(user.id, user.email, user.role)
  const refreshToken = generateRefreshToken(user.id, user.email, user.role)
  await storeRefreshToken(user.id, refreshToken)

  logger.info('Admin MFA verified successfully', { adminId: targetUserId })

  setAuthCookies(res, { accessToken, refreshToken }, req)

  sendSuccess(res, {
    user: {
      id: user.id,
      email: user.email,
      username: user.username ?? 'Admin',
      role: user.role,
    },
  })
})

export const adminRegister = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { email, password, username, adminSecret } = (req.body ?? {}) as {
    email?: unknown
    password?: unknown
    username?: unknown
    adminSecret?: unknown
  }

  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    typeof username !== 'string' ||
    typeof adminSecret !== 'string' ||
    !email.trim() ||
    !password ||
    !username.trim() ||
    !adminSecret
  ) {
    sendError(res, 'All fields are required', 400, 'VALIDATION_ERROR')
    return
  }
  const normalizedEmail = email.toLowerCase().trim()
  const normalizedUsername = username.trim()

  const expectedSecret = process.env.ADMIN_SECRET
  if (!expectedSecret) {
    logger.error('Admin registration attempted but ADMIN_SECRET not configured')
    sendError(res, 'Admin registration is not properly configured', 500, 'CONFIG_ERROR')
    return
  }
  const adminSecretBuf = Buffer.from(adminSecret)
  const expectedSecretBuf = Buffer.from(expectedSecret)
  const secretsMatch =
    adminSecretBuf.length === expectedSecretBuf.length &&
    crypto.timingSafeEqual(adminSecretBuf, expectedSecretBuf)
  if (!secretsMatch) {
    logger.warn('Invalid admin registration attempt with wrong secret', { email: normalizedEmail })
    sendForbidden(res, 'Invalid admin registration secret')
    return
  }

  const isCallerAdmin = req.user?.role === 'ADMIN' || req.user?.role === 'SUPERADMIN'
  const hashedPassword = await bcrypt.hash(password, bcryptConfig.rounds)

  let outcome:
    | { status: 'forbidden' }
    | { status: 'conflict' }
    | {
        status: 'created'
        admin: {
          id: string
          email: string
          username: string | null
          role: UserRole
          createdAt: Date
        }
      }
  try {
    outcome = await prisma.$transaction(
      async tx => {
        // Initial admin setup is only permitted if no active administrator exists yet
        const existingAdminCount = await tx.user.count({
          where: {
            role: { in: ['ADMIN', 'SUPERADMIN'] },
            deletedAt: null,
          },
        })
        if (existingAdminCount > 0 && !isCallerAdmin) {
          return { status: 'forbidden' as const }
        }

        const existingUser = await tx.user.findUnique({
          where: { email: normalizedEmail },
        })
        if (existingUser) {
          return { status: 'conflict' as const }
        }

        const admin = await tx.user.create({
          data: {
            email: normalizedEmail,
            password: hashedPassword,
            username: normalizedUsername,
            role: 'ADMIN' as UserRole,
            avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(normalizedUsername)}`,
            xp: 0,
            level: 1,
            streak: 0,
            longestStreak: 0,
          },
          select: {
            id: true,
            email: true,
            username: true,
            role: true,
            createdAt: true,
          },
        })
        return { status: 'created' as const, admin }
      },
      { isolationLevel: 'Serializable' }
    )
  } catch (err) {
    const code = (err as { code?: string })?.code
    if (code === 'P2002' || code === 'P2034') {
      sendConflict(res, 'User with this email already exists')
      return
    }
    throw err
  }

  if (outcome.status === 'forbidden') {
    logger.warn('Rogue admin registration attempted when administrators already exist', {
      email: normalizedEmail,
    })
    sendForbidden(res, 'Initial admin setup is disabled because an administrator already exists')
    return
  }
  if (outcome.status === 'conflict') {
    sendConflict(res, 'User with this email already exists')
    return
  }

  const { admin } = outcome
  logger.info('Admin user created successfully', { adminId: admin.id, email: admin.email })

  // Only issue session cookies for initial bootstrap; never overwrite an existing admin's session.
  if (!isCallerAdmin) {
    const token = generateToken(admin.id, admin.email, admin.role)
    const refreshToken = generateRefreshToken(admin.id, admin.email, admin.role)
    await storeRefreshToken(admin.id, refreshToken)
    setAuthCookies(res, { accessToken: token, refreshToken }, req)
  }

  sendCreated(
    res,
    {
      user: {
        id: admin.id,
        email: admin.email,
        username: admin.username,
        role: admin.role,
      },
    },
    'Admin account created successfully'
  )
})
