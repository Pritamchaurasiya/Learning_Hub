import { SignJWT } from 'jose'
import bcrypt from 'bcryptjs'
import { Env } from '../types'
import { getSecurityHeaders, getCORSHeaders } from './security'

const SALT_ROUNDS = 12

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

function getWorkerDurationUnitSeconds(unit: string): number {
  switch (unit) {
    case 's':
      return 1
    case 'm':
      return 60
    case 'h':
      return 3600
    case 'd':
      return 86_400
    default:
      return 0
  }
}

export function resolveWorkerAccessExpiration(env: {
  JWT_ACCESS_EXPIRATION?: string
  JWT_EXPIRES_IN?: string
}): string {
  const canonical = env.JWT_ACCESS_EXPIRATION?.trim()
  if (canonical) {
    return /^\d+[smhd]$/i.test(canonical) ? canonical : '15m'
  }
  const legacy = env.JWT_EXPIRES_IN?.trim()
  if (!legacy) return '15m'
  const match = /^(\d+)([smhd])$/i.exec(legacy)
  if (!match) return '15m'
  const seconds =
    Number.parseInt(match[1], 10) * getWorkerDurationUnitSeconds(match[2].toLowerCase())
  // Clamp legacy JWT_EXPIRES_IN to <= 1h so old 7d defaults never inflate access tokens.
  return Number.isFinite(seconds) && seconds > 0 && seconds <= 3600 ? legacy : '15m'
}

export async function generateJWT(payload: object, env: Env): Promise<string> {
  const secret = new TextEncoder().encode(env.JWT_SECRET)
  const expiresIn = resolveWorkerAccessExpiration(env)

  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret)

  return token
}

export function createJSONResponse(
  data: unknown,
  status: number = 200,
  allowedOrigins: string[] = ['https://learninghub.app'],
  requestOrigin: string | null = null
): Response {
  const securityHeaders = getSecurityHeaders()
  const corsHeaders = getCORSHeaders(allowedOrigins, requestOrigin)

  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...securityHeaders,
      ...corsHeaders,
    },
  })
}

export function createErrorResponse(
  message: string,
  status: number = 400,
  code?: string,
  details?: Record<string, unknown>
): Response {
  return createJSONResponse(
    {
      success: false,
      error: {
        code: code || 'ERROR',
        message,
        ...(details && { details }),
      },
    },
    status
  )
}

export function generateUUID(): string {
  return crypto.randomUUID()
}

/**
 * Create a standardized success response
 */
export function createSuccessResponse<T>(
  data: T,
  meta?: { page?: number; limit?: number; total?: number }
): Record<string, unknown> {
  const response: Record<string, unknown> = {
    success: true,
    data,
  }

  if (meta?.total !== undefined) {
    const { page = 1, limit = 10, total } = meta
    response.meta = {
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    }
  }

  return response
}
