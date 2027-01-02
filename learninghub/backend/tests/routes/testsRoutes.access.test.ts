/**
 * Route-level access control for the tests router.
 *
 * Only the wiring is under test: the real `authorize` middleware and the real route table run,
 * while authentication, rate limiting, caching, validation and the controllers are stubbed.
 */
import express from 'express'
import request from 'supertest'

jest.mock('../../src/middleware/authMiddleware', () => {
  const actual = jest.requireActual('../../src/middleware/authMiddleware')
  const stubAuthenticate = (req: any, res: any, next: any) => {
    const role = req.header('x-test-role')
    if (!role) return res.status(401).json({ error: 'NO_TOKEN' })
    req.user = { userId: 'user-1', role }
    return next()
  }
  return {
    authenticate: stubAuthenticate,
    optionalAuth: (_req: any, _res: any, next: any) => next(),
    authorize: actual.authorize,
  }
})

// Code reachable from the route table instantiates the Prisma client on import; stub the client
// so this wiring test never needs a database engine (or a generated query-engine binary).
jest.mock('../../src/config/database', () => {
  const deepStub: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === '__esModule' ? true : deepStub),
    apply: () => deepStub,
  })
  return { __esModule: true, prisma: deepStub, default: deepStub }
})

jest.mock('../../src/middleware/redisCacheMiddleware', () => ({
  redisCacheMiddleware: () => (_req: any, _res: any, next: any) => next(),
}))
jest.mock('../../src/middleware/rateLimiter', () => ({
  createRateLimiter: () => (_req: any, _res: any, next: any) => next(),
}))
jest.mock('../../src/middleware/validationMiddleware', () => ({
  validate: () => (_req: any, _res: any, next: any) => next(),
}))

// Every controller export becomes a handler that just reports which handler was reached.
// A function declaration (not a const) so it is hoisted together with the jest.mock calls below;
// the `mock` prefix keeps the factory valid under babel-plugin-jest-hoist as well.
function mockControllerStub() {
  return new Proxy(
    {},
    {
      get: (_target, name) =>
        name === '__esModule'
          ? true
          : (_req: any, res: any) => res.status(200).json({ handler: String(name) }),
    }
  )
}
jest.mock('../../src/controllers/testsController', mockControllerStub)
jest.mock('../../src/controllers/testEngineController', mockControllerStub)
jest.mock('../../src/controllers/questionBookmarksController', mockControllerStub)

function buildApp(creationRoles?: string) {
  const previous = process.env.TEST_CREATION_ROLES
  if (creationRoles === undefined) delete process.env.TEST_CREATION_ROLES
  else process.env.TEST_CREATION_ROLES = creationRoles

  let router: any
  jest.isolateModules(() => {
    router = require('../../src/routes/v1/tests.routes').default
  })

  if (previous === undefined) delete process.env.TEST_CREATION_ROLES
  else process.env.TEST_CREATION_ROLES = previous

  const app = express()
  app.use(express.json())
  app.use('/tests', router)
  return app
}

describe('POST /tests access control', () => {
  it('rejects unauthenticated callers with 401', async () => {
    const res = await request(buildApp()).post('/tests').send({})
    expect(res.status).toBe(401)
  })

  it('forbids students by default (403) without reaching the controller', async () => {
    const res = await request(buildApp()).post('/tests').set('x-test-role', 'STUDENT').send({})
    expect(res.status).toBe(403)
    expect(res.body.handler).toBeUndefined()
  })

  it.each(['INSTRUCTOR', 'ADMIN', 'SUPERADMIN'])('allows %s', async role => {
    const res = await request(buildApp()).post('/tests').set('x-test-role', role).send({})
    expect(res.status).toBe(200)
    expect(res.body.handler).toBe('createTest')
  })

  it('honours TEST_CREATION_ROLES to re-open creation to students', async () => {
    const res = await request(buildApp('STUDENT,ADMIN'))
      .post('/tests')
      .set('x-test-role', 'STUDENT')
      .send({})
    expect(res.status).toBe(200)
    expect(res.body.handler).toBe('createTest')
  })

  it('falls back to the staff default when TEST_CREATION_ROLES is invalid', async () => {
    const res = await request(buildApp('nonsense'))
      .post('/tests')
      .set('x-test-role', 'STUDENT')
      .send({})
    expect(res.status).toBe(403)
  })

  it('does not restrict taking a test: students can still start an attempt', async () => {
    const res = await request(buildApp()).post('/tests/t-1/start').set('x-test-role', 'STUDENT').send({})
    expect(res.status).toBe(200)
    expect(res.body.handler).toBe('startTest')
  })
})
