import express from 'express'
import request from 'supertest'
import { mockDeep } from 'jest-mock-extended'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '../../src/prismaClient'
import { verifyAuthenticationResponse } from '@simplewebauthn/server'
import { passkeyLogin, enrollOptions } from '../../src/controllers/passkeyController'
import { finishStudentLogin } from '../../src/controllers/authController'

jest.mock('@simplewebauthn/server', () => ({ verifyAuthenticationResponse: jest.fn() }))
jest.mock('../../src/controllers/authController', () => ({
  finishStudentLogin: jest.fn((_req, res) => res.sendStatus(200)),
}))

const db = prisma as unknown as ReturnType<typeof mockDeep<PrismaClient>>
const app = express()
app.use(express.json())
app.post('/login', passkeyLogin)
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
