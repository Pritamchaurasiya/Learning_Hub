import { createHash, randomUUID } from 'node:crypto'
import type { Request } from 'express'
import type { User } from '@prisma/client'
import { student, currentStudent, accountId } from '../services/studentAccount'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { prisma } from '../prismaClient'
import { AppError, asyncHandler } from '../utils/errorHandler'
import { sendSuccess } from '../utils/responseHelper'
import { isReservedDemoIdentity } from '../services/AuthService'
import { finishStudentLogin, registerStudent } from './authController'

const lifetime = 120_000
const denied = () =>
  new AppError('Passkey verification failed. Try again or use your password.', 403)

// Pin the relying party to our deployment, never to forwarded host headers.
function ceremony(req: Request, user?: User, signup?: { email: string; userId: string }) {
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
    .update(
      JSON.stringify(
        signup
          ? [site.origin, session, 'signup', signup.email, signup.userId]
          : [site.origin, session, user?.id, user?.password]
      )
    )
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
  sendSuccess(res, await registrationOptions(flow, user.email, user.id))
})

async function registrationOptions(
  flow: ReturnType<typeof ceremony>,
  email: string,
  userId: string
) {
  const options = await generateRegistrationOptions({
    rpName: 'LearningHub',
    rpID: flow.rpID,
    userName: email,
    userID: new TextEncoder().encode(userId),
    timeout: lifetime,
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  await flow.save(options.challenge)
  return options
}

async function verifyKey(req: Request, flow: ReturnType<typeof ceremony>) {
  const expected = await flow.consume()
  const result = await verifyRegistrationResponse({
    ...expected,
    response: req.body?.credential,
  }).catch(() => {
    throw denied()
  })
  if (!result.verified) throw denied()
  const { id, publicKey, counter } = result.registrationInfo.credential
  return { id, publicKey: Buffer.from(publicKey), counter: BigInt(counter) }
}

export const registrationStart = asyncHandler(async (req, res) => {
  const { email } = req.body
  const userId = randomUUID()
  const flow = ceremony(req, undefined, { email, userId })
  // Avoid saving a useless credential on the device. Registration still enforces uniqueness.
  if (
    isReservedDemoIdentity(email) ||
    (await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    }))
  )
    throw new AppError('Use another email or sign in to your existing account.', 409)
  const options = await registrationOptions(flow, email, userId)
  sendSuccess(res, { options, userId })
})

export const registrationFinish = asyncHandler(async (req, res) => {
  const { email, userId } = req.body
  const passkey = await verifyKey(req, ceremony(req, undefined, { email, userId }))
  await registerStudent(req, res, { userId, passkey })
})

export const enrollPasskey = asyncHandler(async (req, res) => {
  const user = await currentStudent(req)
  const key = await verifyKey(req, ceremony(req, user))
  await prisma.studentPasskey.create({ data: { ...key, userId: user.id } }).catch(err => {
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
