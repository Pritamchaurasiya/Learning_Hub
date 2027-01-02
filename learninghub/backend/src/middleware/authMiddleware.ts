import crypto from 'crypto'
import { Request, Response, NextFunction } from 'express'
import { verifyAccessToken } from '../utils/auth'
import { prisma } from '../prismaClient'
import { sessionConfig } from '../config/security'
import { sendError } from '../utils/responseHelper'
import { cacheService } from '../services/CacheService'
import logger from '../utils/logger'
import { getAccessTokenFromCookie } from '../utils/cookies'

type UserAccountStatus = {
  id: string
  deletedAt: Date | string | null
  lockedUntil: Date | string | null
}

export interface DecodedTokenWithIat {
  userId: string
  email: string
  role: string
  iat?: number
}

const AUTH_STATUS_CACHE_TTL_SECONDS = 30
const MAX_SESSION_ID_LENGTH = 256
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,256}$/
const MAX_REVOKE_EPOCH_ENTRIES = 10_000

// Monotonic per-user epoch bumped on account/session invalidation to prevent stale cache writes
// from landing after a concurrent cacheService.delete / deleteByPrefix.
let nextRevokeEpoch = 1
let evictedRevokeEpochFloor = 0
const userRevokeEpochs = new Map<string, number>()

const getUserRevokeEpoch = (userId: string): number =>
  userRevokeEpochs.get(userId) ?? evictedRevokeEpochFloor

const bumpUserRevokeEpoch = (userId: string): number => {
  const epoch = nextRevokeEpoch++
  userRevokeEpochs.delete(userId)
  userRevokeEpochs.set(userId, epoch)
  if (userRevokeEpochs.size > MAX_REVOKE_EPOCH_ENTRIES) {
    const oldestKey = userRevokeEpochs.keys().next().value
    if (oldestKey !== undefined) {
      const oldestEpoch = userRevokeEpochs.get(oldestKey) ?? 0
      if (oldestEpoch > evictedRevokeEpochFloor) {
        evictedRevokeEpochFloor = oldestEpoch
      }
      userRevokeEpochs.delete(oldestKey)
    }
  }
  return epoch
}

// In-flight single-flight coalescing maps to prevent thundering herds on concurrent requests
const inFlightStatusPromises = new Map<string, { promise: Promise<UserAccountStatus | null> }>()
const inFlightSessionPromises = new Map<
  string,
  { promise: Promise<{ id: string; lastUsedAt: Date; createdAt: Date } | null> }
>()

export const getCachedUserAccountStatus = async (
  userId: string
): Promise<UserAccountStatus | null> => {
  // SECURITY/PERF TRADEOFF: account status (deletedAt/lockedUntil) is cached briefly
  // to avoid a DB hit per request. TTL is intentionally short (30s) so
  // deactivate/lock propagates quickly.
  const cacheKey = `auth:user:${userId}`
  const cached = await cacheService.get<UserAccountStatus>(cacheKey)
  if (cached) {
    return cached
  }

  // Single-flight coalescing: check if an identical query is already running
  const inFlight = inFlightStatusPromises.get(userId)
  if (inFlight) {
    return inFlight.promise
  }

  const entry: { promise: Promise<UserAccountStatus | null> } = {
    promise: undefined as unknown as Promise<UserAccountStatus | null>,
  }
  entry.promise = (async () => {
    try {
      const user = (await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, deletedAt: true, lockedUntil: true },
      })) as UserAccountStatus | null

      if (user && inFlightStatusPromises.get(userId) === entry) {
        await cacheService.set(cacheKey, user, AUTH_STATUS_CACHE_TTL_SECONDS)
        if (inFlightStatusPromises.get(userId) !== entry) {
          await cacheService.delete(cacheKey)
        }
      }
      return user
    } finally {
      if (inFlightStatusPromises.get(userId) === entry) {
        inFlightStatusPromises.delete(userId)
      }
    }
  })()

  inFlightStatusPromises.set(userId, entry)
  return entry.promise
}

export const invalidateUserSessions = async (userId: string): Promise<void> => {
  bumpUserRevokeEpoch(userId)
  const prefix = `${userId}:`
  for (const key of inFlightSessionPromises.keys()) {
    if (key.startsWith(prefix)) {
      inFlightSessionPromises.delete(key)
    }
  }
  if (typeof cacheService.deleteByPrefix === 'function') {
    await cacheService.deleteByPrefix(`session:${userId}:`)
  }
}

export const invalidateUserAccountStatus = async (userId: string): Promise<void> => {
  inFlightStatusPromises.delete(userId)
  const results = await Promise.allSettled([
    cacheService.delete(`auth:user:${userId}`),
    invalidateUserSessions(userId),
  ])
  for (const result of results) {
    if (result.status === 'rejected') {
      logger.error(
        `[authMiddleware.invalidateUserAccountStatus] Cache revocation failed for user ${userId}`,
        result.reason instanceof Error ? result.reason : new Error(String(result.reason))
      )
    }
  }
}

const isAccountActive = (user: UserAccountStatus): boolean => {
  if (user.deletedAt) return false
  if (user.lockedUntil === null || user.lockedUntil === undefined) return true
  if (!(user.lockedUntil instanceof Date) && typeof user.lockedUntil !== 'string') return false
  const lockedUntilMs =
    user.lockedUntil instanceof Date
      ? user.lockedUntil.getTime()
      : new Date(user.lockedUntil).getTime()
  // Fail closed on corrupt/unparseable lockedUntil values
  if (!Number.isFinite(lockedUntilMs)) return false
  return lockedUntilMs <= Date.now()
}

const isTokenRevoked = async (
  token: string,
  decoded: DecodedTokenWithIat
): Promise<'TOKEN_REVOKED' | 'SESSION_REVOKED_GLOBALLY' | null> => {
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex')
  const [isBlacklisted, userLogoutAllTime] = await Promise.all([
    cacheService.get(`bl:token:${hashedToken}`),
    cacheService.get<number | string>(`bl:user:${decoded.userId}`),
  ])
  if (isBlacklisted) {
    return 'TOKEN_REVOKED'
  }

  if (userLogoutAllTime !== null && userLogoutAllTime !== undefined) {
    const blMs =
      typeof userLogoutAllTime === 'number' ? userLogoutAllTime : Number(userLogoutAllTime)
    if (
      !Number.isFinite(blMs) ||
      typeof decoded.iat !== 'number' ||
      !Number.isFinite(decoded.iat)
    ) {
      return 'SESSION_REVOKED_GLOBALLY'
    }
    if (decoded.iat * 1000 <= blMs) {
      return 'SESSION_REVOKED_GLOBALLY'
    }
  }

  return null
}

const extractValidatedSessionId = (
  headers: Request['headers']
): { ok: true; sessionId?: string } | { ok: false } => {
  const primary = headers['x-auth-session-id']
  const secondary = headers['x-user-session-id']

  if (primary !== undefined && secondary !== undefined && primary !== secondary) {
    return { ok: false }
  }
  const raw = primary ?? secondary
  if (raw === undefined) {
    return { ok: true }
  }
  if (typeof raw !== 'string') {
    return { ok: false }
  }
  if (raw === '') {
    return { ok: false }
  }
  const trimmed = raw.trim()
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_SESSION_ID_LENGTH ||
    !SESSION_ID_PATTERN.test(trimmed)
  ) {
    return { ok: false }
  }
  return { ok: true, sessionId: trimmed }
}

const parseValidSessionDate = (value: unknown): Date | null => {
  if (!(value instanceof Date) && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isFinite(date.getTime()) ? date : null
}

const validateUserSession = async (
  userId: string,
  sessionId: string
): Promise<'OK' | 'SESSION_EXPIRED' | 'SESSION_IDLE_TIMEOUT' | 'SESSION_ABSOLUTE_TIMEOUT'> => {
  const sessionLoadEpoch = getUserRevokeEpoch(userId)
  const sessionFlightKey = `${userId}:${sessionId}`
  const sessionCacheKey = `session:${userId}:${sessionId}`
  let session = await cacheService.get<{
    id: string
    lastUsedAt: Date | string
    createdAt: Date | string
  }>(sessionCacheKey)

  if (session) {
    const parsedLast = parseValidSessionDate(session.lastUsedAt)
    const parsedCreated = parseValidSessionDate(session.createdAt)
    if (!parsedLast || !parsedCreated) {
      await cacheService.delete(sessionCacheKey)
      return 'SESSION_EXPIRED'
    }
    session = { id: session.id, lastUsedAt: parsedLast, createdAt: parsedCreated }
  } else {
    const inFlightSession = inFlightSessionPromises.get(sessionFlightKey)
    if (inFlightSession) {
      session = await inFlightSession.promise
    } else {
      const sessionEntry: {
        promise: Promise<{ id: string; lastUsedAt: Date; createdAt: Date } | null>
      } = {
        promise: undefined as unknown as Promise<{
          id: string
          lastUsedAt: Date
          createdAt: Date
        } | null>,
      }
      sessionEntry.promise = (async () => {
        try {
          const dbSession = await prisma.userSession.findFirst({
            where: {
              userId,
              sessionToken: sessionId,
              isRevoked: false,
              expiresAt: { gt: new Date() },
            },
            select: { id: true, lastUsedAt: true, createdAt: true },
          })

          if (dbSession) {
            if (inFlightSessionPromises.get(sessionFlightKey) === sessionEntry) {
              await cacheService.set(sessionCacheKey, dbSession, 300)
              if (inFlightSessionPromises.get(sessionFlightKey) !== sessionEntry) {
                await cacheService.delete(sessionCacheKey)
              }
            }
            return {
              id: dbSession.id,
              lastUsedAt: new Date(dbSession.lastUsedAt),
              createdAt: new Date(dbSession.createdAt),
            }
          }
          return null
        } finally {
          if (inFlightSessionPromises.get(sessionFlightKey) === sessionEntry) {
            inFlightSessionPromises.delete(sessionFlightKey)
          }
        }
      })()

      inFlightSessionPromises.set(sessionFlightKey, sessionEntry)
      session = await sessionEntry.promise
    }
  }

  if (!session) {
    return 'SESSION_EXPIRED'
  }

  const lastUsedAtDate = parseValidSessionDate(session.lastUsedAt)
  const createdAtDate = parseValidSessionDate(session.createdAt)
  if (!lastUsedAtDate || !createdAtDate) {
    await cacheService.delete(sessionCacheKey)
    return 'SESSION_EXPIRED'
  }

  const now = Date.now()
  const idleMs = now - lastUsedAtDate.getTime()
  if (idleMs > sessionConfig.idleTimeoutMinutes * 60 * 1000) {
    await prisma.userSession.updateMany({
      where: { id: session.id, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(now) },
    })
    await cacheService.delete(sessionCacheKey)
    return 'SESSION_IDLE_TIMEOUT'
  }

  const sessionAgeMs = now - createdAtDate.getTime()
  if (sessionAgeMs > sessionConfig.absoluteTimeoutMinutes * 60 * 1000) {
    await prisma.userSession.updateMany({
      where: { id: session.id, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(now) },
    })
    await cacheService.delete(sessionCacheKey)
    return 'SESSION_ABSOLUTE_TIMEOUT'
  }

  if (idleMs > 60000 && getUserRevokeEpoch(userId) === sessionLoadEpoch) {
    const updatedSession = { ...session, lastUsedAt: new Date(now) }
    await cacheService.set(sessionCacheKey, updatedSession, 300)
    if (getUserRevokeEpoch(userId) !== sessionLoadEpoch) {
      await cacheService.delete(sessionCacheKey)
    } else {
      prisma.userSession
        .updateMany({
          where: { id: session.id, isRevoked: false },
          data: { lastUsedAt: new Date(now) },
        })
        .catch((err: unknown) =>
          logger.error(
            'Failed to update session lastUsedAt',
            err instanceof Error ? err : new Error(String(err))
          )
        )
    }
  }

  return 'OK'
}

export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization
    const cookieToken = getAccessTokenFromCookie(req)
    // Prefer httpOnly cookie over Authorization header for security
    // Authorization header is kept as fallback for API clients / mobile apps
    const token =
      cookieToken || (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null)

    if (!token) {
      sendError(res, 'Authentication required', 401, 'NO_TOKEN')
      return
    }

    try {
      const decoded = verifyAccessToken(token) as DecodedTokenWithIat

      const revokedReason = await isTokenRevoked(token, decoded)
      if (revokedReason) {
        sendError(
          res,
          revokedReason === 'SESSION_REVOKED_GLOBALLY'
            ? 'Session revoked globally'
            : 'Token has been revoked',
          401,
          'TOKEN_REVOKED'
        )
        return
      }

      const user = await getCachedUserAccountStatus(decoded.userId)

      if (!user) {
        sendError(res, 'User not found', 401, 'USER_NOT_FOUND')
        return
      }

      if (!isAccountActive(user)) {
        sendError(
          res,
          user.deletedAt ? 'Account has been deactivated' : 'Account is temporarily locked',
          401,
          user.deletedAt ? 'ACCOUNT_DEACTIVATED' : 'ACCOUNT_LOCKED'
        )
        return
      }

      req.user = {
        userId: decoded.userId,
        email: decoded.email,
        role: decoded.role,
      }

      const sessionHeader = extractValidatedSessionId(req.headers)
      if (!sessionHeader.ok) {
        sendError(res, 'Session expired or invalid', 401, 'SESSION_EXPIRED')
        return
      }
      if (sessionHeader.sessionId) {
        const sessionStatus = await validateUserSession(decoded.userId, sessionHeader.sessionId)
        if (sessionStatus !== 'OK') {
          const message =
            sessionStatus === 'SESSION_IDLE_TIMEOUT'
              ? 'Session expired due to inactivity'
              : sessionStatus === 'SESSION_ABSOLUTE_TIMEOUT'
                ? 'Session expired'
                : 'Session expired or invalid'
          sendError(res, message, 401, sessionStatus)
          return
        }
      }

      next()
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TokenExpiredError' || error.message === 'Token expired')
      ) {
        sendError(res, 'Token expired', 401, 'TOKEN_EXPIRED')
        return
      }
      sendError(res, 'Invalid token', 401, 'INVALID_TOKEN')
    }
  } catch (error) {
    logger.error(
      'Authentication middleware error',
      error instanceof Error ? error : new Error(String(error))
    )
    sendError(res, 'Authentication error', 500, 'AUTH_ERROR')
  }
}

export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization
    const cookieToken = getAccessTokenFromCookie(req)
    // Prefer httpOnly cookie over Authorization header for security
    // Authorization header is kept as fallback for API clients / mobile apps
    const token =
      cookieToken || (authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null)

    if (!token) {
      next()
      return
    }

    let decoded: DecodedTokenWithIat
    try {
      decoded = verifyAccessToken(token) as DecodedTokenWithIat
    } catch {
      // Invalid or expired token is OK for optional auth
      next()
      return
    }

    const revokedReason = await isTokenRevoked(token, decoded)
    if (!revokedReason) {
      const user = await getCachedUserAccountStatus(decoded.userId)
      if (user && isAccountActive(user)) {
        const sessionHeader = extractValidatedSessionId(req.headers)
        if (!sessionHeader.ok) {
          next()
          return
        }
        if (sessionHeader.sessionId) {
          const sessionStatus = await validateUserSession(decoded.userId, sessionHeader.sessionId)
          if (sessionStatus !== 'OK') {
            next()
            return
          }
        }
        req.user = { userId: decoded.userId, email: decoded.email, role: decoded.role }
      }
    }

    next()
  } catch (error) {
    logger.error(
      'Optional auth middleware error',
      error instanceof Error ? error : new Error(String(error))
    )
    next()
  }
}

export const authorize = (...allowedRoles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, 'Authentication required', 401, 'NO_TOKEN')
      return
    }

    if (!allowedRoles.includes(req.user.role)) {
      sendError(res, 'Insufficient permissions', 403, 'FORBIDDEN')
      return
    }

    next()
  }
}

export const authorizeAdmin = authorize('ADMIN', 'SUPERADMIN')
export const authorizeInstructor = authorize('INSTRUCTOR', 'ADMIN', 'SUPERADMIN')
export const authorizeSuperAdmin = authorize('SUPERADMIN')

export { requestId, requestLogger } from './requestLogger'
