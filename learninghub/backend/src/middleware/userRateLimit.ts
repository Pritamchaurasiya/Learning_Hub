import { Request, Response, NextFunction } from 'express'
import { sendError } from '../utils/responseHelper'

interface UserRateLimitConfig {
  windowMs: number
  maxRequests: number
  message?: string
}

interface RateLimitRecord {
  userId: string
  endpoint: string
  requestCount: number
  windowStart: Date
  windowEnd: Date
}

const userRateLimitStore = new Map<string, RateLimitRecord>()
const MAX_RATE_LIMIT_ENTRIES = 10_000

export function createUserRateLimit(config: UserRateLimitConfig) {
  const { windowMs, maxRequests, message } = config

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.userId
    if (!userId) {
      next()
      return
    }

    // Normalize path (prefer matched route pattern, lowercase, collapse slashes, strip trailing slash).
    const routePath = typeof req.route?.path === 'string' ? req.route.path : req.path || ''
    const endpoint =
      `${req.baseUrl || ''}${routePath}`
        .toLowerCase()
        .replace(/\/+/g, '/')
        .replace(/(?!^)\/$/, '')
        .slice(0, 200) || '/'
    const key = `${userId}:${endpoint}`

    const now = new Date()
    let record = userRateLimitStore.get(key)

    if (!record || now >= record.windowEnd) {
      if (record) {
        userRateLimitStore.delete(key)
      } else if (userRateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
        cleanupExpiredRateLimits()
        if (userRateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
          const oldestKey = userRateLimitStore.keys().next().value
          if (oldestKey) userRateLimitStore.delete(oldestKey)
        }
      }
      record = {
        userId,
        endpoint,
        requestCount: 1,
        windowStart: now,
        windowEnd: new Date(now.getTime() + windowMs),
      }
      userRateLimitStore.set(key, record)
    } else {
      record.requestCount++
      // Refresh LRU insertion order
      userRateLimitStore.delete(key)
      userRateLimitStore.set(key, record)
    }

    const remaining = Math.max(0, maxRequests - record.requestCount)
    const resetEpochSec = Math.ceil(record.windowEnd.getTime() / 1000)
    res.set('X-RateLimit-Limit', maxRequests.toString())
    res.set('X-RateLimit-Remaining', remaining.toString())
    res.set('X-RateLimit-Reset', resetEpochSec.toString())

    if (record.requestCount > maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((record.windowEnd.getTime() - now.getTime()) / 1000)
      )
      res.set('Retry-After', retryAfterSec.toString())
      sendError(
        res,
        message ?? `Too many requests. Try again in ${retryAfterSec} seconds`,
        429,
        'RATE_LIMIT_EXCEEDED'
      )
      return
    }

    next()
  }
}

export async function getUserRateLimitStatus(
  userId: string,
  maxRequests: number = 100
): Promise<{
  endpoints: Array<{ endpoint: string; remaining: number; limit: number; resetAt: Date }>
}> {
  const now = new Date()
  const endpoints: Array<{ endpoint: string; remaining: number; limit: number; resetAt: Date }> = []

  for (const [, record] of userRateLimitStore.entries()) {
    if (record.userId === userId && now <= record.windowEnd) {
      endpoints.push({
        endpoint: record.endpoint,
        remaining: Math.max(0, maxRequests - record.requestCount),
        limit: maxRequests,
        resetAt: record.windowEnd,
      })
    }
  }

  return { endpoints }
}

export function cleanupExpiredRateLimits(): void {
  const now = new Date()
  for (const [key, record] of userRateLimitStore.entries()) {
    if (now > record.windowEnd) {
      userRateLimitStore.delete(key)
    }
  }
}

const cleanupInterval = setInterval(cleanupExpiredRateLimits, 5 * 60 * 1000)
cleanupInterval.unref?.()

export function stopUserRateLimitCleanup(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval)
  }
}

export default createUserRateLimit
