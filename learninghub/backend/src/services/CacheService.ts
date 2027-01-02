/* eslint-disable security/detect-non-literal-regexp */
import crypto from 'node:crypto'
import { createClient } from 'redis'
import NodeCache from 'node-cache'
import logger from '../utils/logger'

type RedisClient = Awaited<ReturnType<typeof createClient>>

type RedisOperation<T> = () => Promise<T>

export class CacheService {
  private client: RedisClient | null = null
  private memoryCache = new NodeCache({ stdTTL: 300, maxKeys: 5000 })
  private connectionPromise: Promise<void> | null = null
  private reconnectTimer: NodeJS.Timeout | null = null
  private healthCheckInterval: NodeJS.Timeout | null = null
  private readonly DEFAULT_TTL = 300 // 5 minutes
  private readonly EXTENDED_TTL = 3600 // 1 hour
  private readonly SHORT_TTL = 60 // 1 minute
  private readonly HEALTH_CHECK_INTERVAL_MS = 30_000
  private readonly RECONNECT_INTERVAL_MS = 30_000
  private readonly version = process.env.CACHE_VERSION ?? '1'
  private inFlight = new Map<string, Promise<any>>()

  // Lua script for atomic increment + conditional TTL set
  // Only sets PEXPIRE on first increment to avoid extending the window on each request
  private readonly INCR_WITH_EXPIRY_SCRIPT = `
    local current = redis.call('INCRBY', KEYS[1], ARGV[2])
    if current == tonumber(ARGV[2]) then
      redis.call('PEXPIRE', KEYS[1], ARGV[1])
    end
    return current
  ` as const

  async connect(): Promise<void> {
    if (this.client) return
    if (this.connectionPromise) return this.connectionPromise

    const redisEnabled = process.env.REDIS_ENABLED === 'true'
    const redisUrl = process.env.REDIS_URL

    if (!redisEnabled || !redisUrl) {
      if (!redisEnabled && redisUrl) {
        logger.warn(
          '[CacheService] Redis configured but disabled (REDIS_ENABLED=false), using in-memory cache'
        )
      } else {
        logger.warn('[CacheService] REDIS_URL not set, caching disabled')
      }
      return
    }

    this.connectionPromise = this.initializeClient(redisUrl)

    try {
      await this.connectionPromise
    } finally {
      this.connectionPromise = null
    }
  }

  private async initializeClient(redisUrl: string): Promise<void> {
    if (this.client) return

    const client = createClient({
      url: redisUrl,
      socket: {
        reconnectStrategy: retries => {
          if (retries > 10) {
            logger.warn(
              '[CacheService] Redis reconnection failed after 10 attempts, falling back to memory cache'
            )
            return new Error('Max retries exceeded')
          }
          return Math.min(Math.pow(2, retries) * 100, 30000)
        },
      },
    })

    client.on('error', err => {
      logger.error(
        '[CacheService] Redis Client Error:',
        err instanceof Error ? err : new Error(String(err))
      )
    })

    client.on('reconnecting', () => {
      logger.warn('[CacheService] Redis reconnecting...')
    })

    try {
      await client.connect()
      this.client = client
      this.startHealthCheckLoop()
      logger.info('[CacheService] Redis connected successfully')
    } catch (error) {
      await client
        .disconnect()
        .catch(err =>
          logger.error(
            '[CacheService] Failed to disconnect Redis client after connection error',
            err instanceof Error ? err : new Error(String(err))
          )
        )
      logger.error(
        '[CacheService] Failed to connect to Redis:',
        error instanceof Error ? error : new Error(String(error))
      )
      throw error
    }
  }

  private startHealthCheckLoop(): void {
    if (this.healthCheckInterval) return

    this.healthCheckInterval = setInterval(() => {
      void this.healthCheck()
    }, this.HEALTH_CHECK_INTERVAL_MS)
    this.healthCheckInterval.unref?.()
  }

  private stopHealthCheckLoop(): void {
    if (!this.healthCheckInterval) return

    clearInterval(this.healthCheckInterval)
    this.healthCheckInterval = null
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.client) return

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      void this.connect()
    }, this.RECONNECT_INTERVAL_MS)
    this.reconnectTimer.unref?.()
  }

  async healthCheck(): Promise<boolean> {
    if (!this.client) {
      this.scheduleReconnect()
      return false
    }

    try {
      await this.client.ping()
      return true
    } catch (error) {
      const failedClient = this.client
      this.client = null
      this.stopHealthCheckLoop()
      this.scheduleReconnect()

      if (failedClient) {
        void failedClient
          .disconnect()
          .catch(err =>
            logger.error(
              '[CacheService] Failed to disconnect Redis client after health check failure',
              err instanceof Error ? err : new Error(String(err))
            )
          )
      }

      logger.warn(
        `[CacheService] Redis health check failed, falling back to memory cache: ${error instanceof Error ? error.message : String(error)}`
      )
      return false
    }
  }

  private isDataError(error: unknown): boolean {
    if (error instanceof SyntaxError) return true
    if (error instanceof TypeError && /circular|BigInt/i.test(error.message)) return true
    return false
  }

  private async withRedis<T>(
    operation: RedisOperation<T>,
    fallback: () => T | Promise<T>,
    errorMessage: string,
    disableMemoryFallback: boolean = false
  ): Promise<T> {
    const activeClient = this.client
    if (!activeClient) {
      if (disableMemoryFallback) {
        throw new Error('Redis is unavailable and memory fallback is disabled.')
      }
      return fallback()
    }

    try {
      return await operation()
    } catch (error) {
      // Do NOT tear down a newly reconnected Redis client or a shared client on data errors.
      const isDataErr = this.isDataError(error)
      if (!isDataErr && this.client === activeClient) {
        this.client = null
        this.stopHealthCheckLoop()
        this.scheduleReconnect()

        void activeClient
          .disconnect()
          .catch(err =>
            logger.error(
              '[CacheService] Failed to disconnect Redis client',
              err instanceof Error ? err : new Error(String(err))
            )
          )
      }

      logger.error(
        `[CacheService] ${errorMessage}`,
        error instanceof Error ? error : new Error(String(error))
      )
      if (disableMemoryFallback || isDataErr) {
        throw error
      }
      return fallback()
    }
  }

  private getFromMemory<T>(key: string): T | null {
    const val = this.memoryCache.get<T>(key)
    return val ?? null
  }

  private setInMemory(key: string, value: unknown, ttl: number): void {
    this.memoryCache.set(key, value, ttl)
  }

  async get<T>(key: string, disableMemoryFallback = false): Promise<T | null> {
    return this.withRedis<T | null>(
      async () => {
        const client = this.client
        if (!client) return null
        const value = await client.get(key)
        if (!value) return null
        try {
          return JSON.parse(value) as T
        } catch {
          logger.warn(`[CacheService] Corrupt JSON payload evicted for key "${key}"`)
          void client.del(key).catch(() => {})
          return null
        }
      },
      () => this.getFromMemory<T>(key),
      'Cache get error:',
      disableMemoryFallback
    )
  }

  async set(
    key: string,
    value: unknown,
    ttl: number = this.DEFAULT_TTL,
    disableMemoryFallback = false
  ): Promise<void> {
    await this.withRedis(
      async () => {
        if (!this.client) return
        const serialized = JSON.stringify(value)
        await this.client.setEx(key, ttl, serialized)
      },
      () => {
        this.setInMemory(key, value, ttl)
      },
      'Cache set error:',
      disableMemoryFallback
    )
  }

  /**
   * Set key only if it doesn't exist (atomic NX operation)
   * Returns true if key was set, false if it already existed or memory cache is full.
   */
  async setNX(
    key: string,
    value: unknown,
    ttl: number,
    disableMemoryFallback: boolean = false
  ): Promise<boolean> {
    let result = false
    await this.withRedis(
      async () => {
        const client = this.client
        if (!client) {
          throw new Error('Redis client became unavailable during setNX')
        }
        // SET key value EX ttl NX
        const serialized = JSON.stringify(value)
        const setResult = await client.set(key, serialized, { EX: ttl, NX: true })
        result = setResult === 'OK'
      },
      () => {
        if (process.env.NODE_ENV === 'production') {
          logger.warn(
            `[CacheService] setNX falling back to in-memory cache for "${key}" — replay/lock claims are NOT shared across replicas`
          )
        }
        // For memory fallback, check if key exists and guard against NodeCache ECACHEFULL.
        if (!this.memoryCache.has(key)) {
          try {
            this.setInMemory(key, value, ttl)
            result = true
          } catch (err) {
            logger.warn(
              `[CacheService] Memory fallback full during setNX for "${key}": ${err instanceof Error ? err.message : String(err)}`
            )
            result = false
          }
        } else {
          result = false
        }
      },
      'Cache setNX error:',
      disableMemoryFallback
    )
    return result
  }

  async delete(key: string): Promise<void> {
    await this.withRedis(
      async () => {
        if (!this.client) return
        await this.client.del(key)
      },
      () => {
        this.memoryCache.del(key)
      },
      'Cache delete error:',
      false
    )
  }

  async withDistributedLock<T>(
    key: string,
    ttlMs: number,
    operation: () => Promise<T>,
    heartbeatIntervalMs?: number,
    retryOptions?: { maxRetries?: number; baseDelayMs?: number }
  ): Promise<T> {
    const client = this.client
    if (!client) {
      // Fallback: If no Redis, just execute the operation.
      // Not safe for distributed locking, but graceful fallback.
      return operation()
    }

    const lockKey = `lock:${key}`
    const lockValue = crypto.randomUUID()
    const maxRetries = retryOptions?.maxRetries ?? 3
    const baseDelay = retryOptions?.baseDelayMs ?? 40

    let acquired = false
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const res = await client.set(lockKey, lockValue, {
        NX: true,
        PX: ttlMs,
      })
      if (res) {
        acquired = true
        break
      }
      if (attempt < maxRetries) {
        const jitter = crypto.randomInt(0, 20)
        const delay = Math.min(baseDelay * Math.pow(1.5, attempt) + jitter, 1000)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }

    if (!acquired) {
      throw new Error(`Could not acquire distributed lock for ${key} after ${maxRetries} retries`)
    }

    // Start heartbeat to extend lock TTL only if we still own the lock
    const renewScript = `
      if redis.call("get",KEYS[1]) == ARGV[1] then
          return redis.call("pexpire",KEYS[1],ARGV[2])
      else
          return 0
      end
    `
    const heartbeat = heartbeatIntervalMs
      ? setInterval(() => {
          void client
            .eval(renewScript, {
              keys: [lockKey],
              arguments: [lockValue, ttlMs.toString()],
            })
            .then(renewed => {
              if (Number(renewed) === 0 && heartbeat) {
                logger.warn(`[CacheService] Distributed lock ownership lost for "${key}"`)
                clearInterval(heartbeat)
              }
            })
            .catch(() => {})
        }, heartbeatIntervalMs)
      : null
    heartbeat?.unref?.()

    try {
      return await operation()
    } finally {
      if (heartbeat) clearInterval(heartbeat)
      // Release Lock via Lua script to ensure we only delete our own lock
      const releaseScript = `
        if redis.call("get",KEYS[1]) == ARGV[1] then
            return redis.call("del",KEYS[1])
        else
            return 0
        end
      `
      try {
        await client.eval(releaseScript, {
          keys: [lockKey],
          arguments: [lockValue],
        })
      } catch (err) {
        logger.error(
          '[CacheService] Failed to release distributed lock',
          err instanceof Error ? err : new Error(String(err))
        )
      }
    }
  }

  async deletePattern(pattern: string): Promise<void> {
    await this.withRedis(
      async () => {
        if (!this.client) return

        const batchSize = 100
        let cursor = '0'
        const versionedPattern = `v${this.version}:${pattern}`

        do {
          const result = await this.client.scan(cursor, {
            MATCH: versionedPattern,
            COUNT: batchSize,
          })
          cursor = result.cursor
          if (result.keys.length > 0) {
            await this.client.del(result.keys)
          }
        } while (cursor !== '0')
      },
      () => {
        const keys = this.memoryCache.keys()
        // Never flushAll() — doing so wipes unrelated security keys (blacklists, MFA JTIs, blocks).
        // Escape regex special characters, leaving * intact. NodeCache maxKeys is bounded (5000).
        const escapedVersion = this.version.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*')
        const regexStr = `^v${escapedVersion}:${escaped}$`
        const regex = new RegExp(regexStr)
        const toDelete = keys.filter(k => regex.test(k))
        for (let i = 0; i < toDelete.length; i += 250) {
          this.memoryCache.del(toDelete.slice(i, i + 250))
        }
      },
      'Cache delete pattern error:'
    )
  }

  /**
   * Deletes all unversioned keys matching an exact raw prefix (e.g. `session:<userId>:`).
   * Do NOT pass unversioned logical prefixes for versioned keys like `userKey()`.
   */
  async deleteByPrefix(prefix: string): Promise<void> {
    if (!prefix) return
    const deleteFromMemory = () => {
      const toDelete = this.memoryCache.keys().filter(k => k.startsWith(prefix))
      for (let i = 0; i < toDelete.length; i += 250) {
        this.memoryCache.del(toDelete.slice(i, i + 250))
      }
    }
    deleteFromMemory()
    await this.withRedis(
      async () => {
        const client = this.client
        if (!client || !client.isReady) return

        const batchSize = 100
        let cursor = '0'
        const escapedPrefix = prefix.replace(/[\\*?[\]]/g, '\\$&')
        const matchPattern = `${escapedPrefix}*`

        do {
          const result = await client.scan(cursor, {
            MATCH: matchPattern,
            COUNT: batchSize,
          })
          cursor = result.cursor
          const matchingKeys = result.keys.filter(k => k.startsWith(prefix))
          if (matchingKeys.length > 0) {
            await client.del(matchingKeys)
          }
        } while (cursor !== '0')
      },
      () => {
        deleteFromMemory()
      },
      'Cache delete by prefix error:'
    )
  }

  /**
   * Pre-populate cache keys without distributed locking (avoid stampede during warmup).
   * Errors are logged but never thrown — warmup is best-effort.
   */
  async warm<T>(
    entries: Array<{ key: string; factory: () => Promise<T>; ttl?: number }>
  ): Promise<void> {
    await Promise.allSettled(
      entries.map(async ({ key, factory, ttl }) => {
        try {
          const exists = await this.get<T>(key)
          if (exists !== null) return
          const value = await factory()
          await this.set(key, value, ttl ?? this.DEFAULT_TTL)
        } catch (err) {
          logger.warn(
            `[CacheService] Warmup failed for key "${key}": ${err instanceof Error ? err.message : String(err)}`
          )
        }
      })
    )
  }

  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttl: number = this.DEFAULT_TTL,
    disableMemoryFallback = false
  ): Promise<T> {
    const cached = await this.get<T>(key, disableMemoryFallback)
    if (cached !== null) return cached

    // Single-flight coalescing when Redis is absent prevents thundering-herd DB stampedes.
    if (!this.client) {
      if (disableMemoryFallback) {
        throw new Error('Redis is unavailable and memory fallback is disabled.')
      }
      const flightKey = `gos:${key}`
      const existing = this.inFlight.get(flightKey)
      if (existing) {
        return existing as Promise<T>
      }
      const pending = (async () => {
        try {
          const doubleCheck = await this.get<T>(key, false)
          if (doubleCheck !== null) return doubleCheck
          const value = await factory()
          if (value !== undefined) {
            await this.set(key, value, ttl, false)
          }
          return value
        } finally {
          this.inFlight.delete(flightKey)
        }
      })()
      this.inFlight.set(flightKey, pending)
      return pending
    }

    return this.withDistributedLock(
      key,
      30_000,
      async () => {
        // Double check in case another process populated it while waiting
        const doubleCheck = await this.get<T>(key, disableMemoryFallback)
        if (doubleCheck !== null) return doubleCheck

        const value = await factory()
        await this.set(key, value, ttl, disableMemoryFallback)
        return value
      },
      10_000
    ) // Heartbeat every 10s to prevent lock expiry for long factories
  }

  async increment(key: string, amount: number = 1): Promise<number> {
    return this.withRedis(
      async () => {
        if (!this.client) return 0
        return await this.client.incrBy(key, amount)
      },
      () => {
        const current = (this.memoryCache.get<number>(key) ?? 0) + amount
        const existingTtlMs = this.memoryCache.getTtl(key)
        if (existingTtlMs === 0) {
          this.memoryCache.set(key, current, 0)
        } else if (existingTtlMs && existingTtlMs > Date.now()) {
          const remainingSec = Math.max(1, Math.ceil((existingTtlMs - Date.now()) / 1000))
          this.memoryCache.set(key, current, remainingSec)
        } else {
          this.memoryCache.set(key, current)
        }
        return current
      },
      'Cache increment error:'
    )
  }

  async incrementWithExpiry(key: string, amount: number, windowMs: number): Promise<number> {
    return this.withRedis(
      async () => {
        return (await this.client!.eval(this.INCR_WITH_EXPIRY_SCRIPT, {
          keys: [key],
          arguments: [windowMs.toString(), amount.toString()],
        })) as number
      },
      () => {
        const current = (this.memoryCache.get<number>(key) ?? 0) + amount
        const existingTtlMs = this.memoryCache.getTtl(key)
        const remainingSec =
          existingTtlMs && existingTtlMs > Date.now()
            ? Math.max(1, Math.ceil((existingTtlMs - Date.now()) / 1000))
            : Math.max(1, Math.ceil(windowMs / 1000))
        this.memoryCache.set(key, current, remainingSec)
        return current
      },
      'Cache incrementWithExpiry error:'
    )
  }

  async expire(key: string, seconds: number): Promise<void> {
    if (seconds <= 0) {
      await this.delete(key)
      return
    }
    await this.withRedis(
      async () => {
        if (!this.client) return
        await this.client.expire(key, seconds)
      },
      () => {
        this.memoryCache.ttl(key, seconds)
      },
      'Cache expire error:'
    )
  }

  async exists(key: string): Promise<boolean> {
    return this.withRedis(
      async () => {
        if (!this.client) return false
        const result = await this.client.exists(key)
        return result === 1
      },
      () => this.memoryCache.has(key),
      'Cache exists error:'
    )
  }

  generateKey(...parts: (string | number | undefined)[]): string {
    return `v${this.version}:${parts.filter(p => p != null).join(':')}`
  }

  // Cache key generators for common entities
  userKey(userId: string): string {
    return this.generateKey('user', userId)
  }

  userByEmailKey(email: string): string {
    return this.generateKey('user', 'email', email.toLowerCase().trim())
  }

  courseKey(courseId: string): string {
    return this.generateKey('course', courseId)
  }

  coursesListKey(filters: Record<string, unknown>): string {
    const filterHash = Object.entries(filters)
      .sort()
      .map(([k, v]) => `${k}=${v}`)
      .join(',')
    return this.generateKey('courses', 'list', filterHash || 'all')
  }

  userProgressKey(userId: string, courseId?: string): string {
    return this.generateKey('progress', userId, courseId)
  }

  quizKey(quizId: string): string {
    return this.generateKey('quiz', quizId)
  }

  leaderboardKey(timeframe: string): string {
    return this.generateKey('leaderboard', timeframe)
  }

  searchKey(query: string, filters: Record<string, unknown>): string {
    const filterHash = Object.entries(filters)
      .sort()
      .map(([k, v]) => `${k}=${v}`)
      .join(',')
    return this.generateKey('search', query.toLowerCase().trim(), filterHash)
  }

  topicMasteryKey(userId: string): string {
    return this.generateKey('topic-performance', 'mastery', userId)
  }

  topicWeakKey(userId: string, limit?: number): string {
    return limit !== undefined
      ? this.generateKey('topic-performance', 'weak', userId, String(limit))
      : this.generateKey('topic-performance', 'weak', userId)
  }

  topicReviewKey(userId: string, days?: number, limit?: number): string {
    if (days !== undefined && limit !== undefined) {
      return this.generateKey('topic-performance', 'review', userId, String(days), String(limit))
    }
    if (days !== undefined) {
      return this.generateKey('topic-performance', 'review', userId, String(days))
    }
    return this.generateKey('topic-performance', 'review', userId)
  }

  recommendationStudyKey(userId: string, limit?: number): string {
    return limit !== undefined
      ? this.generateKey('recommendation', 'study', userId, String(limit))
      : this.generateKey('recommendation', 'study', userId)
  }

  recommendationTestKey(userId: string, limit?: number, examId?: string): string {
    const examPart = examId ? `exam-${encodeURIComponent(examId)}` : 'all'
    if (limit !== undefined) {
      return this.generateKey('recommendation', 'test', userId, String(limit), examPart)
    }
    return examId
      ? this.generateKey('recommendation', 'test', userId, examPart)
      : this.generateKey('recommendation', 'test', userId)
  }

  recommendationRoadmapKey(userId: string, targetWeeks?: number): string {
    return targetWeeks !== undefined
      ? this.generateKey('recommendation', 'roadmap', userId, String(targetWeeks))
      : this.generateKey('recommendation', 'roadmap', userId)
  }

  recommendationSpacedKey(userId: string, limit?: number): string {
    return limit !== undefined
      ? this.generateKey('recommendation', 'spaced', userId, String(limit))
      : this.generateKey('recommendation', 'spaced', userId)
  }

  curriculumKey(userId: string): string {
    return this.generateKey('curriculum', 'active', userId)
  }

  revisionDeckKey(userId: string, filter?: string): string {
    return this.generateKey('revision', 'deck', userId, filter || 'all')
  }

  skillGraphKey(userId: string, domain?: string): string {
    return this.generateKey('skills', 'graph', userId, domain || 'all')
  }

  learningPathsKey(query?: string): string {
    return this.generateKey('learning-paths', query || 'all')
  }

  /**
   * High-performance cache-aside wrapper:
   * Returns cached value if available, otherwise executes fetcher, caches result, and returns it.
   */
  async cacheOrFetch<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key)
    if (cached !== null && cached !== undefined) {
      return cached
    }

    // Single-flight stampede protection: join existing in-flight request if present
    if (this.inFlight.has(key)) {
      return this.inFlight.get(key) as Promise<T>
    }

    const fetchPromise = (async () => {
      try {
        const fresh = await fetcher()
        if (fresh !== null && fresh !== undefined) {
          await this.set(key, fresh, ttlSeconds)
        }
        return fresh
      } finally {
        this.inFlight.delete(key)
      }
    })()

    this.inFlight.set(key, fetchPromise)
    return fetchPromise
  }

  /**
   * Appends an entry to a Redis Stream (XADD) with bounded MAXLEN trimming.
   */
  async xAdd(
    streamKey: string,
    fields: Record<string, string>,
    id: string = '*',
    options?: { maxLen?: number; approximate?: boolean }
  ): Promise<string | null> {
    const client = this.client
    if (!client || !client.isReady) return null
    const rawMaxLen = options?.maxLen ?? 10_000
    const maxLen =
      rawMaxLen === Infinity
        ? 1_000_000
        : !Number.isFinite(rawMaxLen) || rawMaxLen < 1
          ? 10_000
          : Math.min(1_000_000, Math.floor(rawMaxLen))
    const approximate = options?.approximate !== false
    try {
      return await client.xAdd(streamKey, id, fields, {
        TRIM: approximate
          ? { strategy: 'MAXLEN', strategyModifier: '~', threshold: maxLen }
          : { strategy: 'MAXLEN', threshold: maxLen },
      })
    } catch (err) {
      logger.warn(`[CacheService] Failed to xAdd to stream "${streamKey}":`, {
        error: err instanceof Error ? err.message : String(err),
      })
      return null
    }
  }

  /**
   * Reads entries from a Redis Stream (XREAD)
   */
  async xRead(
    streamKey: string,
    lastId: string = '0-0',
    count: number = 50
  ): Promise<Array<{ id: string; message: Record<string, string> }> | null> {
    const client = this.client
    if (!client || !client.isReady) return null
    const safeCount =
      count === Infinity
        ? 1000
        : !Number.isFinite(count) || count < 1
          ? 50
          : Math.min(1000, Math.floor(count))
    try {
      const response = (await client.xRead([{ key: streamKey, id: lastId }], {
        COUNT: safeCount,
      })) as unknown as Array<{
        name: string
        messages: Array<{ id: string; message: Record<string, string> }>
      }> | null
      if (!response || response.length === 0) return []
      return response[0].messages
    } catch (err) {
      logger.warn(`[CacheService] Failed to xRead from stream "${streamKey}":`, {
        error: err instanceof Error ? err.message : String(err),
      })
      return null
    }
  }

  isAvailable(): boolean {
    return this.client !== null && this.client.isReady
  }

  async disconnect(): Promise<void> {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    this.stopHealthCheckLoop()

    if (!this.client) return

    const client = this.client
    this.client = null

    try {
      await client.quit()
    } catch {
      try {
        await client.disconnect()
      } catch (error) {
        logger.error(
          '[CacheService] Failed to disconnect Redis client:',
          error instanceof Error ? error : new Error(String(error))
        )
      }
    }
  }
}

// Singleton instance
export const cacheService = new CacheService()
