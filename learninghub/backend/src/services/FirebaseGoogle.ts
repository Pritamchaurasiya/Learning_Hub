import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { AppError, ErrorCode } from '../middleware/errorHandler'

// Spark-free federated providers supported by LearningHub. Never allow password/anonymous here.
export const SUPPORTED_FIREBASE_PROVIDERS = ['google.com', 'github.com', 'microsoft.com'] as const
export type FirebaseProviderId = (typeof SUPPORTED_FIREBASE_PROVIDERS)[number]

const supportedProviderSet = new Set<string>(SUPPORTED_FIREBASE_PROVIDERS)

export function parseEnabledProviders(
  raw = process.env.FIREBASE_AUTH_PROVIDERS
): FirebaseProviderId[] {
  if (!raw?.trim()) return ['google.com']
  const unique = new Set<FirebaseProviderId>()
  for (const entry of raw.split(',')) {
    const id = entry.trim().toLowerCase()
    if (supportedProviderSet.has(id)) {
      unique.add(id as FirebaseProviderId)
    }
  }
  // Fail closed when FIREBASE_AUTH_PROVIDERS is explicitly set but has no valid providers.
  return [...unique]
}

export function firebaseProviderLabel(provider: FirebaseProviderId = 'google.com'): string {
  switch (provider) {
    case 'github.com':
      return 'GitHub'
    case 'microsoft.com':
      return 'Microsoft'
    default:
      return 'Google'
  }
}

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
  const providers = parseEnabledProviders()
  if (providers.length === 0) return null
  const customDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim().toLowerCase()
  const authDomain =
    customDomain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(customDomain)
      ? customDomain
      : `${result.data.projectId}.firebaseapp.com`
  return {
    ...result.data,
    authDomain,
    providers,
  }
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
    const age = Number.isFinite(parsedAge) ? Math.max(0, parsedAge) : 0
    const fetched = Date.now()
    cache = {
      keys: new Map(Object.entries(keys)),
      fetched,
      expires: fetched + Math.max(0, maxAge - age) * 1000,
    }
    return cache
  } catch {
    throw new AppError('Sign-in verification is temporarily unavailable. Try again.', 503)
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
    sign_in_provider: z.enum(SUPPORTED_FIREBASE_PROVIDERS),
    identities: z.record(z.string(), z.array(z.string().min(1))),
    tenant: z.never().optional(),
  }),
})

export type FirebaseIdentity = {
  projectId: string
  uid: string
  email: string
  provider: FirebaseProviderId
}
export type GoogleIdentity = FirebaseIdentity

export async function verifyFirebaseLogin(
  token: unknown,
  allowedProviders?: readonly FirebaseProviderId[]
): Promise<FirebaseIdentity> {
  const config = firebaseConfig()
  if (!config) throw new AppError('Social sign-in is not configured.', 503)
  const effectiveProviders =
    allowedProviders && allowedProviders.length > 0 ? allowedProviders : config.providers
  const invalid = new AppError(
    'Could not verify your sign-in. Please try again.',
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
  return verifyFirebaseClaims(token, key, config.projectId, effectiveProviders)
}

export async function verifyGoogleLogin(token: unknown): Promise<GoogleIdentity> {
  const config = firebaseConfig()
  if (!config || !config.providers.includes('google.com')) {
    throw new AppError('Google sign-in is not configured.', 503)
  }
  return verifyFirebaseLogin(token, ['google.com'])
}

// The request handler always supplies a key from Google's certificate endpoint.
export function verifyFirebaseClaims(
  token: string,
  key: string,
  projectId: string,
  allowedProviders: readonly FirebaseProviderId[] = ['google.com']
): FirebaseIdentity {
  const invalid = new AppError(
    'Could not verify your sign-in. Please try again.',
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
    const provider = data.firebase.sign_in_provider
    if (!allowedProviders.includes(provider)) throw invalid
    const providerIdentities = data.firebase.identities[provider]
    if (!Array.isArray(providerIdentities) || providerIdentities.length === 0) throw invalid
    const now = Math.floor(Date.now() / 1000)
    if (
      data.iat > now + 30 ||
      data.auth_time > data.iat + 30 ||
      data.auth_time < now - 300 ||
      data.exp <= now
    )
      throw invalid
    return { projectId, uid: data.sub, email: data.email.toLowerCase(), provider }
  } catch {
    throw invalid
  }
}

export function verifyGoogleClaims(token: string, key: string, projectId: string): GoogleIdentity {
  return verifyFirebaseClaims(token, key, projectId, ['google.com'])
}
