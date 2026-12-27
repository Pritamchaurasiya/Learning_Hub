/**
 * Redis Cache Middleware
 *
 * Uses Redis for distributed caching across multiple backend instances.
 * Falls back to in-memory NodeCache when Redis is unavailable.
 *
 * Features:
 *  - User-scoped cache keys for authenticated endpoints
 *  - Configurable TTL per endpoint
 *  - Cache invalidation by pattern
 *  - Graceful degradation to NodeCache
 */

import crypto from 'node:crypto'
import NodeCache from 'node-cache'
import { Request, Response, NextFunction } from 'express'
import { cacheService } from '../services/CacheService'
import logger from '../utils/logger'

// Bounded fallback in-memory cache prevents OOM on Redis outages with unique URLs.
const fallbackCache = new NodeCache({ stdTTL: 300, checkperiod: 120, maxKeys: 1000 })

function safeFallbackSet(key: string, value: unknown, ttl: number): void {
  try {
    fallbackCache.set(key, value, ttl)
  } catch {
    // node-cache throws ECACHEFULL when maxKeys is reached; never break 200 GET responses.
  }
}

/** Linear-time wildcard matcher (supports `*`) — eliminates ReDoS on user/pattern input. */
function matchesGlob(text: string, pattern: string): boolean {
  const parts = pattern.split(/\*+/)
  if (parts.length === 1) return text === parts[0]
  let pos = 0
  if (parts[0]) {
    if (!text.startsWith(parts[0])) return false
    pos = parts[0].length
  }
  const last = parts[parts.length - 1]
  for (let i = 1; i < parts.length - 1; i++) {
    const part = parts[i]
    if (!part) continue
    const idx = text.indexOf(part, pos)
    if (idx === -1) return false
    pos = idx + part.length
  }
  if (last) {
    return text.endsWith(last) && text.length - last.length >= pos
  }
  return true
}

function buildHttpCacheKey(req: Request): string {
  const rawUrl = req.originalUrl || req.url
  const safeUrl =
    rawUrl.length > 120
      ? `${rawUrl.slice(0, 64)}:${crypto.createHash('sha256').update(rawUrl).digest('hex').slice(0, 24)}`
      : rawUrl
  return cacheService.generateKey('http', safeUrl, req.user?.userId ?? 'anonymous')
}

export const redisCacheMiddleware = (durationInSeconds: number) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== 'GET') {
      next()
      return
    }

    const key = buildHttpCacheKey(req)

    const isAuth = !!req.user?.userId
    const cacheControlHeader = `${isAuth ? 'private' : 'public'}, max-age=${Math.min(durationInSeconds, 60)}, stale-while-revalidate=300`

    try {
      // Try Redis first
      const cached = await cacheService.get<any>(key)
      if (cached) {
        if (process.env.NODE_ENV !== 'test') {
          logger.info(`[RedisCache] HIT for ${key}`)
        }
        if (!res.headersSent) {
          res.setHeader('Cache-Control', cacheControlHeader)
          res.setHeader('X-Cache', 'HIT')
        }
        const data = typeof cached === 'string' ? JSON.parse(cached) : cached
        res.json(data)
        return
      }

      if (process.env.NODE_ENV !== 'test') {
        logger.info(`[RedisCache] MISS for ${key}`)
      }

      // Override res.json to capture and cache
      const originalJson = res.json.bind(res)
      res.json = (body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (!res.headersSent) {
            res.setHeader('Cache-Control', cacheControlHeader)
            res.setHeader('X-Cache', 'MISS')
          }
          try {
            cacheService.set(key, body, durationInSeconds).catch(() => {
              safeFallbackSet(key, body, durationInSeconds)
            })
          } catch {
            safeFallbackSet(key, body, durationInSeconds)
          }
        }
        return originalJson(body)
      }

      next()
    } catch {
      // Redis unavailable — use unified key in fallback cache
      const fallbackCached = fallbackCache.get(key)
      if (fallbackCached) {
        if (!res.headersSent) {
          res.setHeader('Cache-Control', cacheControlHeader)
          res.setHeader('X-Cache', 'HIT-FALLBACK')
        }
        res.json(fallbackCached)
        return
      }

      const originalJson = res.json.bind(res)
      res.json = (body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          if (!res.headersSent) {
            res.setHeader('Cache-Control', cacheControlHeader)
            res.setHeader('X-Cache', 'MISS-FALLBACK')
          }
          safeFallbackSet(key, body, durationInSeconds)
        }
        return originalJson(body)
      }

      next()
    }
  }
}

/**
 * Invalidate cache by pattern.
 */
export async function invalidateCache(pattern: string): Promise<void> {
  // Always evict matching entries from the local fallbackCache using linear glob matching.
  const localKeys = fallbackCache
    .keys()
    .filter(k => matchesGlob(k, pattern) || matchesGlob(k, `*${pattern}*`))
  if (localKeys.length > 0) {
    fallbackCache.del(localKeys)
  }

  try {
    if (!pattern.startsWith('http:')) {
      await Promise.allSettled([
        cacheService.deletePattern(pattern),
        cacheService.deletePattern(`http:*${pattern}*`),
        cacheService.deletePattern(`*${pattern}*`),
      ])
    } else {
      await cacheService.deletePattern(pattern)
    }
  } catch {
    fallbackCache.flushAll()
  }
}

/**
 * Cache invalidation middleware for write operations.
 */
export function cacheInvalidation(pattern: string) {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    const originalJson = _res.json.bind(_res)
    _res.json = (body: unknown) => {
      if (_res.statusCode >= 200 && _res.statusCode < 300) {
        invalidateCache(pattern).catch(err =>
          logger.error(
            '[Cache] Invalidation failed',
            err instanceof Error ? err : new Error(String(err))
          )
        )
      }
      return originalJson(body)
    }
    next()
  }
}
