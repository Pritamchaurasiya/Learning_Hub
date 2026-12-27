import { Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import jwt from 'jsonwebtoken'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'
import { asyncHandler } from '../utils/errorHandler'
import { generateToken, generateRefreshToken, hashToken } from '../utils/auth'
import { bcryptConfig, jwtConfig } from '../config'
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

const refreshTokenExpiresAt = (): Date => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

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
  const { email, password } = req.body as { email: string; password: string }

  if (!email || !password) {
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
    const lockExpired = Boolean(user.lockedUntil && user.lockedUntil <= new Date())
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: lockExpired
        ? { failedLogins: 1, lockedUntil: null }
        : { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    })
    const newFailedLogins = updated?.failedLogins ?? (lockExpired ? 1 : user.failedLogins + 1)
    if (newFailedLogins >= maxAttempts) {
      await prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() + lockoutDuration) },
      })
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
      { expiresIn: '5m', algorithm: 'HS256' }
    )
    sendSuccess(res, {
      mfaRequired: true,
      userId: user.id,
      mfaSessionToken,
    })
    return
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastActive: new Date(),
      failedLogins: 0,
      lockedUntil: null,
      loginCount: { increment: 1 },
      lastLoginAt: new Date(),
    },
  })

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
  const { token } = req.body
  if (!token) {
    sendValidationError(res, 'MFA token is required to disable MFA')
    return
  }
  const valid = await MfaService.validateToken(userId, token)
  if (!valid) {
    sendUnauthorized(res, 'Invalid MFA token')
    return
  }
  await prisma.user.update({
    where: { id: userId },
    data: { mfaEnabled: false, mfaSecret: null },
  })
  sendSuccess(res, null, 'MFA disabled successfully')
})

export const verifyMfa = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const targetUserId = (req.body?.userId as string | undefined) || req.user?.userId
  const token = req.body?.token as string | undefined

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

  // If user is currently enabling MFA from the security settings panel
  if (!user.mfaEnabled && req.user?.userId === targetUserId) {
    const verified = await MfaService.verifyAndEnable(targetUserId, token)
    if (!verified) {
      sendUnauthorized(res, 'Invalid verification code')
      return
    }
    sendSuccess(res, { mfaEnabled: true }, 'MFA enabled successfully')
    return
  }

  // If verifying MFA during login (unauthenticated request), require and validate mfaSessionToken
  const mfaSessionToken = req.body?.mfaSessionToken as string | undefined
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
        algorithms: ['HS256'],
      }) as {
        userId: string
        type: string
        jti?: string
      }
      if (decoded.type !== 'admin_mfa' || decoded.userId !== targetUserId) {
        void trackFailedAuth(ipKey)
        sendUnauthorized(res, 'Invalid MFA session token')
        return
      }
      mfaJti = typeof decoded.jti === 'string' && decoded.jti.length > 0 ? decoded.jti : undefined
      if (mfaJti && (await cacheService.get(`admin_mfa:used:${mfaJti}`))) {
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
  const mfaAttemptKey = `admin_mfa_attempts:${targetUserId}`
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

  // Mark challenge single-use and clear per-user rate limit on success
  if (mfaJti) {
    await cacheService.set(`admin_mfa:used:${mfaJti}`, '1', 300)
  }
  await cacheService.delete(mfaAttemptKey)

  await prisma.user.update({
    where: { id: user.id },
    data: {
      lastActive: new Date(),
      failedLogins: 0,
      lockedUntil: null,
      loginCount: { increment: 1 },
      lastLoginAt: new Date(),
    },
  })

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
  const { email, password, username, adminSecret } = req.body as {
    email: string
    password: string
    username: string
    adminSecret: string
  }

  if (!email || !password || !username || !adminSecret) {
    sendError(res, 'All fields are required', 400, 'VALIDATION_ERROR')
    return
  }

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
    logger.warn('Invalid admin registration attempt with wrong secret', { email })
    sendForbidden(res, 'Invalid admin registration secret')
    return
  }

  // Initial admin setup is only permitted if no active administrator exists yet
  const existingAdminCount = await prisma.user.count({
    where: {
      role: { in: ['ADMIN', 'SUPERADMIN'] },
      deletedAt: null,
    },
  })
  const isCallerAdmin = req.user?.role === 'ADMIN' || req.user?.role === 'SUPERADMIN'
  if (existingAdminCount > 0 && !isCallerAdmin) {
    logger.warn('Rogue admin registration attempted when administrators already exist', { email })
    sendForbidden(res, 'Initial admin setup is disabled because an administrator already exists')
    return
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
  })

  if (existingUser?.deletedAt) {
    sendConflict(res, 'User with this email already exists')
    return
  }

  if (existingUser) {
    sendConflict(res, 'User with this email already exists')
    return
  }

  const hashedPassword = await bcrypt.hash(password, bcryptConfig.rounds)

  const admin = await prisma.user.create({
    data: {
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      username,
      role: 'ADMIN' as UserRole,
      avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(username)}`,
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

  logger.info('Admin user created successfully', { adminId: admin.id, email: admin.email })

  const token = generateToken(admin.id, admin.email, admin.role)
  const refreshToken = generateRefreshToken(admin.id, admin.email, admin.role)
  await storeRefreshToken(admin.id, refreshToken)

  setAuthCookies(res, { accessToken: token, refreshToken }, req)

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
