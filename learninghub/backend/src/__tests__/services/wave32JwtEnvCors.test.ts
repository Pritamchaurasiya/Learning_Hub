import { corsOptions, resolveJwtDurationEnv } from '../../config/security'
import { isValidDurationString } from '../../utils/duration'
import { readFileSync } from 'fs'
import path from 'path'

describe('Wave 32 JWT Duration Env Unification & Socket.IO CORS Alignment', () => {
  const envKeys = [
    'JWT_ACCESS_EXPIRATION',
    'JWT_REFRESH_EXPIRATION',
    'JWT_EXPIRES_IN',
    'REFRESH_TOKEN_EXPIRES_IN',
  ] as const
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const k of envKeys) {
      saved[k] = process.env[k]
    }
    jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    for (const k of envKeys) {
      if (saved[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = saved[k]
      }
    }
    jest.restoreAllMocks()
    jest.resetModules()
  })

  it('prefers canonical JWT_*_EXPIRATION, skips whitespace-only values, rejects invalid durations, and caps legacy access TTL', () => {
    expect(isValidDurationString('15m')).toBe(true)
    expect(isValidDurationString('invalid')).toBe(false)
    expect(isValidDurationString('-5m')).toBe(false)
    expect(isValidDurationString('0s')).toBe(false)

    expect(resolveJwtDurationEnv(' 30m ', '1h', '15m')).toBe('30m')
    expect(resolveJwtDurationEnv('   ', ' 45m ', '15m', { maxLegacySeconds: 3600 })).toBe('45m')
    expect(resolveJwtDurationEnv(undefined, '24h', '15m', { maxLegacySeconds: 3600 })).toBe('15m')
    expect(resolveJwtDurationEnv(undefined, '7d', '15m', { maxLegacySeconds: 3600 })).toBe('15m')
    expect(resolveJwtDurationEnv('bad', '45m', '15m')).toBe('15m')
    expect(resolveJwtDurationEnv(undefined, '   ', '15m')).toBe('15m')
    expect(resolveJwtDurationEnv(undefined, undefined, '7d')).toBe('7d')
  })

  it('applies legacy 1h fallback safely and clamps legacy 24h back to 15m across security.ts and env.ts', () => {
    jest.resetModules()
    delete process.env.JWT_ACCESS_EXPIRATION
    delete process.env.JWT_REFRESH_EXPIRATION
    process.env.JWT_EXPIRES_IN = '45m'
    process.env.REFRESH_TOKEN_EXPIRES_IN = '14d'

    const secLegacy = require('../../config/security') as typeof import('../../config/security')
    const envLegacy = require('../../utils/env') as typeof import('../../utils/env')
    expect(secLegacy.jwtConfig.accessExpiresIn).toBe('45m')
    expect(secLegacy.jwtConfig.refreshExpiresIn).toBe('14d')
    expect(envLegacy.config.jwtExpiresIn).toBe('45m')
    expect(envLegacy.config.refreshTokenExpiresIn).toBe('14d')

    jest.resetModules()
    process.env.JWT_EXPIRES_IN = '24h'
    const secClamped = require('../../config/security') as typeof import('../../config/security')
    const envClamped = require('../../utils/env') as typeof import('../../utils/env')
    expect(secClamped.jwtConfig.accessExpiresIn).toBe('15m')
    expect(envClamped.config.jwtExpiresIn).toBe('15m')
    expect(console.warn).toHaveBeenCalled()
  })

  it('gives canonical JWT_*_EXPIRATION precedence and falls back when canonical value is whitespace-only', () => {
    jest.resetModules()
    process.env.JWT_ACCESS_EXPIRATION = '20m'
    process.env.JWT_REFRESH_EXPIRATION = '30d'
    process.env.JWT_EXPIRES_IN = '45m'
    process.env.REFRESH_TOKEN_EXPIRES_IN = '14d'
    const secCanonical = require('../../config/security') as typeof import('../../config/security')
    const envCanonical = require('../../utils/env') as typeof import('../../utils/env')
    expect(secCanonical.jwtConfig.accessExpiresIn).toBe('20m')
    expect(secCanonical.jwtConfig.refreshExpiresIn).toBe('30d')
    expect(envCanonical.config.jwtExpiresIn).toBe('20m')
    expect(envCanonical.config.refreshTokenExpiresIn).toBe('30d')

    jest.resetModules()
    process.env.JWT_ACCESS_EXPIRATION = '   '
    process.env.JWT_REFRESH_EXPIRATION = '   '
    process.env.JWT_EXPIRES_IN = '45m'
    process.env.REFRESH_TOKEN_EXPIRES_IN = '14d'
    const secBlank = require('../../config/security') as typeof import('../../config/security')
    const envBlank = require('../../utils/env') as typeof import('../../utils/env')
    expect(secBlank.jwtConfig.accessExpiresIn).toBe('45m')
    expect(secBlank.jwtConfig.refreshExpiresIn).toBe('14d')
    expect(envBlank.config.jwtExpiresIn).toBe('45m')
    expect(envBlank.config.refreshTokenExpiresIn).toBe('14d')
  })

  it('defaults to 15m/7d when unset and aligns Express/Socket.IO CORS headers and origin checks', () => {
    jest.resetModules()
    delete process.env.JWT_ACCESS_EXPIRATION
    delete process.env.JWT_REFRESH_EXPIRATION
    delete process.env.JWT_EXPIRES_IN
    delete process.env.REFRESH_TOKEN_EXPIRES_IN
    const secDefault = require('../../config/security') as typeof import('../../config/security')
    const envDefault = require('../../utils/env') as typeof import('../../utils/env')
    expect(secDefault.jwtConfig.accessExpiresIn).toBe('15m')
    expect(secDefault.jwtConfig.refreshExpiresIn).toBe('7d')
    expect(envDefault.config.jwtExpiresIn).toBe('15m')
    expect(envDefault.config.refreshTokenExpiresIn).toBe('7d')

    expect(corsOptions.allowedHeaders).toEqual(
      expect.arrayContaining([
        'X-Request-ID',
        'X-Session-ID',
        'X-Auth-Session-ID',
        'X-User-Session-ID',
        'X-CSRF-Token',
      ])
    )
    expect(corsOptions.exposedHeaders).toContain('Retry-After')

    const serverSrc = readFileSync(path.resolve(__dirname, '../../server.ts'), 'utf8')
    expect(serverSrc).toMatch(/cors:\s*\{[\s\S]*allowedHeaders:\s*corsOptions\.allowedHeaders/)
    expect(serverSrc).toMatch(/cors:\s*\{[\s\S]*exposedHeaders:\s*corsOptions\.exposedHeaders/)
    expect(serverSrc).toMatch(/cors:\s*\{[\s\S]*maxAge:\s*corsOptions\.maxAge/)
  })
})
