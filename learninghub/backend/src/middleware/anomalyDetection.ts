import { Request, Response, NextFunction } from 'express'
import { cacheService } from '../services/CacheService'
import logger from '../utils/logger'
import { sendError } from '../utils/responseHelper'
import { getClientIp, getClientIpKey } from '../utils/clientIp'

const DEFAULT_PATH_THRESHOLD = 180
const MIN_PATH_THRESHOLD = 10
const MAX_PATH_THRESHOLD = 500

export function getSuspiciousPathThreshold(): number {
  const raw = process.env.ANOMALY_PATH_THRESHOLD?.trim()
  if (!raw || !/^\d+$/.test(raw)) return DEFAULT_PATH_THRESHOLD
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed)) return DEFAULT_PATH_THRESHOLD
  return Math.min(MAX_PATH_THRESHOLD, Math.max(MIN_PATH_THRESHOLD, parsed))
}

const ANOMALY_CONFIG = {
  failedAuthWindowMs: 15 * 60 * 1000,
  failedAuthThreshold: 20,
  blockDurationSeconds: 15 * 60,
  suspiciousPathWindowMs: 60 * 1000,
}

export const trackFailedAuth = async (ip: string): Promise<void> => {
  const key = `anomaly:auth-fail:${ip}`
  const count = await cacheService.incrementWithExpiry(key, 1, ANOMALY_CONFIG.failedAuthWindowMs)

  if (count >= ANOMALY_CONFIG.failedAuthThreshold) {
    const blockKey = `anomaly:block:${ip}`
    await cacheService.set(blockKey, 'brute-force', ANOMALY_CONFIG.blockDurationSeconds)

    logger.warn('IP blocked due to brute force detection', {
      ip,
      failedAttempts: count,
      blockDuration: ANOMALY_CONFIG.blockDurationSeconds,
    })
  }
}

export const clearFailedAuth = async (ip: string): Promise<void> => {
  await cacheService.delete(`anomaly:auth-fail:${ip}`)
}

const isIPBlocked = async (ip: string): Promise<boolean> => {
  const block = await cacheService.get<string>(`anomaly:block:${ip}`)
  return block !== null
}

export const anomalyDetection = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const rawIp = getClientIp(req)
  const ip = getClientIpKey(req)

  // In development/test, avoid blocking local loopback or mobile LAN test IPs.
  // Check rawIp because ipKeyGenerator masks '::1' to '::/56'.
  if (
    process.env.NODE_ENV !== 'production' &&
    (rawIp === '::1' ||
      rawIp === '127.0.0.1' ||
      rawIp === '::ffff:127.0.0.1' ||
      rawIp.startsWith('10.') ||
      rawIp.startsWith('192.168.'))
  ) {
    next()
    return
  }

  if (await isIPBlocked(ip)) {
    logger.warn('Blocked request from flagged IP', { ip, path: req.path, method: req.method })
    sendError(res, 'Too many requests. Please try again later.', 429, 'IP_TEMPORARILY_BLOCKED')
    return
  }

  const pathKey = `anomaly:path:${ip}`
  const pathCount = await cacheService.incrementWithExpiry(
    pathKey,
    1,
    ANOMALY_CONFIG.suspiciousPathWindowMs
  )

  const threshold = getSuspiciousPathThreshold()
  if (pathCount >= threshold) {
    const blockKey = `anomaly:block:${ip}`
    await cacheService.set(blockKey, 'suspicious-activity', ANOMALY_CONFIG.blockDurationSeconds)

    logger.warn('IP blocked due to suspicious activity pattern', {
      ip,
      requestCount: pathCount,
      window: ANOMALY_CONFIG.suspiciousPathWindowMs,
    })

    sendError(
      res,
      'Too many requests. Please try again later.',
      429,
      'SUSPICIOUS_ACTIVITY_DETECTED'
    )
    return
  }

  next()
}

export const getAnomalyConfig = () => ({
  ...ANOMALY_CONFIG,
  suspiciousPathThreshold: getSuspiciousPathThreshold(),
})
