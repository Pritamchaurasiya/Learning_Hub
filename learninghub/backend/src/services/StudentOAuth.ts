import { z } from 'zod'
import { AppError } from '../utils/errorHandler'

const providers = ['google', 'github'] as const
export type Provider = (typeof providers)[number]

function credentials(provider: Provider) {
  const google = provider === 'google'
  const clientId = (
    google ? process.env.LH_GOOGLE_CLIENT_ID : process.env.LH_GITHUB_CLIENT_ID
  )?.trim()
  const clientSecret = (
    google ? process.env.LH_GOOGLE_CLIENT_SECRET : process.env.LH_GITHUB_CLIENT_SECRET
  )?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

export function enabledProviders() {
  return providers.filter(provider => credentials(provider))
}

export function socialOrigin() {
  const production = process.env.NODE_ENV === 'production'
  const site = new URL(
    process.env.LH_OAUTH_ORIGIN ||
      (production
        ? 'https://learninghub-385.pages.dev'
        : process.env.FRONTEND_URL || 'http://localhost:3000')
  )
  if (
    site.protocol !== 'https:' &&
    (production || site.protocol !== 'http:' || site.hostname !== 'localhost')
  )
    throw new AppError('Social sign-in requires HTTPS.', 503)
  return site.origin
}

async function client(provider: Provider) {
  const options = credentials(provider)
  if (!options) throw new AppError('This sign-in option is unavailable.', 400)
  // Load only the Better Auth OAuth providers. LearningHub owns all sessions.
  const { google, github } = await import('@better-auth/core/social-providers')
  return provider === 'google'
    ? google({
        ...options,
        includeGrantedScopes: false,
        disableDefaultScope: true,
        scope: ['openid', 'email'],
        prompt: 'select_account',
      })
    : github({ ...options, disableDefaultScope: true, scope: ['user:email'] })
}

const redirect = (provider: Provider) => `${socialOrigin()}/auth/callback/${provider}`

export async function authorizationUrl(
  provider: Provider,
  state: string,
  codeVerifier: string,
  nonce: string
) {
  const oauth = await client(provider)
  const url = await oauth.createAuthorizationURL({
    state,
    codeVerifier,
    redirectURI: redirect(provider),
  })
  if (provider === 'google') url.searchParams.set('nonce', nonce)
  return url.href
}

export async function exchange(
  provider: Provider,
  code: string,
  codeVerifier: string,
  nonce: string
) {
  const oauth = await client(provider)
  const tokens = await oauth.validateAuthorizationCode({
    code,
    codeVerifier,
    redirectURI: redirect(provider),
  })
  const denied = new AppError('Choose a provider account with a verified email address.', 403)
  let subject, email
  if (oauth.id === 'google') {
    if (!tokens?.idToken) throw denied
    const { verifyGoogleIdToken } = await import('@better-auth/core/social-providers')
    const claims = await verifyGoogleIdToken({
      token: tokens.idToken,
      audience: oauth.options.clientId,
      nonce,
    })
    if (claims?.email_verified !== true) throw denied
    subject = claims.sub
    email = claims.email
  } else {
    if (!tokens?.accessToken) throw denied
    const profile = await oauth.getUserInfo(tokens)
    if (profile?.user.emailVerified !== true || !profile.data.id) throw denied
    subject = String(profile.data.id)
    email = profile.user.email
  }
  if (
    !subject ||
    typeof email !== 'string' ||
    !z.string().email().max(255).safeParse(email).success
  )
    throw denied
  return { provider, subject, email: email.trim().toLowerCase() }
}
