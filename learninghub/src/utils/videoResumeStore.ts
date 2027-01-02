export interface StoredVideoResume {
  key: string
  title: string
  route: string
  time: number
  duration: number
  updatedAt: number
}

const RESUME_PREFIX = 'lh-vid-'
const MIN_RESUME_SECONDS = 3

function isSafeInternalRoute(route: unknown): route is string {
  return (
    typeof route === 'string' &&
    route.startsWith('/') &&
    !route.startsWith('//') &&
    !route.includes('\\')
  )
}

/** Reads saved `lh-vid-*` playback resume entries from localStorage, newest first. */
export function readSavedVideoResumes(limit = 3): StoredVideoResume[] {
  if (typeof localStorage === 'undefined' || limit <= 0) return []
  const items: StoredVideoResume[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(RESUME_PREFIX)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
      const candidate = parsed as {
        time?: unknown
        duration?: unknown
        title?: unknown
        route?: unknown
        updatedAt?: unknown
      }
      if (
        typeof candidate.time !== 'number' ||
        !Number.isFinite(candidate.time) ||
        candidate.time < MIN_RESUME_SECONDS ||
        !isSafeInternalRoute(candidate.route)
      ) {
        continue
      }
      const duration =
        typeof candidate.duration === 'number' &&
        Number.isFinite(candidate.duration) &&
        candidate.duration > 0
          ? candidate.duration
          : 0
      // Skip items effectively finished (>= 97% watched)
      if (duration > 0 && candidate.time / duration >= 0.97) continue
      items.push({
        key,
        title:
          typeof candidate.title === 'string' && candidate.title.trim()
            ? candidate.title.trim()
            : 'Saved video lesson',
        route: candidate.route,
        time: candidate.time,
        duration,
        updatedAt:
          typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
            ? candidate.updatedAt
            : 0,
      })
    }
  } catch {
    return []
  }

  return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit)
}

export function readLatestVideoResume(): StoredVideoResume | null {
  return readSavedVideoResumes(1)[0] ?? null
}

export function removeSavedVideoResume(key: string): void {
  if (typeof localStorage === 'undefined' || !key.startsWith(RESUME_PREFIX)) return
  try {
    localStorage.removeItem(key)
  } catch {
    // Ignore storage quota/access errors
  }
}

export function formatResumeTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}
