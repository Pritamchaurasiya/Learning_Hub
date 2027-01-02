// Must stay first: initialises Sentry before express/http are loaded (see instrument.ts).
import './instrument'
import { startGradingJob, stopGradingJob } from './jobs/gradingJob'
import path from 'path'
import express, { Request, Response, NextFunction } from 'express'
import compression from 'compression'
import http from 'http'
import net from 'net'
import { Server } from 'socket.io'
import swaggerUi from 'swagger-ui-express'
import { createAdapter } from '@socket.io/redis-adapter'
import { createClient } from 'redis'
import { flushSentry } from './utils/sentry'

import routes from './routes'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { requestId, requestLogger } from './middleware/requestLogger'
import { metricsMiddleware } from './middleware/metricsMiddleware'
import { serverTimingMiddleware } from './middleware/serverTimingMiddleware'
import { sanitizeMiddleware } from './middleware/sanitizeMiddleware'
import { csrfProtection, generateCsrfTokenForSession } from './middleware/csrfMiddleware'
import { sendError, sendSuccess } from './utils/responseHelper'
import { cookieMiddleware } from './utils/cookies'
import {
  corsOptions,
  authRateLimit,
  adminRateLimit,
  mfaRateLimit,
  csrfRateLimit,
  prisma,
} from './config'
import { swaggerSpec } from './config/swagger'
import logger from './utils/logger'
import { config } from './utils/env'
import { startTokenCleanupScheduler, stopTokenCleanupScheduler } from './jobs/tokenCleanup'
import { startAiNotificationsJob, stopAiNotificationsJob } from './jobs/aiNotificationsJob'
import { startTestExpiryJob, stopTestExpiryJob } from './jobs/testExpiryJob'
import { startStaleSessionJob, stopStaleSessionJob } from './jobs/staleSessionJob'
import { configureSecurity } from './middleware/securityMiddleware'
import { globalLimiter, stopMemoryStoreCleanup } from './middleware/rateLimiter'
import { stopUserRateLimitCleanup } from './middleware/userRateLimit'
import { livenessProbe, readinessProbe } from './monitoring/healthCheck'
import { anomalyDetection } from './middleware/anomalyDetection'
import { setupWebSockets } from './websockets'
import { notificationService } from './services/NotificationService'
import { webSocketService } from './services/WebSocketService'
import { cacheService } from './services/CacheService'
import { jobQueueService } from './services/JobQueueService'
import { emailQueue } from './services/EmailQueue'

const app = express()
// TRUST-PROXY ALLOWLIST NOTE: `trust proxy, 1` trusts only the first hop (the
// adjacent load balancer / ingress). In production restrict this to known proxy
// IPs/CIDRs (e.g. `app.set('trust proxy', ['10.0.0.0/8'])` or explicit IPs) so
// untrusted clients cannot spoof X-Forwarded-For / X-Forwarded-Proto and poison
// rate-limit keys, secure-cookie detection, or audit IPs. Single-hop default is
// kept for the current single-LB deployment.
app.set('trust proxy', 1)
const httpServer = http.createServer(app)
const io = new Server(httpServer, {
  cors: {
    origin: corsOptions.origin,
    methods: ['GET', 'POST'],
    allowedHeaders: corsOptions.allowedHeaders,
    exposedHeaders: corsOptions.exposedHeaders,
    maxAge: corsOptions.maxAge,
    credentials: true,
  },
  pingTimeout: 60000,
  pingInterval: 25000,
  maxHttpBufferSize: 10000,
})

notificationService.setSocketIO(io)
webSocketService.setSocketIO(io)

let ioPubClient: ReturnType<typeof createClient> | undefined
let ioSubClient: ReturnType<typeof createClient> | undefined

if (process.env.REDIS_ENABLED === 'true' && process.env.REDIS_URL) {
  ioPubClient = createClient({ url: process.env.REDIS_URL })
  ioSubClient = ioPubClient.duplicate()

  ioPubClient.on('error', err => logger.error('[Socket.IO Redis Pub] Client Error:', err))
  ioSubClient.on('error', err => logger.error('[Socket.IO Redis Sub] Client Error:', err))

  Promise.all([ioPubClient.connect(), ioSubClient.connect()])
    .then(() => {
      if (ioPubClient && ioSubClient) {
        io.adapter(createAdapter(ioPubClient, ioSubClient))
        logger.info('Socket.IO Redis adapter attached successfully')
      }
    })
    .catch(err => {
      logger.error('Failed to connect Socket.IO Redis clients:', err)
    })
}

app.use((req: Request, _res: Response, next: NextFunction) => {
  req.io = io
  next()
})

app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.url.startsWith('/api/v1/api/v1/')) {
    req.url = req.url.replace('/api/v1/api/v1/', '/api/v1/')
  }
  next()
})

app.use(serverTimingMiddleware)
app.use(requestId)
app.use(requestLogger)
app.use(metricsMiddleware)

configureSecurity(app)
app.use(compression())

// Mount liveness, readiness, and health probes before rate limiting, body parsers, and CSRF
// so orchestrator / load-balancer health checks never receive 429 during traffic spikes.
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' })
})

app.get('/api/v1/health/live', livenessProbe)
app.get('/api/v1/health/ready', readinessProbe)

app.get('/api/v1/health', async (_req: Request, res: Response) => {
  const start = Date.now()
  res.setHeader('Cache-Control', 'no-store')
  try {
    await prisma.$queryRaw`SELECT 1`
    sendSuccess(res, {
      status: 'ok',
      version: '1.0.0',
      uptime: process.uptime(),
      database: { healthy: true, latency: Date.now() - start },
    })
  } catch {
    res.status(503).json({
      status: 'error',
      message: 'Database unavailable',
      data: {
        status: 'unavailable',
        database: { healthy: false, latency: Date.now() - start },
      },
    })
  }
})

app.use(globalLimiter)
if (process.env.RENDER === 'true' || process.env.ENABLE_STUDIO === 'true') {
  const load = require('tsx/cjs/api') as { require: (path: string, from: string) => unknown }
  const studio = load.require(
    path.resolve(process.cwd(), '../../tutor/server/node.ts'),
    __filename
  ) as {
    serve: (req: Request, res: Response) => Promise<void>
  }
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/studio/')) return next()
    void studio.serve(req, res).catch(next)
  })
}
// Larger limits for upload-heavy and generative AI routes must be mounted before default
app.use('/api/v1/media', express.json({ limit: '10mb' }))
app.use('/api/v1/media', express.urlencoded({ extended: true, limit: '10mb' }))
app.use('/api/v1/ai', express.json({ limit: '2mb' }))
app.use('/api/v1/ai', express.urlencoded({ extended: true, limit: '2mb' }))
app.use(express.json({ limit: '256kb' }))
app.use(express.urlencoded({ extended: true, limit: '256kb' }))
app.use(cookieMiddleware)
app.use(sanitizeMiddleware)
app.use('/api/v1', csrfProtection)

app.use(
  '/uploads',
  express.static(path.join(process.cwd(), 'uploads'), {
    dotfiles: 'deny',
    setHeaders: res => {
      res.setHeader('Content-Disposition', 'attachment')
      res.setHeader('Content-Security-Policy', 'sandbox')
      res.setHeader('X-Content-Type-Options', 'nosniff')
    },
  })
)

app.get('/api/v1/csrf-token', csrfRateLimit, async (req: Request, res: Response) => {
  const sessionId = req.headers['x-session-id'] as string
  if (!sessionId) {
    sendError(res, 'Missing session identifier', 400, 'CSRF_MISSING_SESSION')
    return
  }
  const token = await generateCsrfTokenForSession(sessionId)
  sendSuccess(res, { csrfToken: token })
})

app.use('/api/v1/auth', authRateLimit)
app.use('/api/v1/admin', adminRateLimit)
app.use('/api/v1/auth/mfa', mfaRateLimit)
app.use('/api/v1/auth/verify-mfa', mfaRateLimit)

app.use('/api/v1', anomalyDetection)
app.use('/api/v1', routes)

if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec))
}

setupWebSockets(io)

// Errors are reported to Sentry from errorHandler (5xx only), so the handler below is the single capture point.
app.use(notFoundHandler)
app.use(errorHandler)

const PORT = config.port

async function warmup(): Promise<void> {
  logger.info('[Warmup] Starting cache pre-warm...')
  try {
    await cacheService.warm([
      {
        key: cacheService.generateKey('courses', 'list', 'all'),
        factory: async () => ({ status: 'warmed' }),
        ttl: 300,
      },
    ])
    const testCount = await prisma.test.count({ where: { isPublished: true, deletedAt: null } })
    if (testCount > 0) {
      const tests = await prisma.test.findMany({
        where: { isPublished: true, deletedAt: null },
        take: 20,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { questions: true, results: true } },
          exam: {
            select: {
              id: true,
              name: true,
              slug: true,
              country: { select: { id: true, name: true, code: true } },
            },
          },
        },
      })
      await cacheService.set(
        cacheService.generateKey('listTests', '{"page":"1","limit":"20"}'),
        {
          data: tests,
          meta: { page: 1, limit: 20, total: testCount, totalPages: Math.ceil(testCount / 20) },
        },
        60
      )
    }
    logger.info('[Warmup] Cache pre-warm complete')
  } catch (err) {
    logger.warn(
      `[Warmup] Pre-warm encountered errors (non-fatal): ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

let dbKeepAliveInterval: NodeJS.Timeout | null = null
const startDbKeepAlive = () => {
  if (dbKeepAliveInterval) clearInterval(dbKeepAliveInterval)
  dbKeepAliveInterval = setInterval(
    async () => {
      try {
        await prisma.$queryRaw`SELECT 1`
      } catch (err) {
        logger.warn(
          `[Neon KeepAlive] Ping non-fatal: ${err instanceof Error ? err.message : String(err)}`
        )
      }
    },
    3 * 60 * 1000
  )
  dbKeepAliveInterval.unref()
}

const connectWithRetry = async (retries = 5, delayMs = 2000): Promise<void> => {
  for (let i = 1; i <= retries; i++) {
    try {
      await prisma.$connect()
      logger.info('Database connection pool initialized')
      if (process.env.DATABASE_KEEPALIVE_ENABLED === 'true') startDbKeepAlive()
      void warmup()
      return
    } catch (err) {
      logger.warn(
        `[Database] Connection attempt ${i}/${retries} failed: ${err instanceof Error ? err.message : String(err)}`
      )
      if (i < retries) {
        await new Promise(resolve => setTimeout(resolve, delayMs))
      }
    }
  }
  logger.error(
    '[Database] Failed to connect to database after all retries; running in resilient fallback mode.'
  )
}

const startServer = async (): Promise<void> => {
  try {
    await cacheService.connect()
  } catch (err) {
    logger.warn(`[Cache] Cache connection non-fatal error: ${err}`)
  }

  httpServer.listen(PORT, () => {
    startTokenCleanupScheduler()
    startAiNotificationsJob()
    startTestExpiryJob()
    startGradingJob()
    startStaleSessionJob()
    logger.info(`Server running on port ${config.port} [${config.nodeEnv}]`)
  })

  void connectWithRetry()
}

void startServer()

const activeConnections = new Set<net.Socket>()

httpServer.on('connection', socket => {
  activeConnections.add(socket)
  socket.on('close', () => activeConnections.delete(socket))
})

const shutdownResources = async (): Promise<void> => {
  stopUserRateLimitCleanup()
  const shutdownTasks: Promise<unknown>[] = [
    cacheService.disconnect(),
    prisma.$disconnect(),
    Promise.resolve(stopMemoryStoreCleanup()),
    jobQueueService.close(),
    emailQueue.close(),
  ]

  if (ioPubClient) shutdownTasks.push(ioPubClient.quit())
  if (ioSubClient) shutdownTasks.push(ioSubClient.quit())

  const results = await Promise.allSettled(shutdownTasks)

  for (const result of results) {
    if (result.status === 'rejected') {
      logger.error(
        '[Shutdown] Resource cleanup failed',
        result.reason instanceof Error ? result.reason : new Error(String(result.reason))
      )
    }
  }
}

let isShuttingDown = false

const gracefulShutdown = (signal: string, exitCode = 0) => {
  if (isShuttingDown) return
  isShuttingDown = true
  logger.info(`${signal} received, shutting down gracefully`)
  if (dbKeepAliveInterval) clearInterval(dbKeepAliveInterval)
  stopTokenCleanupScheduler()
  stopAiNotificationsJob()
  stopTestExpiryJob()
  stopGradingJob()
  stopStaleSessionJob()

  const forceTimer = setTimeout(() => {
    logger.error('Forced shutdown after timeout')
    for (const socket of activeConnections) {
      socket.destroy()
    }
    activeConnections.clear()
    process.exit(1)
  }, 15000)
  forceTimer.unref?.()

  void io.close()
  httpServer.close(async () => {
    clearTimeout(forceTimer)
    await shutdownResources()
    await flushSentry(2000)
    logger.info('Server closed successfully')
    process.exit(exitCode)
  })
  httpServer.closeIdleConnections?.()
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM', 0))
process.on('SIGINT', () => gracefulShutdown('SIGINT', 0))
process.on('unhandledRejection', (reason: unknown) => {
  logger.error('Unhandled Rejection', reason instanceof Error ? reason : new Error(String(reason)))
  gracefulShutdown('UNHANDLED_REJECTION', 1)
})
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception', error)
  gracefulShutdown('UNCAUGHT_EXCEPTION', 1)
})

export { io }
export default httpServer
