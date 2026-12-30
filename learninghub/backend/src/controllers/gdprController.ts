import bcrypt from 'bcryptjs'
import { Request, Response } from 'express'
import { prisma } from '../prismaClient'
import { sendSuccess, sendError } from '../utils/responseHelper'
import { asyncHandler } from '../utils/errorHandler'
import { clearAuthCookies } from '../utils/cookies'
import { invalidateUserAccountStatus } from '../middleware/authMiddleware'
import { getUserBlacklistTtlSeconds } from '../config/security'
import { cacheService } from '../services/CacheService'

export const exportUserData = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.userId

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      // Capped recency windows (not full history) + route throttling required —
      // see authController.exportUserData note. Large accounts paginate.
      testResults: {
        select: { testId: true, score: true, completedAt: true },
        orderBy: { completedAt: 'desc' },
        take: 500,
      },
      achievements: {
        select: { name: true, unlockedAt: true },
        orderBy: { unlockedAt: 'desc' },
        take: 200,
      },
      activityLogs: { select: { activityType: true, createdAt: true }, take: 100 },
    },
  })

  if (!user) {
    sendError(res, 'User not found', 404)
    return
  }

  const exportData = {
    exportDate: new Date().toISOString(),
    personalInfo: {
      email: user.email,
      username: user.username,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    },
    learningData: {
      totalXP: user.xp,
      level: user.level,
      progress: [],
      testScores: user.testResults.map((t: any) => ({
        testId: t.testId,
        score: t.score,
        completedAt: t.completedAt,
      })),
      achievements: user.achievements.map((a: any) => ({
        name: a.name,
        unlockedAt: a.unlockedAt,
      })),
    },
    activityHistory: user.activityLogs.map((l: any) => ({
      activityType: l.activityType,
      timestamp: l.createdAt,
    })),
  }

  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Content-Disposition', `attachment; filename="user-data-${userId}.json"`)
  sendSuccess(res, exportData, 'Data exported successfully')
})

export const deleteUserAccount = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const userId = req.user!.userId

    const { password } = req.body
    if (typeof password !== 'string' || password.length === 0) {
      sendError(res, 'Password required for account deletion', 400)
      return
    }

    // Verify password
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user || user.deletedAt) {
      sendError(res, 'User not found', 404)
      return
    }
    const isValid = await bcrypt.compare(password, user.password ?? '')

    if (!isValid) {
      sendError(res, 'Invalid password', 401)
      return
    }

    const now = new Date()
    // Anonymize PII, clear MFA/linked identities/tokens, and revoke all sessions atomically.
    await prisma.$transaction([
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now, revokedBy: 'GDPR_DELETE' },
      }),
      prisma.userSession.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: now, revokedReason: 'GDPR_DELETE' },
      }),
      prisma.passwordResetToken.deleteMany({ where: { userId } }),
      prisma.verificationToken.deleteMany({ where: { userId } }),
      prisma.firebaseIdentity.deleteMany({ where: { userId } }),
      prisma.user.update({
        where: { id: userId },
        data: {
          email: `deleted-${userId}@anonymized.local`,
          username: `deleted-${userId}`,
          password: '',
          mfaEnabled: false,
          mfaSecret: null,
          dateOfBirth: null,
          bio: null,
          avatar: null,
          location: null,
          website: null,
          failedLogins: 0,
          lockedUntil: null,
          deletedAt: now,
        },
      }),
    ])

    // Store numeric ms timestamp so authMiddleware's `decoded.iat * 1000 < blTime` revokes active JWTs.
    await Promise.allSettled([
      cacheService.set(`bl:user:${userId}`, Date.now(), getUserBlacklistTtlSeconds(86_400)),
      cacheService.delete(cacheService.userKey(userId)),
      invalidateUserAccountStatus(userId),
    ])
    clearAuthCookies(res, req)

    sendSuccess(res, null, 'Account deleted successfully')
  }
)
