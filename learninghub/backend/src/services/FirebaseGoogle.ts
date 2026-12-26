import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { AppError, ErrorCode } from '../middleware/errorHandler'

// Only public Firebase Web App fields. Never expose a service account or the server environment.
const settings = z.object({
  projectId: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  apiKey: z.string().regex(/^AIza[\w-]{35}$/),
  appId: z.string().regex(/^1:\d+:web:[a-f0-9]+$/i),
})

export function firebaseConfig() {
  const result = settings.safeParse({
    projectId: process.env.FIREBASE_PROJECT_ID?.trim(),
    apiKey: process.env.FIREBASE_WEB_API_KEY?.trim(),
    appId: process.env.FIREBASE_WEB_APP_ID?.trim(),
  })
  if (!result.success) return null
  return { ...result.data, authDomain: `${result.data.projectId}.firebaseapp.com` }
}

const certificateUrl =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
type KeySet = { keys: Map<string, string>; expires: number; fetched: number }
let cache: KeySet | undefined
let pending: Promise<KeySet> | undefined

async function downloadKeys(): Promise<KeySet> {
  try {
    const response = await fetch(certificateUrl, {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error()
    const keys = z
      .record(z.string(), z.string().startsWith('-----BEGIN CERTIFICATE-----'))
      .parse(await response.json())
    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1] ?? 0)
    const parsedAge = Number(response.headers.get('age') ?? 0)
    const age = Number.isFinite(parsedAge) ? parsedAge : 0
    const fetched = Date.now()
    cache = {
      keys: new Map(Object.entries(keys)),
      fetched,
      expires: fetched + Math.max(0, maxAge - age) * 1000,
    }
    return cache
  } catch {
    throw new AppError('Google verification is temporarily unavailable. Try again.', 503)
  }
}

async function certificate(kid: string) {
  // Coalesce requests and bound refreshes on unknown keys during key rotation.
  if (
    cache &&
    cache.expires > Date.now() &&
    (cache.keys.has(kid) || Date.now() - cache.fetched < 60000)
  )
    return cache.keys.get(kid)
  pending ??= downloadKeys().finally(() => {
    pending = undefined
  })
  return (await pending).keys.get(kid)
}

const claims = z.object({
  sub: z.string().min(1).max(128),
  email: z.string().email().max(254),
  email_verified: z.literal(true),
  exp: z.number().int(),
  iat: z.number().int(),
  auth_time: z.number().int(),
  firebase: z.object({
    sign_in_provider: z.literal('google.com'),
    identities: z.object({ 'google.com': z.array(z.string().min(1)).min(1) }),
    tenant: z.never().optional(),
  }),
})

export type GoogleIdentity = { projectId: string; uid: string; email: string }

export async function verifyGoogleLogin(token: unknown): Promise<GoogleIdentity> {
  const config = firebaseConfig()
  if (!config) throw new AppError('Google sign-in is not configured.', 503)
  const invalid = new AppError(
    'Could not verify Google sign-in. Sign in again.',
    401,
    ErrorCode.GOOGLE_TOKEN_INVALID
  )
  if (typeof token !== 'string' || token.length > 16384) throw invalid
  const header = jwt.decode(token, { complete: true })?.header
  if (
    header?.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !header.kid ||
    header.kid.length > 128
  )
    throw invalid
  const key = await certificate(header.kid)
  if (!key) throw invalid
  return verifyGoogleClaims(token, key, config.projectId)
}

// The request handler always supplies a key from Google's certificate endpoint.
export function verifyGoogleClaims(token: string, key: string, projectId: string): GoogleIdentity {
  const invalid = new AppError(
    'Could not verify Google sign-in. Sign in again.',
    401,
    ErrorCode.GOOGLE_TOKEN_INVALID
  )
  try {
    const data = claims.parse(
      jwt.verify(token, key, {
        algorithms: ['RS256'],
        audience: projectId,
        issuer: `https://securetoken.google.com/${projectId}`,
        maxAge: '5m',
      })
    )
    const now = Math.floor(Date.now() / 1000)
    if (
      data.iat > now + 30 ||
      data.auth_time > data.iat + 30 ||
      data.auth_time < now - 300 ||
      data.exp <= now
    )
      throw invalid
    return { projectId, uid: data.sub, email: data.email.toLowerCase() }
  } catch {
    throw invalid
  }
}
