import { createHash, randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import type { User } from '@prisma/client'
import { prisma } from '../prismaClient'
import { asyncHandler, AppError } from '../utils/errorHandler'
import { sendSuccess } from '../utils/responseHelper'
import { currentStudent, student } from '../services/studentAccount'
import {
  authorizationUrl,
  enabledProviders,
  exchange,
  socialOrigin,
  type Provider,
} from '../services/StudentOAuth'
import { finishStudentLogin, registerStudent } from './authController'
import { cacheService } from '../services/CacheService'
import { AuditService } from '../services/AuditService'

const audit = new AuditService(prisma)

const ttl = 5 * 60_000
const random = () => randomBytes(32).toString('base64url')
const expired = () => new AppError('Sign-in expired. Start again from LearningHub.', 400)
const conflict = () =>
  new AppError(
    'Sign in with your original method, then connect this provider in Settings → Account & Password.',
    409
  )

function checkOrigin(req: Request) {
  if (req.get('origin') !== socialOrigin()) throw new AppError('Unexpected sign-in origin.', 403)
}

function cookie() {
  const secure = socialOrigin().startsWith('https:')
  return {
    name: secure ? '__Host-lh_oauth' : 'lh_oauth',
    options: { httpOnly: true, secure, sameSite: 'strict' as const, path: '/' },
  }
}

// The opaque browser cookie never appears in a URL. Bind linking to the
// authenticated account and invalidate pending links after password rotation.
function key(secret: string, state: string, provider: Provider, user?: User) {
  return createHash('sha256')
    .update(JSON.stringify([secret, state, provider, socialOrigin(), user?.id, user?.password]))
    .digest('hex')
}

function providerOf(req: Request): Provider {
  checkOrigin(req)
  const provider = req.body?.provider
  if (provider !== 'google' && provider !== 'github')
    throw new AppError('Unsupported provider.', 400)
  return provider
}

async function consume(
  req: Request,
  res: Response,
  state: string,
  provider: Provider,
  user?: User
) {
  const { name, options } = cookie()
  const secret = req.cookies?.[name]
  if (!secret) throw expired()
  const row = await prisma.socialChallenge
    .delete({
      where: { id: key(secret, state, provider, user), expiresAt: { gt: new Date() } },
    })
    .catch(err => {
      if (err.code === 'P2025') throw expired()
      throw err
    })
  res.clearCookie(name, options)
  return row
}

export const providers = asyncHandler(async (_req, res) => {
  sendSuccess(res, { providers: enabledProviders() })
})

export const connections = asyncHandler(async (req, res) => {
  const user = await currentStudent(req)
  const linked = await prisma.studentSocialIdentity.findMany({
    where: { userId: user.id },
    select: { provider: true },
  })
  sendSuccess(res, { providers: enabledProviders(), linked: linked.map(row => row.provider) })
})

export const startSocial = (link: boolean) =>
  asyncHandler(async (req, res) => {
    const provider = providerOf(req)
    const user = link ? await currentStudent(req, true) : undefined
    const state = random()
    const verifier = random()
    const nonce = random()
    const secret = random()
    const url = await authorizationUrl(provider, state, verifier, nonce)
    await prisma.socialChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } })
    await prisma.socialChallenge.create({
      data: {
        id: key(secret, state, provider, user),
        provider,
        verifier,
        nonce,
        expiresAt: new Date(Date.now() + ttl),
      },
    })
    const { name, options } = cookie()
    res.cookie(name, secret, { ...options, maxAge: ttl })
    sendSuccess(res, { url })
  })

export const finishSocial = (link: boolean) =>
  asyncHandler(async (req, res) => {
    const provider = providerOf(req)
    const { code, state } = req.body
    if (
      typeof code !== 'string' ||
      !code ||
      code.length > 4096 ||
      typeof state !== 'string' ||
      !/^[\w-]{43}$/.test(state)
    )
      throw expired()
    const user = link ? await currentStudent(req) : undefined
    const challenge = await consume(req, res, state, provider, user)
    if (!challenge.verifier || !challenge.nonce) throw expired()
    const { email, subject } = await exchange(
      provider,
      code,
      challenge.verifier,
      challenge.nonce
    ).catch(err => {
      if (err instanceof AppError) throw err
      throw new AppError('Could not verify this provider. Try again or use your password.', 502)
    })
    if (user) {
      if (user.email.toLowerCase() !== email)
        throw new AppError('Select the account with your LearningHub email address.', 403)
      await prisma.user
        .update({
          where: {
            id: user.id,
            email: user.email,
            password: user.password,
            deletedAt: null,
            role: 'STUDENT',
          },
          data: {
            emailVerified: true,
            emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
            socialIdentities: { create: { provider, subject } },
          },
        })
        .catch(err => {
          if (err.code === 'P2002')
            throw new AppError('This account already has a connection for that provider.', 409)
          throw err
        })
      await audit.log({
        action: 'SETTINGS_CHANGE',
        userId: user.id,
        description: `${provider} sign-in connected`,
      })
      await cacheService.delete(cacheService.userKey(user.id))
      sendSuccess(res, { linked: true })
      return
    }
    const linked = await prisma.studentSocialIdentity.findUnique({
      where: { provider_subject: { provider, subject } },
      include: { user: true },
    })
    if (linked) {
      const account = student(linked.user)
      if (account.email.toLowerCase() !== email) throw conflict()
      await finishStudentLogin(req, res, account)
      return
    }
    // A matching email is not permission to sign in or link an existing account.
    if (
      await prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
      })
    )
      throw conflict()

    // Keep a separate one-use registration proof until the student chooses
    // a fallback password. Never persist an OAuth access or refresh token.
    const secret = random()
    const { name, options } = cookie()
    await prisma.socialChallenge.create({
      data: {
        id: key(secret, 'signup', provider),
        provider,
        email,
        subject,
        expiresAt: new Date(Date.now() + ttl),
      },
    })
    res.cookie(name, secret, { ...options, maxAge: ttl })
    sendSuccess(res, { signup: { email, provider } })
  })

export const socialRegister = asyncHandler(async (req, res) => {
  const provider = providerOf(req)
  if (!enabledProviders().includes(provider)) throw expired()
  const proof = await consume(req, res, 'signup', provider)
  if (!proof.subject || proof.email !== req.body.email) throw expired()
  await registerStudent(req, res, { provider, subject: proof.subject })
})

export const removeSocial = asyncHandler(async (req, res) => {
  const provider = providerOf(req)
  const user = await currentStudent(req, true)
  await prisma.studentSocialIdentity.deleteMany({ where: { userId: user.id, provider } })
  await audit.log({
    action: 'SETTINGS_CHANGE',
    userId: user.id,
    description: `${provider} sign-in disconnected`,
  })
  sendSuccess(res, { linked: false })
})
