import express from 'express'
import request from 'supertest'
import bcrypt from 'bcryptjs'
import { type DeepMockProxy } from 'jest-mock-extended'
import type { PrismaClient, SocialChallenge, User } from '@prisma/client'
import { prisma } from '../../src/prismaClient'
import { cookieMiddleware } from '../../src/utils/cookies'
import {
  providers,
  startSocial,
  finishSocial,
  socialRegister,
} from '../../src/controllers/socialController'
import { finishStudentLogin, registerStudent } from '../../src/controllers/authController'
import { verifyGoogleIdToken } from '@better-auth/core/social-providers'

jest.mock('../../src/controllers/authController', () => ({
  finishStudentLogin: jest.fn((_req, res) => res.sendStatus(200)),
  registerStudent: jest.fn((_req, res) => res.sendStatus(201)),
}))
jest.mock('@better-auth/core/social-providers', () => ({
  google: (options: unknown) => ({
    id: 'google',
    options,
    createAuthorizationURL: async ({ state }: { state: string }) =>
      new URL('https://accounts.google.com/?state=' + state),
    validateAuthorizationCode: async () => ({ idToken: 'fixture-id' }),
  }),
  github: () => ({
    id: 'github',
    createAuthorizationURL: async ({ state }: { state: string }) =>
      new URL('https://github.com/?state=' + state),
    validateAuthorizationCode: async () => ({ accessToken: 'test-token' }),
    getUserInfo: () => mockGitHubProfile(),
  }),
  verifyGoogleIdToken: jest.fn(),
}))

const mockGitHubProfile = jest.fn()
const db = prisma as unknown as DeepMockProxy<PrismaClient>
const origin = 'http://localhost:3000'
const app = express()
app.use(express.json(), cookieMiddleware)
app.get('/providers', providers)
app.post('/start', startSocial(false))
app.post('/login', finishSocial(false))
app.post('/register', socialRegister)
app.use('/connect', (req, _res, next) => {
  req.user = { userId: 'student' } as Express.Request['user']
  next()
})
app.post('/connect/start', startSocial(true))
app.post('/connect/finish', finishSocial(true))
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
const email = 'student@example.org'
const account = { id: 'student', email, role: 'STUDENT', mfaEnabled: true } as User
const rows = new Map<string, SocialChallenge>()
const original = process.env
beforeEach(() => {
  process.env = {
    ...original,
    LH_OAUTH_ORIGIN: origin,
    LH_GOOGLE_CLIENT_ID: 'fixture',
    LH_GOOGLE_CLIENT_SECRET: 'fixture-secret',
    LH_GITHUB_CLIENT_ID: '',
    LH_GITHUB_CLIENT_SECRET: '',
  }
  rows.clear()
  db.socialChallenge.create.mockImplementation(async ({ data }) => {
    rows.set(data.id, data as SocialChallenge)
    return data as SocialChallenge
  })
  db.socialChallenge.delete.mockImplementation(async ({ where }) => {
    const row = rows.get(where.id!)
    if (!row || row.expiresAt <= new Date()) throw { code: 'P2025' }
    rows.delete(where.id!)
    return row
  })
  db.studentSocialIdentity.findUnique.mockResolvedValue(null)
  db.user.findFirst.mockResolvedValue(null)
  jest
    .mocked(verifyGoogleIdToken)
    .mockResolvedValue({ sub: 'provider-id', email, email_verified: true })
})
afterEach(() => {
  process.env = original
})

async function begin(provider = 'google') {
  const browser = request.agent(app)
  const start = await browser.post('/start').set('Origin', origin).send({ provider }).expect(200)
  const url = new URL(start.body.data.url)
  const state = url.searchParams.get('state')!
  const finish = (value = state) =>
    browser.post('/login').set('Origin', origin).send({ provider, code: 'fixture', state: value })
  return { browser, finish, url, state }
}

it('only lists fully configured providers and exposes no secrets', async () => {
  expect((await request(app).get('/providers')).body.data).toEqual({ providers: ['google'] })
  delete process.env.LH_GOOGLE_CLIENT_SECRET
  expect((await request(app).get('/providers')).body.data.providers).toEqual([])
})
it('denies unexpected origins before writing challenges', async () => {
  await request(app)
    .post('/start')
    .set('Origin', 'https://example.org')
    .send({ provider: 'google' })
    .expect(403)
  expect(rows.size).toBe(0)
})
it('binds state to the initiating browser and consumes it once', async () => {
  const { finish, url, state } = await begin()
  await request(app)
    .post('/login')
    .set('Origin', origin)
    .send({ provider: 'google', state, code: 'fixture' })
    .expect(400)
  await finish('x'.repeat(43)).expect(400)
  expect(verifyGoogleIdToken).not.toHaveBeenCalled()
  await finish().expect(200)
  expect(verifyGoogleIdToken).toHaveBeenCalledWith({
    token: 'fixture-id',
    audience: 'fixture',
    nonce: url.searchParams.get('nonce'),
  })
  await finish().expect(400)
  expect(verifyGoogleIdToken).toHaveBeenCalledTimes(1)
})
it('rejects expired callbacks', async () => {
  const { finish } = await begin()
  for (const row of rows.values()) row.expiresAt = new Date(0)
  await finish().expect(400)
  expect(verifyGoogleIdToken).not.toHaveBeenCalled()
})
it.each([null, { email, sub: 'id', email_verified: false }])(
  'rejects invalid or unverified Google claims %p',
  async claims => {
    jest.mocked(verifyGoogleIdToken).mockResolvedValueOnce(claims)
    await (await begin()).finish().expect(403)
    expect(finishStudentLogin).not.toHaveBeenCalled()
  }
)
it('never signs in or links an existing email without its provider identity', async () => {
  db.user.findFirst.mockResolvedValue(account)
  await (await begin()).finish().expect(409)
  expect(finishStudentLogin).not.toHaveBeenCalled()
  expect(db.user.update).not.toHaveBeenCalled()
})
it('hands a linked student to the regular MFA flow', async () => {
  db.studentSocialIdentity.findUnique.mockResolvedValue({ user: account } as never)
  await (await begin()).finish().expect(200)
  expect(finishStudentLogin).toHaveBeenCalledWith(expect.anything(), expect.anything(), account)
})
it.each([
  { role: 'ADMIN' },
  { deletedAt: new Date() },
  { lockedUntil: new Date(Date.now() + 60000) },
])('rejects ineligible accounts %p', async change => {
  db.studentSocialIdentity.findUnique.mockResolvedValue({
    user: { ...account, ...change },
  } as never)
  await (await begin()).finish().expect(403)
  expect(finishStudentLogin).not.toHaveBeenCalled()
})
it('only allows registration against the verified address and only once', async () => {
  const { browser, finish } = await begin()
  const { body } = await finish().expect(200)
  expect(body.data).toEqual({ signup: { email, provider: 'google' } })
  const register = () =>
    browser.post('/register').set('Origin', origin).send({ email, provider: 'google' })
  await register().expect(201)
  await register().expect(400)
  expect(registerStudent).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
    provider: 'google',
    subject: 'provider-id',
  })
})
it('rejects changes to the verified address', async () => {
  const { browser, finish } = await begin()
  await finish().expect(200)
  await browser
    .post('/register')
    .set('Origin', origin)
    .send({ email: 'other@example.org', provider: 'google' })
    .expect(400)
  expect(registerStudent).not.toHaveBeenCalled()
})

it.each([false, true])(
  'requires GitHub to verify the selected email (verified=%s)',
  async verified => {
    process.env.LH_GITHUB_CLIENT_ID = 'fixture'
    process.env.LH_GITHUB_CLIENT_SECRET = 'fixture-secret'
    mockGitHubProfile.mockResolvedValueOnce({
      user: { email, emailVerified: verified },
      data: { id: 123 },
    })
    const { finish } = await begin('github')
    await finish().expect(verified ? 200 : 403)
    if (verified) {
      expect(db.studentSocialIdentity.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { provider_subject: { provider: 'github', subject: '123' } },
        })
      )
    } else expect(db.studentSocialIdentity.findUnique).not.toHaveBeenCalled()
  }
)

it('requires the current password to start linking', async () => {
  db.user.findUnique.mockResolvedValue({ ...account, password: bcrypt.hashSync('current', 4) })
  await request(app)
    .post('/connect/start')
    .set('Origin', origin)
    .send({ provider: 'google', currentPassword: 'incorrect' })
    .expect(403)
  expect(rows.size).toBe(0)
})

it.each(['password reset', 'different email'])('rejects an account link after %s', async change => {
  const browser = request.agent(app)
  const user = { ...account, password: bcrypt.hashSync('current', 4) }
  db.user.findUnique.mockResolvedValue(user)
  const start = await browser
    .post('/connect/start')
    .set('Origin', origin)
    .send({ provider: 'google', currentPassword: 'current' })
    .expect(200)
  const state = new URL(start.body.data.url).searchParams.get('state')
  if (change === 'password reset')
    db.user.findUnique.mockResolvedValue({ ...user, password: bcrypt.hashSync('new', 4) })
  else
    jest
      .mocked(verifyGoogleIdToken)
      .mockResolvedValueOnce({
        sub: 'provider-id',
        email: 'someone@example.org',
        email_verified: true,
      })
  await browser
    .post('/connect/finish')
    .set('Origin', origin)
    .send({ provider: 'google', code: 'fixture', state })
    .expect(change === 'password reset' ? 400 : 403)
  expect(db.user.update).not.toHaveBeenCalled()
  expect(finishStudentLogin).not.toHaveBeenCalled()
})
