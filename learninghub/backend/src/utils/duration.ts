const MAX_DURATION_TTL_SECONDS = 366 * 86_400 // 366 days hard cap (matches 1y JWTs)
export const MAX_LEGACY_ACCESS_TTL_SECONDS = 3600 // 1h safety cap when reading legacy JWT_EXPIRES_IN

const getUnitSeconds = (unit: string): number | null => {
  switch (unit) {
    case 'ms':
    case 'msec':
    case 'msecs':
    case 'millisecond':
    case 'milliseconds':
      return 0.001
    case 's':
    case 'sec':
    case 'secs':
    case 'second':
    case 'seconds':
      return 1
    case 'm':
    case 'min':
    case 'mins':
    case 'minute':
    case 'minutes':
      return 60
    case 'h':
    case 'hr':
    case 'hrs':
    case 'hour':
    case 'hours':
      return 3600
    case 'd':
    case 'day':
    case 'days':
      return 86_400
    case 'w':
    case 'week':
    case 'weeks':
      return 604_800
    case 'y':
    case 'yr':
    case 'yrs':
    case 'year':
    case 'years':
      return 31_557_600 // 365.25 days (matches vercel/ms)
    default:
      return null
  }
}

export const isValidDurationString = (raw: string | undefined): boolean => {
  if (typeof raw !== 'string') return false
  const trimmed = raw.trim().toLowerCase()
  if (trimmed.length === 0 || trimmed.length > 64) return false
  let i = 0
  while (i < trimmed.length) {
    const ch = trimmed.charCodeAt(i)
    if ((ch >= 48 && ch <= 57) || ch === 46) {
      i++
    } else {
      break
    }
  }
  const numPart = trimmed.slice(0, i)
  if (
    numPart.length === 0 ||
    numPart === '.' ||
    numPart.endsWith('.') ||
    numPart.indexOf('.') !== numPart.lastIndexOf('.')
  ) {
    return false
  }
  const value = Number.parseFloat(numPart)
  if (!Number.isFinite(value) || value <= 0) return false
  const unitRaw = trimmed.slice(i).trim()
  const unit = unitRaw.length > 0 ? unitRaw : 's'
  return getUnitSeconds(unit) !== null
}

export const parseDurationToSeconds = (
  raw: string | undefined,
  fallbackSeconds: number
): number => {
  if (!isValidDurationString(raw)) return fallbackSeconds
  const trimmed = (raw as string).trim().toLowerCase()
  let i = 0
  while (i < trimmed.length) {
    const ch = trimmed.charCodeAt(i)
    if ((ch >= 48 && ch <= 57) || ch === 46) {
      i++
    } else {
      break
    }
  }
  const value = Number.parseFloat(trimmed.slice(0, i))
  const unitRaw = trimmed.slice(i).trim()
  // Unitless numeric strings are interpreted as seconds (fail-safe vs ms).
  const unit = unitRaw.length > 0 ? unitRaw : 's'
  const unitSeconds = getUnitSeconds(unit)
  if (unitSeconds === null) return fallbackSeconds
  const seconds = Math.ceil(value * unitSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return MAX_DURATION_TTL_SECONDS
  return Math.min(MAX_DURATION_TTL_SECONDS, seconds)
}

export const resolveJwtDurationEnv = (
  primary: string | undefined,
  legacy: string | undefined,
  fallback: string,
  options?: { maxLegacySeconds?: number; varNames?: { primary: string; legacy: string } }
): string => {
  const canonical = typeof primary === 'string' ? primary.trim() : ''
  if (canonical.length > 0) {
    return isValidDurationString(canonical) ? canonical : fallback
  }
  const compat = typeof legacy === 'string' ? legacy.trim() : ''
  if (compat.length > 0) {
    if (!isValidDurationString(compat)) {
      if (options?.varNames) {
        console.warn(
          `[jwt] Ignoring invalid legacy ${options.varNames.legacy}="${compat}"; using ${fallback}. Set ${options.varNames.primary} instead.`
        )
      }
      return fallback
    }
    const compatSeconds = parseDurationToSeconds(compat, 0)
    if (options?.maxLegacySeconds && compatSeconds > options.maxLegacySeconds) {
      if (options.varNames) {
        console.warn(
          `[jwt] Legacy ${options.varNames.legacy}="${compat}" exceeds safety cap (${options.maxLegacySeconds}s); falling back to ${fallback}. Set ${options.varNames.primary} explicitly.`
        )
      }
      return fallback
    }
    if (options?.varNames) {
      console.warn(
        `[jwt] Using deprecated ${options.varNames.legacy}="${compat}". Migrate to ${options.varNames.primary}.`
      )
    }
    return compat
  }
  return fallback
}
