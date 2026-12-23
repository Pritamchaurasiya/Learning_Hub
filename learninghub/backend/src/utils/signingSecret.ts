import crypto from 'crypto'

const ephemeralSecrets = new Map<string, string>()

export interface ResolveSigningSecretOptions {
  envVar: string
  domain: string
  allowJwtSecretFallback?: boolean
}

/**
 * Resolves a service HMAC signing secret without embedding hardcoded literals.
 *
 * Precedence:
 * 1. Dedicated environment variable (`envVar`).
 * 2. `JWT_SECRET`: returned directly when `allowJwtSecretFallback` is true
 *    (preserving backwards compatibility for existing certificates), otherwise
 *    domain-separated via HMAC-SHA256 to prevent cross-service key reuse.
 * 3. Fail-closed error in `NODE_ENV === 'production'`.
 * 4. Process-stable cryptographically random ephemeral secret in dev/test.
 */
export function resolveSigningSecret({
  envVar,
  domain,
  allowJwtSecretFallback = false,
}: ResolveSigningSecretOptions): string {
  const envEntries = new Map(Object.entries(process.env))
  const dedicated = envEntries.get(envVar)?.trim()
  if (dedicated) {
    return dedicated
  }

  const jwtSecret = process.env.JWT_SECRET?.trim()
  if (jwtSecret) {
    if (allowJwtSecretFallback) {
      return jwtSecret
    }
    return crypto.createHmac('sha256', jwtSecret).update(`learninghub:${domain}:v1`).digest('hex')
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `${envVar} (or JWT_SECRET) must be configured in production for ${domain} signing.`
    )
  }

  const cached = ephemeralSecrets.get(envVar)
  if (cached) {
    return cached
  }
  const generated = crypto.randomBytes(32).toString('hex')
  ephemeralSecrets.set(envVar, generated)
  return generated
}
