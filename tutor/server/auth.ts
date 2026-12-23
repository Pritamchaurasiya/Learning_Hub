import { createHmac, createPrivateKey, createPublicKey, randomUUID } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, Rejected } from './db'
import { lessonId } from '../lib/contracts'

const secret = z.string().min(32).parse(process.env.JWT_SECRET)
const key = (label: string) =>
  createHmac('sha256', secret)
    .update('lh-studio-v1:' + label)
    .digest()
const privateKey = createPrivateKey({
  key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), key('session')]),
  type: 'pkcs8',
  format: 'der',
})
const publicKey = createPublicKey(privateKey)
export const jwk = publicKey.export({ format: 'jwk' })
export const cookieName = process.env.TUTOR_LOCAL ? 'lh_local' : '__Secure-lh_studio'
const subject = z.string().regex(/^(device|account):[a-zA-Z0-9_-]{8,128}$/)
export async function identity(cookie?: string) {
  if (!cookie) throw new Rejected('Start a study session.', 401)
  try {
    const { payload } = await jwtVerify(cookie, publicKey, {
      issuer: 'learninghub',
      audience: 'studio',
      algorithms: ['EdDSA'],
      requiredClaims: ['exp', 'sub'],
    })
    return subject.parse(payload.sub)
  } catch {
    throw new Rejected('Session expired. Refresh to reconnect.', 401)
  }
}
async function redeem(ticket: string) {
  let claims
  try {
    const { payload } = await jwtVerify(ticket, key('launch'), {
      issuer: 'learninghub',
      audience: 'studio-launch',
      algorithms: ['HS256'],
      maxTokenAge: 60,
    })
    claims = z.object({ sub: subject, jti: z.uuid(), exp: z.number().int() }).parse(payload)
  } catch {
    throw new Rejected('Open practice again from AI Tutor.', 401)
  }
  const { rowCount } = await db.execute(
    sql`INSERT INTO tutor_tickets(id,expires_at) VALUES (${claims.jti},to_timestamp(${claims.exp})) ON CONFLICT DO NOTHING`,
  )
  if (!rowCount) throw new Rejected('This launch link was already used.', 409)
  return claims.sub
}
export async function session(ticket?: string, cookie?: string) {
  const previous = ticket ? undefined : await identity(cookie).catch(() => undefined)
  const sub = ticket ? await redeem(ticket) : (previous ?? 'device:' + randomUUID())
  const account = sub.startsWith('account:')
  if (previous) return { account }
  const seconds = account ? 1800 : 2592000
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA' })
    .setIssuedAt()
    .setIssuer('learninghub')
    .setAudience('studio')
    .setSubject(sub)
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
    .sign(privateKey)
  return { account, token, seconds }
}
const claims = z.object({
  sub: subject,
  jti: z.uuid(),
  lesson: lessonId,
  revision: z.number().int().nonnegative(),
  difficulty: z.number().int().min(0).max(2),
  started: z.number().int(),
})
export async function signAttempt(
  sub: string,
  lesson: string,
  revision: number,
  difficulty: number,
) {
  const started = Date.now()
  const exp = Math.floor(started / 1000) + 900
  const jti = randomUUID()
  const attempt = await new SignJWT({ lesson, revision, difficulty, started })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setJti(jti)
    .setAudience('practice-v1')
    .setExpirationTime(exp)
    .sign(key('attempt'))
  return { attempt, expiresAt: new Date(exp * 1000).toISOString(), jti }
}
export async function readAttempt(sub: string, token: string) {
  try {
    const { payload } = await jwtVerify(token, key('attempt'), {
      audience: 'practice-v1',
      subject: sub,
      algorithms: ['HS256'],
      requiredClaims: ['exp'],
    })
    return claims.parse(payload)
  } catch {
    throw new Rejected('This question has expired. Start a new one.', 409)
  }
}
export function order(id: string) {
  const bytes = createHmac('sha256', key('shuffle')).update(id).digest()
  const first = bytes[0] % 3
  const second = (first + 1 + (bytes[1] % 2)) % 3
  return [first, second, 3 - first - second]
}
