import type { Request, Response, NextFunction } from 'express'

/**
 * Only non-sensitive public image directories may be served directly from `/uploads`.
 * Videos (`uploads/videos/*`, `manifest.json`), documents, and test attachments must
 * flow through authenticated API controllers (e.g. `GET /api/v1/media/stream/:assetId`).
 */
const ALLOWED_PUBLIC_UPLOAD_DIRS = new Set(['avatars', 'courses', 'images', 'thumbnails'])
const MAX_DECODE_PASSES = 3
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f]/

function sendGuardError(res: Response, status: number, message: string, code: string): void {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.status(status).json({
    status: 'error',
    code,
    message,
  })
}

function decodeReliably(rawPath: string): { ok: true; value: string } | { ok: false } {
  let current = rawPath
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
    let next: string
    try {
      next = decodeURIComponent(current)
    } catch {
      return { ok: false }
    }
    if (next === current) {
      return { ok: true, value: current }
    }
    current = next
  }
  // Still changing after MAX_DECODE_PASSES -> reject excessive percent-encoding
  try {
    if (decodeURIComponent(current) !== current) {
      return { ok: false }
    }
  } catch {
    return { ok: false }
  }
  return { ok: true, value: current }
}

/**
 * Express middleware mounted on `/uploads` before `express.static`.
 * Enforces a strict default-deny allowlist so private videos, manifests, documents,
 * and test attachments cannot bypass controller authorization.
 */
export function uploadsGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendGuardError(res, 405, 'Method not allowed', 'UPLOAD_METHOD_NOT_ALLOWED')
    return
  }

  const rawWithoutQuery = (req.url ?? '').split('?')[0]?.split('#')[0] ?? ''
  const decoded = decodeReliably(rawWithoutQuery)
  if (!decoded.ok) {
    sendGuardError(res, 400, 'Malformed upload path', 'INVALID_UPLOAD_PATH')
    return
  }

  const candidate = decoded.value
  if (CONTROL_CHAR_PATTERN.test(candidate) || candidate.includes('\\')) {
    sendGuardError(res, 403, 'Access denied', 'UPLOAD_FORBIDDEN')
    return
  }

  // Normalize leading slashes and split into path segments without collapsing '..'
  const trimmed = candidate.replace(/^\/+/, '')
  if (!trimmed) {
    sendGuardError(res, 403, 'Access denied', 'UPLOAD_FORBIDDEN')
    return
  }

  const segments = trimmed.split('/')
  if (
    segments.length < 2 ||
    segments.some(seg => seg === '' || seg === '.' || seg === '..' || seg.startsWith('.'))
  ) {
    sendGuardError(res, 403, 'Access denied', 'UPLOAD_FORBIDDEN')
    return
  }

  // LocalDiskProvider writes `<cwd>/uploads/<key>`, and FileUploadService keys begin with `uploads/<dir>/...`.
  // Strip at most ONE leading `uploads` segment so `/uploads/uploads/avatars/...` is allowed
  // while `/uploads/uploads/videos/...` and `/uploads/uploads/uploads/...` remain blocked.
  const firstLower = segments[0]!.toLowerCase()
  const effectiveSegments = firstLower === 'uploads' ? segments.slice(1) : segments
  if (effectiveSegments.length < 2) {
    sendGuardError(res, 403, 'Access denied', 'UPLOAD_FORBIDDEN')
    return
  }

  const category = effectiveSegments[0]!.toLowerCase()
  const fileName = effectiveSegments[effectiveSegments.length - 1]!.toLowerCase()
  if (fileName === 'manifest.json' || !ALLOWED_PUBLIC_UPLOAD_DIRS.has(category)) {
    sendGuardError(res, 403, 'Access denied', 'UPLOAD_FORBIDDEN')
    return
  }

  next()
}
