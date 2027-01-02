import express from 'express'
import request from 'supertest'
import { mockDeep } from 'jest-mock-extended'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '../../src/prismaClient'
import {
  verifyAuthenticationResponse,
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import {
  passkeyLogin,
  enrollOptions,
  registrationStart,
  registrationFinish,
} from '../../src/controllers/passkeyController'
import { finishStudentLogin, registerStudent } from '../../src/controllers/authController'

jest.mock('@simplewebauthn/server', () => ({
  verifyAuthenticationResponse: jest.fn(),
  generateRegistrationOptions: jest.fn(),
  verifyRegistrationResponse: jest.fn(),
}))
jest.mock('../../src/controllers/authController', () => ({
  registerStudent: jest.fn((_req, res) => res.sendStatus(201)),
  finishStudentLogin: jest.fn((_req, res) => res.sendStatus(200)),
}))

const db = prisma as unknown as ReturnType<typeof mockDeep<PrismaClient>>
const app = express()
app.use(express.json())
app.post('/login', passkeyLogin)
app.post('/register/options', registrationStart)
app.post('/register', registrationFinish)
app.post(
  '/enroll',
  (req, _res, next) => {
    req.user = { userId: 'id' } as Express.Request['user']
    next()
  },
  enrollOptions
)
app.use(
  (
    err: Error & { statusCode?: number },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.sendStatus(err.statusCode || 500)
  }
)
const origin = 'https://learninghub-385.pages.dev'
const login = (site = origin, handle = 'aWQ') =>
  request(app)
    .post('/login')
    .set('Origin', site)
    .set('X-Session-ID', 'test-session')
    .send({ credential: { id: 'key', response: { userHandle: handle } } })
const user = {
  id: 'id',
  email: 'person@example.invalid',
  role: 'STUDENT',
  password: 'invalid',
  mfaEnabled: true,
}
const oldOrigin = process.env.PASSKEY_ORIGIN
beforeEach(() => {
  process.env.PASSKEY_ORIGIN = origin
  db.passkeyChallenge.delete.mockResolvedValue({ challenge: 'nonce' } as never)
  db.studentPasskey.findUnique.mockResolvedValue({
    id: 'key',
    userId: 'id',
    counter: 0n,
    publicKey: new Uint8Array(),
  } as never)
  db.studentPasskey.updateMany.mockResolvedValue({ count: 1 })
  db.user.findUnique.mockResolvedValue(user as never)
  jest
    .mocked(verifyAuthenticationResponse)
    .mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 1 } } as never)
})
afterAll(() => {
  if (oldOrigin === undefined) delete process.env.PASSKEY_ORIGIN
  else process.env.PASSKEY_ORIGIN = oldOrigin
})

test('requires device verification and hands MFA users to the normal session flow', async () => {
  await login().expect(200)
  expect(verifyAuthenticationResponse).toHaveBeenCalledWith(
    expect.objectContaining({
      expectedOrigin: origin,
      expectedRPID: 'learninghub-385.pages.dev',
      expectedChallenge: 'nonce',
      requireUserVerification: true,
    })
  )
  expect(finishStudentLogin).toHaveBeenCalledWith(expect.anything(), expect.anything(), user)
})
test('rejects unexpected origins before consuming the challenge', async () => {
  await login('https://example.org').expect(403)
  expect(db.passkeyChallenge.delete).not.toHaveBeenCalled()
})
test('rejects expired or consumed challenges', async () => {
  db.passkeyChallenge.delete.mockRejectedValueOnce({ code: 'P2025' })
  await login().expect(403)
  expect(verifyAuthenticationResponse).not.toHaveBeenCalled()
})
test('rejects mismatched user handles and invalid assertions', async () => {
  await login(origin, 'other').expect(403)
  jest.mocked(verifyAuthenticationResponse).mockRejectedValueOnce(new Error('invalid'))
  await login().expect(403)
  expect(finishStudentLogin).not.toHaveBeenCalled()
})
test.each([
  { role: 'ADMIN' },
  { deletedAt: new Date() },
  { lockedUntil: new Date(Date.now() + 60000) },
])('rejects unavailable accounts %p', async overrides => {
  db.user.findUnique.mockResolvedValueOnce({ ...user, ...overrides } as never)
  await login().expect(403)
  expect(finishStudentLogin).not.toHaveBeenCalled()
})
test('rejects removal or counter change during verification', async () => {
  db.studentPasskey.updateMany.mockResolvedValueOnce({ count: 0 })
  await login().expect(403)
  expect(finishStudentLogin).not.toHaveBeenCalled()
})
test('requires current password before issuing enrollment options', async () => {
  await request(app)
    .post('/enroll')
    .set('Origin', origin)
    .set('X-Session-ID', 'session')
    .send({})
    .expect(403)
  expect(db.passkeyChallenge.upsert).not.toHaveBeenCalled()
})

const signup = (path: string, body: object, session = 'browser') =>
  request(app)
    .post('/register' + path)
    .set('Origin', origin)
    .set('X-Session-ID', session)
    .send(body)

test('never adds a passkey to an existing email through signup', async () => {
  db.user.findFirst.mockResolvedValueOnce(user as never)
  const response = await signup('/options', { email: user.email }).expect(409)
  expect(response.body.code).toBe('REGISTRATION_CONFLICT')
  expect(response.headers['set-cookie']).toBeUndefined()
  expect(generateRegistrationOptions).not.toHaveBeenCalled()
  expect(registerStudent).not.toHaveBeenCalled()
})

test('signup requires the original browser, email and server-issued handle, exactly once', async () => {
  db.user.findFirst.mockResolvedValueOnce(null)
  jest.mocked(generateRegistrationOptions).mockResolvedValue({ challenge: 'nonce' } as never)
  const {
    body: {
      data: { userId },
    },
  } = await signup('/options', { email: user.email }).expect(200)
  expect(generateRegistrationOptions).toHaveBeenCalledWith(
    expect.objectContaining({
      userName: user.email,
      userID: new TextEncoder().encode(userId),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    })
  )
  const scope = db.passkeyChallenge.upsert.mock.calls[0][0].where.scope
  let consumed = false
  db.passkeyChallenge.delete.mockImplementation(async args => {
    if (consumed || args.where.scope !== scope) throw { code: 'P2025' }
    consumed = true
    return { challenge: 'nonce' } as never
  })
  jest.mocked(verifyRegistrationResponse).mockResolvedValue({
    verified: true,
    registrationInfo: { credential: { id: 'key', publicKey: new Uint8Array([1, 2]), counter: 0 } },
  } as never)
  const body = { email: user.email, userId, credential: { id: 'key' } }
  await signup('', body, 'other').expect(403)
  await signup('', { ...body, email: 'another@example.org' }).expect(403)
  await signup('', { ...body, userId: 'another' }).expect(403)
  expect(verifyRegistrationResponse).not.toHaveBeenCalled()
  await signup('', body).expect(201)
  await signup('', body).expect(403)
  expect(verifyRegistrationResponse).toHaveBeenCalledWith(
    expect.objectContaining({
      expectedOrigin: origin,
      expectedRPID: 'learninghub-385.pages.dev',
      expectedChallenge: 'nonce',
      requireUserVerification: true,
    })
  )
  expect(registerStudent).toHaveBeenCalledTimes(1)
  expect(registerStudent).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
    userId,
    passkey: { id: 'key', publicKey: Buffer.from([1, 2]), counter: 0n },
  })
})
