import 'dotenv/config'
import dns from 'dns'
import net from 'net'
try {
  dns.setDefaultResultOrder('ipv4first')
} catch {
  // fallback
}
import { PrismaClient, Prisma } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { readReplicas } from '@prisma/extension-read-replicas'
import winston from 'winston'

// Type definitions for Prisma event payloads
type PrismaQueryEvent = {
  timestamp: Date
  query: string
  params: string
  duration: number
  target: string
}

type PrismaErrorEvent = {
  timestamp: Date
  message: string
  target: string
}

type PrismaWarnEvent = {
  timestamp: Date
  message: string
  target: string
}

// Logger for database operations
const dbLogger = winston.createLogger({
  level: process.env.LOG_LEVEL ?? 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'database' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(winston.format.colorize(), winston.format.simple()),
    }),
  ],
})

// Global Prisma client instance for connection pooling
const globalForPrisma = global as unknown as { prisma?: ExtendedPrismaClient }

/**
 * Get connection pool configuration based on environment
 */
const getConnectionPoolConfig = () => {
  const numWorkers = parseInt(process.env.PM2_INSTANCES || process.env.WEB_CONCURRENCY || '1', 10)
  const maxDbConnections = parseInt(process.env.MAX_DB_CONNECTIONS || '60', 10)
  const perWorkerLimit = Math.max(2, Math.floor(maxDbConnections / numWorkers))
  const configuredLimit = parseInt(process.env.DATABASE_CONNECTION_LIMIT || '0', 10)
  const connection_limit =
    configuredLimit > 0
      ? configuredLimit
      : process.env.NODE_ENV === 'production'
        ? Math.min(perWorkerLimit, 20)
        : 10

  return {
    connection_limit,
    pool_timeout: parseInt(process.env.DATABASE_POOL_TIMEOUT ?? '20', 10),
    statement_cache_size: parseInt(process.env.DATABASE_STATEMENT_CACHE_SIZE ?? '50', 10),
  }
}

/**
 * Build database URL with connection pool parameters
 */
const buildDatabaseUrl = (): string => {
  const baseUrl = process.env.DATABASE_URL
  if (!baseUrl) {
    throw new Error('DATABASE_URL environment variable is required')
  }

  const poolConfig = getConnectionPoolConfig()

  // Respect provider-specific URL settings (for example PgBouncer or constrained
  // local Postgres runners) while still supplying application defaults.
  const url = new URL(baseUrl)
  if (!url.searchParams.has('connection_limit')) {
    url.searchParams.set('connection_limit', String(poolConfig.connection_limit))
  }
  if (!url.searchParams.has('pool_timeout')) {
    url.searchParams.set('pool_timeout', String(poolConfig.pool_timeout))
  }

  return url.toString()
}

/**
 * Create a Prisma PostgreSQL driver adapter using pool limits
 */
const createPrismaAdapter = (connectionString: string): PrismaPg => {
  const poolConfig = getConnectionPoolConfig()
  const url = new URL(connectionString)
  // Standard libpq `sslmode=require` avoids IP-SAN mismatch errors when connecting via an IP literal
  // while keeping strict hostname verification (`verify-full`) for DNS hostnames.
  if (
    net.isIP(url.hostname) !== 0 &&
    url.searchParams.get('sslmode') === 'require' &&
    !url.searchParams.has('uselibpqcompat')
  ) {
    url.searchParams.set('uselibpqcompat', 'true')
  }
  return new PrismaPg({
    connectionString: url.toString(),
    max: poolConfig.connection_limit,
    connectionTimeoutMillis: poolConfig.pool_timeout * 1000,
  })
}

/**
 * Prisma client options with production optimizations
 */
const prismaOptions: Prisma.PrismaClientOptions = {
  adapter: createPrismaAdapter(buildDatabaseUrl()),
  log:
    process.env.NODE_ENV === 'production'
      ? ([
          { emit: 'event', level: 'error' },
          { emit: 'event', level: 'warn' },
        ] as Prisma.LogDefinition[])
      : ([
          { emit: 'event', level: 'query' },
          { emit: 'event', level: 'error' },
          { emit: 'event', level: 'warn' },
          { emit: 'stdout', level: 'info' },
        ] as Prisma.LogDefinition[]),
}

/**
 * Soft delete extension using modern Prisma $extends query middleware
 */
const softDeleteExtension = Prisma.defineExtension(client =>
  client.$extends({
    name: 'softDelete',
    query: {
      $allModels: {
        async findUnique({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async findFirst({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async findMany({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async count({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async aggregate({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async groupBy({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async updateMany({ model, operation, args, query }) {
          if (shouldApplySoftDelete(model, operation)) {
            ;(args as any).where = injectDeletedAt((args as any).where)
          }
          return query(args)
        },
        async delete({ model, args }) {
          if (shouldApplySoftDelete(model, 'delete')) {
            return (client as any)[model].update({
              where: (args as any).where,
              data: { deletedAt: new Date() },
              select: (args as any).select,
              include: (args as any).include,
            })
          }
          return (client as any)[model].delete(args)
        },
        async deleteMany({ model, args }) {
          if (shouldApplySoftDelete(model, 'deleteMany')) {
            return (client as any)[model].updateMany({
              where: (args as any).where,
              data: { deletedAt: new Date() },
            })
          }
          return (client as any)[model].deleteMany(args)
        },
      },
    },
  })
)

const modelsWithSoftDelete = new Set([
  'User',
  'Test',
  'Problem',
  'Exam',
  'Subject',
  'Topic',
  'CanonicalQuestion',
])

function shouldApplySoftDelete(model: string | undefined, _operation?: string): boolean {
  return model !== undefined && modelsWithSoftDelete.has(model)
}

function injectDeletedAt(where: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!where) return { deletedAt: null }
  if (where.deletedAt !== undefined) return where

  const newWhere: Record<string, unknown> = { ...where }
  if (Array.isArray(newWhere.OR)) {
    newWhere.OR = newWhere.OR.map(cond => injectDeletedAt(cond as Record<string, unknown>))
  }
  if (newWhere.AND) {
    if (Array.isArray(newWhere.AND)) {
      newWhere.AND = newWhere.AND.map(cond => injectDeletedAt(cond as Record<string, unknown>))
    } else {
      newWhere.AND = injectDeletedAt(newWhere.AND as Record<string, unknown>)
    }
  }
  if (newWhere.NOT) {
    if (Array.isArray(newWhere.NOT)) {
      newWhere.NOT = newWhere.NOT.map(cond => injectDeletedAt(cond as Record<string, unknown>))
    } else {
      newWhere.NOT = injectDeletedAt(newWhere.NOT as Record<string, unknown>)
    }
  }

  if (newWhere.deletedAt === undefined) {
    newWhere.deletedAt = null
  }

  return newWhere
}

/**
 * Extended Prisma Client with query logging, metrics, and soft delete
 */
export class ExtendedPrismaClient extends PrismaClient {
  private queryMetrics = {
    total: 0,
    slowQueries: 0,
    errors: 0,
  }

  constructor(options: Prisma.PrismaClientOptions) {
    super(options)
    this.setupQueryLogging()
  }

  private setupQueryLogging(): void {
    // Log queries in development
    if (process.env.NODE_ENV !== 'production') {
      this.$on('query' as never, (event: PrismaQueryEvent) => {
        const duration = event.duration
        if (duration > 1000) {
          dbLogger.warn('Slow query detected', {
            query: event.query,
            duration,
            params: event.params,
          })
        }
        this.queryMetrics.total++
        if (duration > 1000) {
          this.queryMetrics.slowQueries++
        }
      })
    }

    // Log errors
    this.$on('error' as never, (event: PrismaErrorEvent) => {
      dbLogger.error('Prisma error', {
        message: event.message,
        target: event.target,
      })
      this.queryMetrics.errors++
    })

    // Log warnings
    this.$on('warn' as never, (event: PrismaWarnEvent) => {
      dbLogger.warn('Prisma warning', {
        message: event.message,
      })
    })
  }

  /**
   * Execute a transaction with retry logic
   */
  async executeTransaction<T>(
    fn: (
      tx: Omit<
        PrismaClient,
        '$on' | '$connect' | '$disconnect' | '$use' | '$transaction' | '$extends'
      >
    ) => Promise<T>,
    maxRetries = 3
  ): Promise<T> {
    let lastError: Error | undefined

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.$transaction(fn)
      } catch (error) {
        lastError = error as Error

        // Only retry on deadlock or connection errors
        if (!this.isRetryableError(error)) {
          throw error
        }

        dbLogger.warn(`Transaction failed (attempt ${attempt}/${maxRetries})`, {
          error: lastError.message,
        })

        // Exponential backoff
        await this.sleep(100 * Math.pow(2, attempt - 1))
      }
    }

    throw lastError
  }

  /**
   * Check if an error is retryable
   */
  private isRetryableError(error: unknown): boolean {
    if (!(error instanceof Error)) return false

    const retryableErrors = [
      'P1002', // Database timeout
      'P1008', // Operations timed out
      'P1017', // Server has closed the connection
      // 'P2002', // Unique constraint violation (NOT retryable - same data will always fail)
      'P2024', // Timed out fetching a connection from the pool
      'P2034', // Transaction failed due to a write conflict or a deadlock
    ]

    return retryableErrors.some(code => error.message?.includes(code))
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  /**
   * Get query metrics for monitoring
   */
  getQueryMetrics() {
    return { ...this.queryMetrics }
  }

  /**
   * Health check for database connectivity
   */
  async healthCheck(): Promise<{ healthy: boolean; latency: number }> {
    const start = Date.now()
    try {
      await this.$queryRaw`SELECT 1`
      return {
        healthy: true,
        latency: Date.now() - start,
      }
    } catch (error) {
      dbLogger.error('Database health check failed', { error })
      return {
        healthy: false,
        latency: Date.now() - start,
      }
    }
  }
}

// Create base singleton instance with soft delete extension
const basePrisma =
  globalForPrisma.prisma || new ExtendedPrismaClient(prismaOptions).$extends(softDeleteExtension)

const replicaUrl = process.env.DATABASE_URL_REPLICA

let replicaClient: PrismaClient | undefined

if (replicaUrl) {
  replicaClient = new PrismaClient({
    adapter: createPrismaAdapter(replicaUrl),
  })
}

// Apply Read Replicas extension only when a replica is configured
// Keep the base client type stable: the read-replicas extension narrows some
// overloads in TypeScript (notably interactive $transaction callbacks). The
// runtime extension is only enabled when DATABASE_URL_REPLICA is configured.
export const prisma: ExtendedPrismaClient = replicaClient
  ? (basePrisma.$extends(
      readReplicas({
        replicas: [
          replicaClient as unknown as NonNullable<
            Parameters<typeof readReplicas>[0]['replicas']
          >[number],
        ],
      })
    ) as unknown as ExtendedPrismaClient)
  : (basePrisma as ExtendedPrismaClient)

// Cache instance in development to prevent hot-reload issues
if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = basePrisma as ExtendedPrismaClient
}

// Graceful shutdown — database disconnect only (server.ts handles full shutdown)
process.once('beforeExit', async () => {
  await prisma.$disconnect()
  dbLogger.info('Database connection closed')
})

// NOTE: SIGINT/SIGTERM handlers are managed by server.ts to ensure
// proper shutdown ordering (HTTP server drain → WebSocket close → DB disconnect).
// Do NOT add signal handlers here — they would call process.exit(0) before
// server.ts can gracefully close connections.

export default prisma
