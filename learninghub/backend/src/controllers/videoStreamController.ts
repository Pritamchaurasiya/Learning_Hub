import { Request, Response } from 'express'
import fs from 'fs'
import path from 'path'
import { sendError } from '../utils/responseHelper'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'

const ALLOWED_VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
}

const MAX_CHUNK_BYTES = 2 * 1024 * 1024 // 2MB per Range chunk for crisp seek latency
const SAFE_ASSET_ID = /^[a-zA-Z0-9_-]{1,80}\.(mp4|webm|vtt)$/

function getVideoDirectory(): string {
  return path.resolve(process.cwd(), 'uploads', 'videos')
}

/**
 * Streams validated video/caption assets with HTTP `Range` (`206 Partial Content`)
 * support, strict path-traversal rejection, and safe caching headers.
 */
export async function streamMediaAsset(req: Request, res: Response): Promise<void> {
  const rawAssetId = String(req.params.assetId ?? '')
  if (!SAFE_ASSET_ID.test(rawAssetId)) {
    sendError(res, 'Invalid media asset identifier', 400, 'INVALID_MEDIA_ID')
    return
  }

  // Optional enrollment check when a courseId query param scopes the video asset
  const courseId = typeof req.query.courseId === 'string' ? req.query.courseId.trim() : ''
  if (courseId) {
    const course = await prisma.test.findFirst({
      where: { id: courseId, isPublished: true, deletedAt: null },
      select: { id: true },
    })
    if (!course) {
      sendError(res, 'Course not found', 404, 'NOT_FOUND')
      return
    }
    if (!req.user?.userId) {
      sendError(res, 'Authentication required', 401, 'UNAUTHORIZED')
      return
    }
    const enrolled = await prisma.enrollment.findFirst({
      where: { userId: req.user.userId, courseId: course.id, status: 'ACTIVE' },
      select: { id: true },
    })
    if (!enrolled && req.user.role !== 'ADMIN') {
      sendError(res, 'Course enrollment required', 403, 'FORBIDDEN')
      return
    }
  }

  const baseDir = getVideoDirectory()
  const resolved = path.resolve(baseDir, path.basename(rawAssetId))
  if (!resolved.startsWith(baseDir + path.sep)) {
    sendError(res, 'Invalid media path', 400, 'INVALID_MEDIA_PATH')
    return
  }

  const ext = path.extname(resolved).toLowerCase()
  const contentType = ALLOWED_VIDEO_MIME[ext]
  if (!contentType) {
    sendError(res, 'Unsupported media format', 415, 'UNSUPPORTED_MEDIA_TYPE')
    return
  }

  let stat: fs.Stats
  try {
    stat = await fs.promises.stat(resolved)
    if (!stat.isFile()) {
      sendError(res, 'Media asset not found', 404, 'NOT_FOUND')
      return
    }
  } catch {
    sendError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  const fileSize = stat.size
  res.setHeader('Content-Type', contentType)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Cache-Control',
    courseId ? 'private, max-age=300' : 'public, max-age=86400, stale-while-revalidate=3600'
  )

  const rangeHeader = req.headers.range
  if (!rangeHeader) {
    res.status(200)
    res.setHeader('Content-Length', String(fileSize))
    fs.createReadStream(resolved)
      .on('error', err => {
        logger.error('[VideoStream] Stream error', err)
        if (!res.headersSent) res.status(500).end()
      })
      .pipe(res)
    return
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!match) {
    res.setHeader('Content-Range', `bytes */${fileSize}`)
    res.status(416).end()
    return
  }

  const rawStart = match[1]
  const rawEnd = match[2]
  let start = rawStart ? Number.parseInt(rawStart, 10) : 0
  let end = rawEnd
    ? Number.parseInt(rawEnd, 10)
    : Math.min(start + MAX_CHUNK_BYTES - 1, fileSize - 1)

  if (!rawStart && rawEnd) {
    const suffixLength = Number.parseInt(rawEnd, 10)
    start = Math.max(0, fileSize - suffixLength)
    end = fileSize - 1
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= fileSize || end < start) {
    res.setHeader('Content-Range', `bytes */${fileSize}`)
    res.status(416).end()
    return
  }

  end = Math.min(end, fileSize - 1, start + MAX_CHUNK_BYTES - 1)
  const chunkSize = end - start + 1

  res.status(206)
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`)
  res.setHeader('Content-Length', String(chunkSize))

  fs.createReadStream(resolved, { start, end })
    .on('error', err => {
      logger.error('[VideoStream] Range stream error', err)
      if (!res.headersSent) res.status(500).end()
    })
    .pipe(res)
}
