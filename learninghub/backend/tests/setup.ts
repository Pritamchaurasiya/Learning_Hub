import { mockDeep, mockClear, mockReset } from 'jest-mock-extended'
import { prisma } from '@/prismaClient'

// Mock the prisma client
jest.mock('@/prismaClient', () => {
  const mockPrisma = mockDeep<any>()
  mockPrisma.$transaction.mockImplementation(async (arg: any) => {
    if (Array.isArray(arg)) {
      return Promise.all(arg)
    }
    return arg(mockPrisma)
  })
  return { prisma: mockPrisma }
})

// Mock Redis CacheService to prevent "Redis is offline" errors
// Note: CacheService.test.ts has its own mocks and tests the real class, so we don't mock the class here
jest.mock('../src/services/CacheService', () => {
  const actualCacheService = jest.requireActual('../src/services/CacheService')
  return {
    ...actualCacheService,
    cacheService: {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(true),
      delete: jest.fn().mockResolvedValue(true),
      deletePattern: jest.fn().mockResolvedValue(true),
      clear: jest.fn().mockResolvedValue(true),
      increment: jest.fn().mockResolvedValue(1),
      incrementWithExpiry: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(true),
      isAvailable: jest.fn().mockReturnValue(true),
      getClient: jest.fn().mockReturnValue(null),
      generateKey: jest.fn().mockImplementation((prefix, ...args) => `${prefix}:${args.join(':')}`),
      curriculumKey: jest.fn().mockImplementation((userId) => `curriculum:active:${userId}`),
      revisionDeckKey: jest.fn().mockImplementation((userId, filter) => `revision:deck:${userId}:${filter || 'all'}`),
      skillGraphKey: jest.fn().mockImplementation((userId, domain) => `skills:graph:${userId}:${domain || 'all'}`),
      learningPathsKey: jest.fn().mockImplementation((query) => `learning-paths:${query || 'all'}`),
      cacheOrFetch: jest.fn().mockImplementation(async (_key, _ttl, fetcher) => fetcher()),
      xAdd: jest.fn().mockResolvedValue('1761800000000-0'),
      xRead: jest.fn().mockResolvedValue([]),
    },
  }
})

// Mock diagnostics_channel to resolve Jest Node 24 module resolution
jest.mock('diagnostics_channel', () => ({
  channel: jest.fn(() => ({
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    publish: jest.fn(),
    hasSubscribers: false,
  })),
  hasSubscribers: jest.fn().mockReturnValue(false),
}), { virtual: true })

jest.mock('node:diagnostics_channel', () => ({
  channel: jest.fn(() => ({
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    publish: jest.fn(),
    hasSubscribers: false,
  })),
  hasSubscribers: jest.fn().mockReturnValue(false),
}), { virtual: true })

// Mock Sentry to prevent native APM / diagnostic channel conflicts in unit tests
jest.mock('@sentry/node', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  setUser: jest.fn(),
  setTag: jest.fn(),
  setExtra: jest.fn(),
  addBreadcrumb: jest.fn(),
  Handlers: {
    requestHandler: jest.fn(() => (req: any, res: any, next: any) => next()),
    errorHandler: jest.fn(() => (err: any, req: any, res: any, next: any) => next(err)),
    tracingHandler: jest.fn(() => (req: any, res: any, next: any) => next()),
  },
}), { virtual: true })

jest.mock('../src/utils/sentry', () => ({
  initSentry: jest.fn(),
  sentryCaptureException: jest.fn(),
}))

// Reset mocks before each test
beforeEach(() => {
  mockClear(prisma)
})

// Set test environment variables
process.env.CSRF_SECRET = 'test-csrf-secret-for-testing-only-32chars!!'
process.env.JWT_SECRET = 'test-jwt-secret-for-testing-only'
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-for-testing-only'
process.env.JWT_EXPIRES_IN = '1h'
process.env.REFRESH_TOKEN_EXPIRES_IN = '7d'
process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = '3' // DEBUG level for tests
process.env.ADMIN_SECRET = 'test-admin-secret-thirty-two-chars-min!!'
process.env.ADMIN_EMAIL = 'admin@learninghub.test'
process.env.ADMIN_DEFAULT_PASSWORD = 'TestPassword123!@#'
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/testdb'
process.env.DIRECT_URL = process.env.DIRECT_URL || 'postgresql://test:test@localhost:5432/testdb'
process.env.RATE_LIMIT_ENABLED = 'false' // Disable rate limiting explicitly for unit tests

// Suppress console output during tests (optional, can be enabled for debugging)
// global.console = {
//   ...console,
//   log: jest.fn(),
//   debug: jest.fn(),
//   info: jest.fn(),
// warn: jest.fn(),
// };

// Mock asyncHandler to prevent it from swallowing errors in tests that don't pass `next`
jest.mock('../src/utils/errorHandler', () => {
  const original = jest.requireActual('../src/utils/errorHandler')
  return {
    ...original,
    asyncHandler: (fn: any) => {
      return async (req: any, res: any, next?: any) => {
        try {
          await fn(req, res, next)
        } catch (error: any) {
          // If next is not a mock function and is provided, call it
          if (next && typeof next === 'function' && !jest.isMockFunction(next)) {
            next(error)
          } else {
            // Default mock behavior for unit tests testing 500 status directly
            const status = error.statusCode || 500
            if (status === 500) console.error('[TEST ERROR]', error)
            const message =
              status === 500
                ? error.message === 'Connection failed'
                  ? 'System check failed'
                  : 'Internal server error'
                : error.message
            const code = error.errorCode || (status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR')
            res.status(status).json({ status: 'error', message, code })
          }
        }
      }
    },
  }
})
