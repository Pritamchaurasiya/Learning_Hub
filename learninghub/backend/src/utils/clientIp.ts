import crypto from 'node:crypto'
import net from 'node:net'
import type { Request } from 'express'
import { ipKeyGenerator } from 'express-rate-limit'

const MAX_PROXY_PAST_SKEW_MS = 60_000
const MAX_PROXY_FUTURE_SKEW_MS = 5_000
const MIN_PROXY_SECRET_LENGTH = 32

function singleHeader(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length > 0 ? raw.trim() : null
}

export function normalizeIp(raw: unknown): string {
  if (typeof raw !== 'string') return 'unknown'
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return 'unknown'
  if (trimmed.startsWith('::ffff:')) {
    const v4 = trimmed.slice(7)
    if (net.isIPv4(v4)) return v4
  }
  return trimmed
}

/**
 * Resolve the authentic visitor IP (exact string for logs/sessions).
 *
 * Only trusts Cloudflare Pages' `x-lh-client-ip` when `LEARNINGHUB_PROXY_SECRET`
 * (at least 32 chars) is configured and `x-lh-proxy-sig` matches the HMAC-SHA256
 * of `${timestamp}.${ip}` within an asymmetric replay window (-5s future, 60s past).
 */
export function getClientIp(req: Request): string {
  const secret = process.env.LEARNINGHUB_PROXY_SECRET?.trim()
  if (secret && secret.length >= MIN_PROXY_SECRET_LENGTH) {
    const ip = singleHeader(req.headers['x-lh-client-ip'])
    const tsStr = singleHeader(req.headers['x-lh-proxy-ts'])
    const sig = singleHeader(req.headers['x-lh-proxy-sig'])

    if (
      ip &&
      ip.length <= 64 &&
      net.isIP(ip) !== 0 &&
      tsStr &&
      /^\d{13}$/.test(tsStr) &&
      sig &&
      /^[0-9a-f]{64}$/i.test(sig)
    ) {
      const ts = Number(tsStr)
      const age = Date.now() - ts
      if (
        Number.isFinite(age) &&
        age >= -MAX_PROXY_FUTURE_SKEW_MS &&
        age <= MAX_PROXY_PAST_SKEW_MS
      ) {
        const expected = crypto.createHmac('sha256', secret).update(`${tsStr}.${ip}`).digest()
        const actual = Buffer.from(sig, 'hex')
        if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
          return normalizeIp(ip)
        }
      }
    }
  }

  const fallback =
    typeof req.ip === 'string' && req.ip.trim()
      ? req.ip
      : typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()
        ? req.socket.remoteAddress
        : 'unknown'
  return normalizeIp(fallback)
}

/**
 * Rate-limit bucket key derived from the resolved visitor IP.
 * Uses express-rate-limit's `ipKeyGenerator` (IPv6 /56 subnet masking) so
 * rotating IPv6 interface IDs cannot bypass rate limits or anomaly detection.
 */
export function getClientIpKey(req: Request): string {
  const ip = getClientIp(req)
  return ipKeyGenerator(ip)
}
