import { Request, Response } from 'express'
import fs from 'fs'
import path from 'path'
import { z } from 'zod'
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { sendError } from '../utils/responseHelper'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'

const ALLOWED_VIDEO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
}

const MAX_CHUNK_BYTES = 2 * 1024 * 1024 // 2MB per Range chunk for crisp seek latency
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024 // Guard against oversized manifest files
const SAFE_ASSET_ID = /^[a-zA-Z0-9_-]{1,80}\.(mp4|webm|vtt)$/
const SAFE_STORAGE_KEY = /^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,180}\.(mp4|webm|vtt)$/
const MANIFEST_FILENAME = 'manifest.json'
const ENROLLED_PRESIGN_TTL_SECONDS = 300
const PUBLIC_PRESIGN_TTL_SECONDS = 900
const PUBLIC_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=3600'
const MAX_S3_CLIENTS = 8
const s3ClientCache = new Map<string, S3Client>()

function sendNonCacheableError(
  res: Response,
  message: string,
  statusCode: number,
  code: string
): void {
  res.setHeader('Cache-Control', 'private, no-store')
  sendError(res, message, statusCode, code)
}

function getS3Client(config: {
  region: string
  endpoint?: string
  forcePathStyle: boolean
  accessKeyId: string
  secretAccessKey: string
}): S3Client {
  const cacheKey = `${config.region}|${config.endpoint ?? ''}|${config.forcePathStyle}|${config.accessKeyId}|${config.secretAccessKey}`
  const existing = s3ClientCache.get(cacheKey)
  if (existing) {
    s3ClientCache.delete(cacheKey)
    s3ClientCache.set(cacheKey, existing)
    return existing
  }

  if (s3ClientCache.size >= MAX_S3_CLIENTS) {
    const oldestKey = s3ClientCache.keys().next().value
    if (oldestKey !== undefined) {
      const oldestClient = s3ClientCache.get(oldestKey)
      s3ClientCache.delete(oldestKey)
      if (oldestClient && typeof oldestClient.destroy === 'function') {
        oldestClient.destroy()
      }
    }
  }

  const client = new S3Client({
    region: config.region,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    forcePathStyle: config.forcePathStyle,
  })
  s3ClientCache.set(cacheKey, client)
  return client
}

const mediaAssetEntrySchema = z
  .object({
    visibility: z.enum(['public', 'enrolled']),
    courseId: z.string().trim().min(1).max(150).optional(),
    storageKey: z
      .string()
      .regex(SAFE_STORAGE_KEY)
      .refine(key => !key.includes('..') && !key.includes('//'), {
        message: 'storageKey must not contain traversal or empty path segments',
      })
      .optional(),
    localFile: z.string().regex(SAFE_ASSET_ID).optional(),
  })
  .refine(entry => entry.visibility === 'public' || Boolean(entry.courseId), {
    message: 'courseId is required for enrolled media assets',
  })

const mediaManifestSchema = z.record(z.string().regex(SAFE_ASSET_ID), mediaAssetEntrySchema)

type MediaAssetEntry = z.infer<typeof mediaAssetEntrySchema>

function getVideoDirectory(): string {
  return path.resolve(process.cwd(), 'uploads', 'videos')
}

async function loadManifestEntry(
  baseDir: string,
  assetId: string
): Promise<MediaAssetEntry | null> {
  let realBase: string
  try {
    realBase = await fs.promises.realpath(baseDir)
  } catch {
    logger.warn('[VideoStream] Media directory missing; failing closed', { assetId })
    return null
  }

  const manifestPath = path.resolve(baseDir, MANIFEST_FILENAME)
  if (!manifestPath.startsWith(baseDir + path.sep)) {
    return null
  }

  let realManifest: string
  try {
    realManifest = await fs.promises.realpath(manifestPath)
  } catch {
    logger.warn('[VideoStream] Media manifest missing; failing closed', { assetId })
    return null
  }

  if (!realManifest.startsWith(realBase + path.sep)) {
    logger.warn('[VideoStream] Media manifest escapes videos directory; failing closed', {
      assetId,
    })
    return null
  }

  let raw: string
  try {
    const stat = await fs.promises.stat(realManifest)
    if (!stat.isFile() || stat.size > MAX_MANIFEST_BYTES) {
      logger.warn('[VideoStream] Media manifest invalid file or too large; failing closed', {
        assetId,
      })
      return null
    }
    raw = await fs.promises.readFile(realManifest, 'utf8')
  } catch {
    logger.warn('[VideoStream] Media manifest unreadable; failing closed', { assetId })
    return null
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(raw)
  } catch {
    logger.warn('[VideoStream] Media manifest corrupted JSON; failing closed', { assetId })
    return null
  }

  const parsedManifest = mediaManifestSchema.safeParse(parsedJson)
  if (!parsedManifest.success) {
    logger.warn('[VideoStream] Media manifest failed schema validation; failing closed', {
      assetId,
    })
    return null
  }

  const enrolledLocalFiles = new Set<string>()
  const enrolledStorageKeys = new Set<string>()
  for (const [key, item] of Object.entries(parsedManifest.data)) {
    if (item.visibility === 'enrolled') {
      enrolledLocalFiles.add(item.localFile ?? key)
      if (item.storageKey) {
        enrolledStorageKeys.add(item.storageKey)
      }
    }
  }
  for (const [key, item] of Object.entries(parsedManifest.data)) {
    if (item.visibility === 'public') {
      const canonicalLocalFile = item.localFile ?? key
      if (
        enrolledLocalFiles.has(canonicalLocalFile) ||
        (item.storageKey && enrolledStorageKeys.has(item.storageKey))
      ) {
        logger.warn('[VideoStream] Public media entry aliases enrolled asset; failing closed', {
          assetId,
          conflictingAsset: key,
        })
        return null
      }
    }
  }

  if (!Object.prototype.hasOwnProperty.call(parsedManifest.data, assetId)) {
    logger.warn('[VideoStream] Unregistered media asset requested; failing closed', { assetId })
    return null
  }

  // eslint-disable-next-line security/detect-object-injection
  return parsedManifest.data[assetId] ?? null
}

function isSafeRedirectUrl(candidate: string, configuredEndpoint?: string): boolean {
  try {
    const url = new URL(candidate)
    if (url.username || url.password) {
      return false
    }
    if (url.protocol === 'https:') {
      return true
    }
    if (url.protocol === 'http:' && configuredEndpoint) {
      const allowed = new URL(configuredEndpoint)
      return (
        allowed.protocol === 'http:' &&
        !allowed.username &&
        !allowed.password &&
        url.origin === allowed.origin
      )
    }
    return false
  } catch {
    return false
  }
}

function buildPublicStorageRedirectUrl(
  publicEndpoint: string,
  storageKey: string,
  configuredEndpoint?: string
): string | null {
  if (
    publicEndpoint.includes('?') ||
    publicEndpoint.includes('#') ||
    publicEndpoint.includes('\\')
  ) {
    return null
  }

  let baseUrl: URL
  try {
    baseUrl = new URL(publicEndpoint)
  } catch {
    return null
  }

  if (
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash ||
    (baseUrl.protocol !== 'https:' && baseUrl.protocol !== 'http:')
  ) {
    return null
  }

  const baseSegments = baseUrl.pathname.split('/').filter(Boolean)
  if (baseSegments.some(seg => seg === '.' || seg === '..')) {
    return null
  }
  const keySegments = storageKey.split('/').filter(Boolean)
  if (keySegments.some(seg => seg === '.' || seg === '..')) {
    return null
  }

  const joinedPath = `/${[...baseSegments, ...keySegments].join('/')}`
  const targetUrl = new URL(joinedPath, baseUrl.origin)
  if (targetUrl.origin !== baseUrl.origin) {
    return null
  }

  const candidate = targetUrl.toString()
  return isSafeRedirectUrl(candidate, configuredEndpoint) ? candidate : null
}

async function tryRedirectToObjectStorage(res: Response, entry: MediaAssetEntry): Promise<boolean> {
  if (
    !entry.storageKey ||
    !SAFE_STORAGE_KEY.test(entry.storageKey) ||
    entry.storageKey.includes('..')
  ) {
    return false
  }

  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
  const bucket = process.env.VIDEO_S3_BUCKET || process.env.S3_BUCKET
  if (!accessKeyId || !secretAccessKey || !bucket) {
    return false
  }

  const endpoint = process.env.VIDEO_S3_ENDPOINT || process.env.S3_ENDPOINT
  const publicEndpoint = process.env.VIDEO_S3_PUBLIC_ENDPOINT || process.env.S3_PUBLIC_ENDPOINT
  const region = process.env.VIDEO_S3_REGION || process.env.AWS_REGION || 'us-east-1'
  const forcePathStyle = process.env.S3_FORCE_PATH_STYLE === 'true'

  res.setHeader('X-Content-Type-Options', 'nosniff')

  if (entry.visibility === 'public' && publicEndpoint) {
    const targetUrl = buildPublicStorageRedirectUrl(publicEndpoint, entry.storageKey, endpoint)
    if (!targetUrl) {
      logger.error('[VideoStream] Unsafe public object storage redirect URL blocked')
      sendNonCacheableError(res, 'Unable to stream media asset', 502, 'EXTERNAL_SERVICE_ERROR')
      return true
    }
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.redirect(302, targetUrl)
    return true
  }

  try {
    const client = getS3Client({
      region,
      endpoint,
      forcePathStyle,
      accessKeyId,
      secretAccessKey,
    })
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: entry.storageKey,
    })
    const expiresIn =
      entry.visibility === 'enrolled' ? ENROLLED_PRESIGN_TTL_SECONDS : PUBLIC_PRESIGN_TTL_SECONDS
    const signedUrl = await getSignedUrl(client, command, { expiresIn })

    if (!isSafeRedirectUrl(signedUrl, endpoint)) {
      logger.error('[VideoStream] Unsafe presigned object storage redirect URL blocked')
      sendNonCacheableError(res, 'Unable to stream media asset', 502, 'EXTERNAL_SERVICE_ERROR')
      return true
    }

    if (entry.visibility === 'enrolled') {
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Pragma', 'no-cache')
      res.setHeader('Vary', 'Authorization, Cookie')
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300')
    }
    res.redirect(302, signedUrl)
    return true
  } catch (err) {
    logger.error(
      '[VideoStream] Failed to generate presigned media URL',
      err instanceof Error ? err : new Error(String(err))
    )
    sendNonCacheableError(res, 'Unable to stream media asset', 502, 'EXTERNAL_SERVICE_ERROR')
    return true
  }
}

/**
 * Streams manifest-registered video/caption assets with fail-closed server-side
 * authorization, optional S3/R2 signed-URL redirects, symlink containment,
 * HTTP `Range` (`206 Partial Content`) support, and safe caching headers.
 */
export async function streamMediaAsset(req: Request, res: Response): Promise<void> {
  const rawAssetId = String(req.params.assetId ?? '')
  if (!SAFE_ASSET_ID.test(rawAssetId)) {
    sendNonCacheableError(res, 'Invalid media asset identifier', 400, 'INVALID_MEDIA_ID')
    return
  }

  const baseDir = getVideoDirectory()
  const entry = await loadManifestEntry(baseDir, rawAssetId)
  if (!entry) {
    sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  // Never trust client-supplied ?courseId= for authorization.
  if (entry.visibility === 'enrolled') {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Vary', 'Authorization, Cookie')

    if (!req.user?.userId) {
      sendNonCacheableError(res, 'Authentication required', 401, 'UNAUTHORIZED')
      return
    }

    const courseId = entry.courseId
    if (!courseId) {
      sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
      return
    }

    const course = await prisma.test.findFirst({
      where: { id: courseId, isPublished: true, deletedAt: null },
      select: { id: true },
    })
    if (!course) {
      sendNonCacheableError(res, 'Course not found', 404, 'NOT_FOUND')
      return
    }

    const isPrivileged = req.user.role === 'ADMIN' || req.user.role === 'SUPERADMIN'
    if (!isPrivileged) {
      const enrolled = await prisma.enrollment.findFirst({
        where: { userId: req.user.userId, courseId: course.id, status: 'ACTIVE' },
        select: { id: true },
      })
      if (!enrolled) {
        sendNonCacheableError(res, 'Course enrollment required', 403, 'FORBIDDEN')
        return
      }
    }
  }

  const redirected = await tryRedirectToObjectStorage(res, entry)
  if (redirected) {
    return
  }

  const filename = path.basename(entry.localFile ?? rawAssetId)
  const resolved = path.resolve(baseDir, filename)
  if (!resolved.startsWith(baseDir + path.sep)) {
    sendNonCacheableError(res, 'Invalid media path', 400, 'INVALID_MEDIA_PATH')
    return
  }

  const ext = path.extname(resolved).toLowerCase()
  if (!Object.prototype.hasOwnProperty.call(ALLOWED_VIDEO_MIME, ext)) {
    sendNonCacheableError(res, 'Unsupported media format', 415, 'UNSUPPORTED_MEDIA_TYPE')
    return
  }
  // eslint-disable-next-line security/detect-object-injection
  const contentType = ALLOWED_VIDEO_MIME[ext]

  let linkStat: fs.Stats
  try {
    linkStat = await fs.promises.lstat(resolved)
  } catch {
    sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  if (linkStat.isSymbolicLink()) {
    logger.warn('[VideoStream] Symlink media file blocked', { assetId: rawAssetId })
    sendNonCacheableError(res, 'Invalid media path', 403, 'INVALID_MEDIA_PATH')
    return
  }
  if (!linkStat.isFile()) {
    sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  let realBase: string
  let realFile: string
  try {
    realBase = await fs.promises.realpath(baseDir)
    realFile = await fs.promises.realpath(resolved)
  } catch {
    sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  if (!realFile.startsWith(realBase + path.sep)) {
    logger.warn('[VideoStream] Symlink escape blocked', { assetId: rawAssetId })
    sendNonCacheableError(res, 'Invalid media path', 403, 'INVALID_MEDIA_PATH')
    return
  }

  let stat: fs.Stats
  try {
    stat = await fs.promises.stat(realFile)
    if (!stat.isFile()) {
      sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
      return
    }
  } catch {
    sendNonCacheableError(res, 'Media asset not found', 404, 'NOT_FOUND')
    return
  }

  const fileSize = stat.size
  res.setHeader('Content-Type', contentType)
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  const rangeHeader = req.headers.range
  if (fileSize === 0) {
    if (!rangeHeader) {
      if (entry.visibility === 'public') {
        res.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL)
      }
      res.status(200)
      res.setHeader('Content-Length', '0')
      res.end()
      return
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Range', 'bytes */0')
    res.status(416).end()
    return
  }

  if (!rangeHeader) {
    if (entry.visibility === 'public') {
      res.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL)
    }
    res.status(200)
    res.setHeader('Content-Length', String(fileSize))
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const stream = fs.createReadStream(realFile)
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy()
    })
    stream
      .on('error', err => {
        logger.error('[VideoStream] Stream error', err)
        if (!res.headersSent) {
          res.setHeader('Cache-Control', 'private, no-store')
          res.status(500).end()
        } else {
          res.destroy()
        }
      })
      .pipe(res)
    return
  }

  const match = /^bytes=(\d+-\d*|-\d+)$/.exec(rangeHeader.trim())
  if (!match) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Range', `bytes */${fileSize}`)
    res.status(416).end()
    return
  }

  const [rawStart, rawEnd] = match[1].split('-')
  let start: number
  let end: number

  if (!rawStart) {
    const suffixLength = Number.parseInt(rawEnd, 10)
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Range', `bytes */${fileSize}`)
      res.status(416).end()
      return
    }
    start = Math.max(0, fileSize - Math.min(suffixLength, MAX_CHUNK_BYTES))
    end = fileSize - 1
  } else if (!rawEnd) {
    start = Number.parseInt(rawStart, 10)
    end = Math.min(start + MAX_CHUNK_BYTES - 1, fileSize - 1)
  } else {
    start = Number.parseInt(rawStart, 10)
    end = Number.parseInt(rawEnd, 10)
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= fileSize ||
    end < start
  ) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Range', `bytes */${fileSize}`)
    res.status(416).end()
    return
  }

  end = Math.min(end, fileSize - 1, start + MAX_CHUNK_BYTES - 1)
  const chunkSize = end - start + 1

  if (entry.visibility === 'public') {
    res.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL)
  }
  res.status(206)
  res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`)
  res.setHeader('Content-Length', String(chunkSize))

  if (req.method === 'HEAD') {
    res.end()
    return
  }

  const stream = fs.createReadStream(realFile, { start, end })
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy()
  })
  stream
    .on('error', err => {
      logger.error('[VideoStream] Range stream error', err)
      if (!res.headersSent) {
        res.setHeader('Cache-Control', 'private, no-store')
        res.status(500).end()
      } else {
        res.destroy()
      }
    })
    .pipe(res)
}
