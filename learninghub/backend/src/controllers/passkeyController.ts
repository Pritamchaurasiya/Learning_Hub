import { createHash } from 'node:crypto'
import type { Request } from 'express'
import type { User } from '@prisma/client'
import bcrypt from 'bcryptjs'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { prisma } from '../prismaClient'
import { AppError, asyncHandler } from '../utils/errorHandler'
import { sendSuccess } from '../utils/responseHelper'
import { finishStudentLogin } from './authController'

const lifetime = 120_000
const denied = () =>
  new AppError('Passkey verification failed. Try again or use your password.', 403)

function student(user: User | null): User {
  if (
    !user ||
    user.role !== 'STUDENT' ||
    user.deletedAt ||
    (user.lockedUntil && user.lockedUntil > new Date()) ||
    ['student@learninghub.com', 'admin@learninghub.com'].includes(user.email.toLowerCase())
  )
    throw denied()
  return user
}

function accountId(req: Request) {
  if (!req.user?.userId) throw denied()
  return req.user.userId
}

async function currentStudent(req: Request, confirmPassword = false) {
  const user = student(await prisma.user.findUnique({ where: { id: accountId(req) } }))
  const password = req.body?.currentPassword
  if (
    confirmPassword &&
    (typeof password !== 'string' ||
      !password ||
      password.length > 128 ||
      !(await bcrypt.compare(password, user.password)))
  )
    throw new AppError('Check your current password.', 403)
  return user
}

// Pin the relying party to our deployment, never to forwarded host headers.
function ceremony(req: Request, user?: User) {
  const site = new URL(
    process.env.PASSKEY_ORIGIN ||
      (process.env.NODE_ENV === 'production'
        ? 'https://learninghub-385.pages.dev'
        : process.env.FRONTEND_URL || 'http://localhost:3000')
  )
  const session = req.get('x-session-id')
  if (
    !session ||
    session.length > 128 ||
    req.get('origin') !== site.origin ||
    (site.protocol !== 'https:' && site.hostname !== 'localhost')
  )
    throw denied()
  // Password rotation invalidates pending enrollments. Each browser has a
  // distinct scope and starting over replaces its previous challenge.
  const scope = createHash('sha256')
    .update(JSON.stringify([site.origin, session, user?.id, user?.password]))
    .digest('hex')
  return {
    rpID: site.hostname,
    async save(challenge: string) {
      const data = { challenge, expiresAt: new Date(Date.now() + lifetime) }
      await prisma.passkeyChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } })
      await prisma.passkeyChallenge.upsert({
        where: { scope },
        create: { scope, ...data },
        update: data,
      })
    },
    async consume() {
      // A single DELETE ... RETURNING makes parallel replay lose, even with multiple API instances.
      const row = await prisma.passkeyChallenge
        .delete({ where: { scope, expiresAt: { gt: new Date() } } })
        .catch(err => {
          if (err.code === 'P2025') throw denied()
          throw err
        })
      return {
        expectedChallenge: row.challenge,
        expectedOrigin: site.origin,
        expectedRPID: site.hostname,
        requireUserVerification: true,
      }
    },
  }
}

export const passkeyStatus = asyncHandler(async (req, res) => {
  const key = await prisma.studentPasskey.findUnique({
    where: { userId: accountId(req) },
    select: { createdAt: true },
  })
  sendSuccess(res, { enabled: Boolean(key) })
})

export const enrollOptions = asyncHandler(async (req, res) => {
  const user = await currentStudent(req, true)
  const flow = ceremony(req, user)
  if (await prisma.studentPasskey.findUnique({ where: { userId: user.id } }))
    throw new AppError('Remove your existing passkey first.', 409)
  const options = await generateRegistrationOptions({
    rpName: 'LearningHub',
    rpID: flow.rpID,
    userName: user.email,
    userID: new TextEncoder().encode(user.id),
    timeout: lifetime,
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  await flow.save(options.challenge)
  sendSuccess(res, options)
})

export const enrollPasskey = asyncHandler(async (req, res) => {
  const user = await currentStudent(req)
  const expected = await ceremony(req, user).consume()
  const result = await verifyRegistrationResponse({
    ...expected,
    response: req.body?.credential,
  }).catch(() => {
    throw denied()
  })
  if (!result.verified) throw denied()
  const { id, publicKey, counter } = result.registrationInfo.credential
  await prisma.studentPasskey
    .create({ data: { id, userId: user.id, publicKey, counter } })
    .catch(err => {
      if (err.code === 'P2002')
        throw new AppError('This account or passkey is already registered.', 409)
      throw err
    })
  sendSuccess(res, { enabled: true })
})

export const removePasskey = asyncHandler(async (req, res) => {
  const user = await currentStudent(req, true)
  await prisma.studentPasskey.deleteMany({ where: { userId: user.id } })
  sendSuccess(res, { enabled: false })
})

export const loginOptions = asyncHandler(async (req, res) => {
  const flow = ceremony(req)
  const options = await generateAuthenticationOptions({
    rpID: flow.rpID,
    timeout: lifetime,
    userVerification: 'required',
  })
  await flow.save(options.challenge)
  sendSuccess(res, options)
})

export const passkeyLogin = asyncHandler(async (req, res) => {
  const expected = await ceremony(req).consume()
  const response = req.body?.credential
  if (typeof response?.id !== 'string' || !response.id || response.id.length > 2048) throw denied()
  const key = await prisma.studentPasskey.findUnique({ where: { id: response.id } })
  if (!key || response.response?.userHandle !== Buffer.from(key.userId).toString('base64url'))
    throw denied()
  const result = await verifyAuthenticationResponse({
    ...expected,
    response,
    credential: {
      id: key.id,
      publicKey: new Uint8Array(key.publicKey),
      counter: Number(key.counter),
    },
  }).catch(() => {
    throw denied()
  })
  if (!result.verified) throw denied()
  const updated = await prisma.studentPasskey.updateMany({
    where: { id: key.id, userId: key.userId, counter: key.counter },
    data: { counter: result.authenticationInfo.newCounter },
  })
  if (updated.count !== 1) throw denied()
  const user = student(await prisma.user.findUnique({ where: { id: key.userId } }))
  await finishStudentLogin(req, res, user)
})
