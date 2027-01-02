import multer from 'multer'
import { NextFunction, Request, RequestHandler, Response } from 'express'
import path from 'path'
import crypto from 'crypto'
import logger from '../utils/logger'
import { AppError, ErrorCode } from '../middleware/errorHandler'
import { storageProvider } from './storage/StorageFactory'

export enum FileType {
  AVATAR = 'avatar',
  DOCUMENT = 'document',
  TEST_ATTACHMENT = 'test_attachment',
  COURSE_THUMBNAIL = 'course_thumbnail',
}

export interface FileUploadConfig {
  allowedTypes: string[]
  maxSize: number
  destination: string
}

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/plain': '.txt',
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const OLE2_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const ZIP_CONTENT_TYPES_ENTRY = '[Content_Types].xml'
const DOCX_PREFIX = 'word/'
const XLSX_PREFIX = 'xl/'
const ZIP_EOCD_SIGNATURE = 0x06054b50
const ZIP_CD_SIGNATURE = 0x02014b50
const ZIP_LOCAL_HEADER_SIGNATURE = 0x04034b50
const ZIP_EOCD_MIN_SIZE = 22
const ZIP_MAX_COMMENT_LENGTH = 65535
const ZIP_CD_FIXED_SIZE = 46
const ACTIVE_MARKUP_PATTERN =
  /<!doctype\s+html|<\/?(?:html|head|body|script|svg|iframe|object|embed|style|form|link|meta|base|img)\b|<\?xml\b|\bon[a-z]+\s*=\s*["']?|\bjavascript\s*:/i
const ENCODED_TRAVERSAL_PATTERN = /(%2e|%2f|%5c)/i
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f]/
const MAX_DECODE_PASSES = 3

const FILE_CONFIGS: Record<FileType, FileUploadConfig> = {
  [FileType.AVATAR]: {
    allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    maxSize: 2 * 1024 * 1024, // 2MB
    destination: 'uploads/avatars',
  },
  [FileType.DOCUMENT]: {
    allowedTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
    ],
    maxSize: 10 * 1024 * 1024, // 10MB
    destination: 'uploads/documents',
  },
  [FileType.TEST_ATTACHMENT]: {
    allowedTypes: ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'],
    maxSize: 5 * 1024 * 1024, // 5MB
    destination: 'uploads/tests',
  },
  [FileType.COURSE_THUMBNAIL]: {
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxSize: 3 * 1024 * 1024, // 3MB
    destination: 'uploads/courses',
  },
}

function getFileConfig(fileType: FileType): FileUploadConfig {
  if (
    typeof fileType !== 'string' ||
    !Object.prototype.hasOwnProperty.call(FILE_CONFIGS, fileType)
  ) {
    throw new AppError('Invalid file type configuration', 400, ErrorCode.VALIDATION_ERROR)
  }
  // eslint-disable-next-line security/detect-object-injection
  return FILE_CONFIGS[fileType]
}

function hasZipLocalHeader(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer.readUInt32LE(0) === ZIP_LOCAL_HEADER_SIGNATURE
}

function readZipCentralDirectoryEntries(buffer: Buffer): string[] | null {
  if (!hasZipLocalHeader(buffer) || buffer.length < ZIP_EOCD_MIN_SIZE) {
    return null
  }

  const minEocdOffset = Math.max(0, buffer.length - (ZIP_EOCD_MIN_SIZE + ZIP_MAX_COMMENT_LENGTH))
  let eocdOffset = -1
  for (let i = buffer.length - ZIP_EOCD_MIN_SIZE; i >= minEocdOffset; i--) {
    if (buffer.readUInt32LE(i) === ZIP_EOCD_SIGNATURE) {
      const commentLen = buffer.readUInt16LE(i + 20)
      if (i + ZIP_EOCD_MIN_SIZE + commentLen === buffer.length) {
        eocdOffset = i
        break
      }
    }
  }
  if (eocdOffset === -1) {
    return null
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4)
  const cdStartDisk = buffer.readUInt16LE(eocdOffset + 6)
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8)
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10)
  const cdSize = buffer.readUInt32LE(eocdOffset + 12)
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16)

  if (
    diskNumber !== 0 ||
    cdStartDisk !== 0 ||
    totalEntries === 0 ||
    entriesOnDisk !== totalEntries ||
    cdSize === 0 ||
    cdOffset < 0 ||
    cdOffset + cdSize > eocdOffset
  ) {
    return null
  }

  const cdEnd = cdOffset + cdSize
  const entries: string[] = []
  let pos = cdOffset

  for (let idx = 0; idx < totalEntries; idx++) {
    if (pos + ZIP_CD_FIXED_SIZE > cdEnd) {
      return null
    }
    if (buffer.readUInt32LE(pos) !== ZIP_CD_SIGNATURE) {
      return null
    }
    const nameLen = buffer.readUInt16LE(pos + 28)
    const extraLen = buffer.readUInt16LE(pos + 30)
    const commentLen = buffer.readUInt16LE(pos + 32)
    const localHeaderOffset = buffer.readUInt32LE(pos + 42)

    const nextPos = pos + ZIP_CD_FIXED_SIZE + nameLen + extraLen + commentLen
    if (nextPos > cdEnd) {
      return null
    }
    if (
      localHeaderOffset + 30 > cdOffset ||
      buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_HEADER_SIGNATURE
    ) {
      return null
    }

    const name = buffer.toString('utf8', pos + ZIP_CD_FIXED_SIZE, pos + ZIP_CD_FIXED_SIZE + nameLen)
    entries.push(name)
    pos = nextPos
  }

  return entries
}

function isValidOoxmlArchive(buffer: Buffer, requiredPrefix: string): boolean {
  const entries = readZipCentralDirectoryEntries(buffer)
  if (!entries) {
    return false
  }
  return (
    entries.includes(ZIP_CONTENT_TYPES_ENTRY) &&
    entries.some(name => name.startsWith(requiredPrefix))
  )
}

function isSafePlainText(buffer: Buffer): boolean {
  if (buffer.length === 0) {
    return false
  }

  for (let i = 0; i < buffer.length; i++) {
    // eslint-disable-next-line security/detect-object-injection
    const byte = buffer[i]
    if (
      byte === 0x00 ||
      byte < 0x09 ||
      byte === 0x0b ||
      byte === 0x0c ||
      (byte >= 0x0e && byte <= 0x1f) ||
      byte === 0x7f
    ) {
      return false
    }
  }

  const text = buffer.toString('utf8').replace(/^\uFEFF/, '')
  return !ACTIVE_MARKUP_PATTERN.test(text)
}

export function getSafeExtensionForMime(mime: string): string | null {
  if (typeof mime !== 'string') {
    return null
  }
  const normalized = mime.trim().toLowerCase()
  if (!Object.prototype.hasOwnProperty.call(MIME_TO_EXTENSION, normalized)) {
    return null
  }
  // eslint-disable-next-line security/detect-object-injection
  return MIME_TO_EXTENSION[normalized]
}

export function verifyFileMagicBytes(buffer: Buffer, claimedMime: string): boolean {
  if (!Buffer.isBuffer(buffer) || typeof claimedMime !== 'string') {
    return false
  }

  const mime = claimedMime.trim().toLowerCase()
  switch (mime) {
    case 'image/jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
    case 'image/png':
      return buffer.length >= 8 && PNG_SIGNATURE.every((byte, idx) => buffer[idx] === byte)
    case 'image/gif': {
      if (buffer.length < 6) return false
      const header = buffer.toString('ascii', 0, 6)
      return header === 'GIF87a' || header === 'GIF89a'
    }
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
      )
    case 'application/pdf':
      return buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-'
    case 'application/msword':
    case 'application/vnd.ms-excel':
      return buffer.length >= 8 && OLE2_SIGNATURE.every((byte, idx) => buffer[idx] === byte)
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return isValidOoxmlArchive(buffer, DOCX_PREFIX)
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return isValidOoxmlArchive(buffer, XLSX_PREFIX)
    case 'text/plain':
      return isSafePlainText(buffer)
    default:
      return false
  }
}

export function assertValidUploadedFile(
  file: Express.Multer.File,
  allowedTypes: readonly string[]
): { mime: string; ext: string } {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new AppError('Invalid file upload: missing file buffer', 400, ErrorCode.VALIDATION_ERROR)
  }

  const claimedMime = typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : ''
  if (!allowedTypes.includes(claimedMime)) {
    throw new AppError(
      `Invalid file type. Allowed types: ${allowedTypes.join(', ')}`,
      415,
      ErrorCode.UNSUPPORTED_MEDIA_TYPE
    )
  }

  const ext = getSafeExtensionForMime(claimedMime)
  if (!ext || !verifyFileMagicBytes(file.buffer, claimedMime)) {
    throw new AppError(
      'Invalid file type: file content does not match declared MIME type',
      415,
      ErrorCode.UNSUPPORTED_MEDIA_TYPE
    )
  }

  return { mime: claimedMime, ext }
}

function validateRequestFiles(req: Request, allowedTypes: readonly string[]): void {
  if (req.file) {
    assertValidUploadedFile(req.file, allowedTypes)
  }
  if (Array.isArray(req.files)) {
    for (const file of req.files) {
      assertValidUploadedFile(file, allowedTypes)
    }
  } else if (req.files && typeof req.files === 'object') {
    for (const group of Object.values(req.files)) {
      if (Array.isArray(group)) {
        for (const file of group) {
          assertValidUploadedFile(file, allowedTypes)
        }
      }
    }
  }
}

export function wrapMulterWithContentValidation(
  upload: multer.Multer,
  allowedTypes: readonly string[]
): multer.Multer {
  const wrapMiddleware = (middleware: RequestHandler): RequestHandler => {
    return (req: Request, res: Response, next: NextFunction) => {
      middleware(req, res, (err?: unknown) => {
        if (err) {
          next(err)
          return
        }
        try {
          validateRequestFiles(req, allowedTypes)
          next()
        } catch (validationError) {
          next(validationError)
        }
      })
    }
  }

  return {
    single: (fieldName: string) => wrapMiddleware(upload.single(fieldName)),
    array: (fieldName: string, maxCount?: number) =>
      wrapMiddleware(upload.array(fieldName, maxCount)),
    fields: (fields: readonly multer.Field[]) => wrapMiddleware(upload.fields(fields)),
    any: () => wrapMiddleware(upload.any()),
    none: () => upload.none(),
  } as multer.Multer
}

export function generateFileKey(
  fileType: FileType,
  originalName: string,
  verifiedMime?: string
): string {
  const config = getFileConfig(fileType)
  if (typeof originalName !== 'string') {
    throw new AppError('Invalid file name', 400, ErrorCode.VALIDATION_ERROR)
  }

  let ext: string
  if (verifiedMime !== undefined) {
    const normalizedMime = verifiedMime.trim().toLowerCase()
    const safeExt = getSafeExtensionForMime(normalizedMime)
    if (!safeExt || !config.allowedTypes.includes(normalizedMime)) {
      throw new AppError(
        `Invalid file type. Allowed types: ${config.allowedTypes.join(', ')}`,
        415,
        ErrorCode.UNSUPPORTED_MEDIA_TYPE
      )
    }
    ext = safeExt
  } else {
    const allowedExtensions = new Set(
      config.allowedTypes
        .map(mime => getSafeExtensionForMime(mime))
        .filter((value): value is string => value !== null)
    )
    const rawExt = path.extname(originalName).toLowerCase()
    const normalizedExt =
      rawExt === '.jpeg' && config.allowedTypes.includes('image/jpeg') ? '.jpg' : rawExt
    if (!allowedExtensions.has(normalizedExt)) {
      throw new AppError(
        `Invalid file type. Allowed extensions: ${Array.from(allowedExtensions).join(', ')}`,
        415,
        ErrorCode.UNSUPPORTED_MEDIA_TYPE
      )
    }
    ext = normalizedExt
  }

  const uniqueId = crypto.randomBytes(16).toString('hex')
  const timestamp = Date.now()
  return `${config.destination}/${timestamp}-${uniqueId}${ext}`
}

function createStorage(_fileType: FileType): multer.StorageEngine {
  return multer.memoryStorage()
}

function createFileFilter(fileType: FileType): multer.Options['fileFilter'] {
  const config = getFileConfig(fileType)

  return (_req, file, cb) => {
    const claimedMime = typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : ''
    if (config.allowedTypes.includes(claimedMime)) {
      cb(null, true)
    } else {
      cb(
        new AppError(
          `Invalid file type. Allowed types: ${config.allowedTypes.join(', ')}`,
          415,
          ErrorCode.UNSUPPORTED_MEDIA_TYPE
        )
      )
    }
  }
}

export function createUpload(fileType: FileType): multer.Multer {
  const config = getFileConfig(fileType)
  const storage = createStorage(fileType)
  const fileFilter = createFileFilter(fileType)

  const upload = multer({
    storage,
    fileFilter,
    limits: {
      fileSize: config.maxSize,
    },
  })

  return wrapMulterWithContentValidation(upload, config.allowedTypes)
}

export interface UploadedFile {
  filename: string
  originalname: string
  path: string
  size: number
  mimetype: string
  url: string
}

export async function uploadFileToStorage(
  file: Express.Multer.File,
  fileType: FileType
): Promise<string> {
  const config = getFileConfig(fileType)
  const verified = assertValidUploadedFile(file, config.allowedTypes)
  if (file.buffer.length > config.maxSize) {
    throw new AppError('File size exceeds the allowed limit', 413, ErrorCode.PAYLOAD_TOO_LARGE)
  }
  const key = generateFileKey(fileType, file.originalname, verified.mime)
  return storageProvider.uploadFile(key, file.buffer, verified.mime)
}

interface AllowedStorageOrigin {
  origin: string
  prefix: string
}

function parseAllowedOrigin(
  rawUrl: string | undefined,
  appendUploads: boolean
): AllowedStorageOrigin | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null
  }
  try {
    const parsed = new URL(rawUrl)
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username ||
      parsed.password
    ) {
      return null
    }
    const basePath = parsed.pathname.replace(/\/+$/, '')
    const prefix = appendUploads ? `${basePath}/uploads/` : basePath ? `${basePath}/` : '/'
    return { origin: parsed.origin, prefix }
  } catch {
    return null
  }
}

function getAllowedStorageOrigins(): AllowedStorageOrigin[] {
  const origins: AllowedStorageOrigin[] = []
  const configuredBaseUrl =
    process.env.BASE_URL || (process.env.NODE_ENV === 'test' ? 'http://localhost:5000' : '')
  const baseOrigin = parseAllowedOrigin(configuredBaseUrl, true)
  if (baseOrigin) {
    origins.push(baseOrigin)
  }
  const s3PublicOrigin = parseAllowedOrigin(process.env.S3_PUBLIC_ENDPOINT, false)
  if (s3PublicOrigin) {
    origins.push(s3PublicOrigin)
  }
  const videoS3PublicOrigin = parseAllowedOrigin(process.env.VIDEO_S3_PUBLIC_ENDPOINT, false)
  if (videoS3PublicOrigin) {
    origins.push(videoS3PublicOrigin)
  }
  return origins
}

function matchAllowedOriginPrefix(origin: string, pathname: string): string | null {
  for (const allowed of getAllowedStorageOrigins()) {
    if (allowed.origin === origin && pathname.startsWith(allowed.prefix)) {
      return allowed.prefix
    }
  }
  return null
}

function hasUnsafePathSegments(value: string): boolean {
  if (!value || value.startsWith('/') || value.endsWith('/') || value.includes('//')) {
    return true
  }
  const segments = value.split('/')
  return segments.some(seg => seg === '' || seg === '.' || seg === '..')
}

function sanitizeUrlForLog(value: unknown): string {
  if (typeof value !== 'string') {
    return '[non-string]'
  }
  return value.split(/[?#]/, 1)[0].replace(CONTROL_CHAR_PATTERN, '').slice(0, 200)
}

function extractSafeStorageKey(fileUrl: string): string | null {
  if (typeof fileUrl !== 'string' || !fileUrl || fileUrl !== fileUrl.trim()) {
    return null
  }
  if (CONTROL_CHAR_PATTERN.test(fileUrl) || fileUrl.includes('\\')) {
    return null
  }

  let rawPath: string
  if (/^https?:\/\//i.test(fileUrl)) {
    const schemeMatch = /^https?:\/\/[^/?#\\]+([^?#]*)/i.exec(fileUrl)
    if (!schemeMatch) {
      return null
    }
    const unnormalizedPath = schemeMatch[1]
    if (
      ENCODED_TRAVERSAL_PATTERN.test(unnormalizedPath) ||
      unnormalizedPath.split('/').some(seg => seg === '.' || seg === '..')
    ) {
      return null
    }

    let parsed: URL
    try {
      parsed = new URL(fileUrl)
    } catch {
      return null
    }
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username ||
      parsed.password
    ) {
      return null
    }

    const matchedPrefix = matchAllowedOriginPrefix(parsed.origin, parsed.pathname)
    if (!matchedPrefix) {
      return null
    }
    rawPath = parsed.pathname.slice(matchedPrefix.length)
  } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(fileUrl)) {
    return null
  } else {
    if (fileUrl.includes('?') || fileUrl.includes('#')) {
      return null
    }
    if (fileUrl.startsWith('/uploads/')) {
      rawPath = fileUrl.slice('/uploads/'.length)
    } else if (fileUrl.startsWith('/')) {
      rawPath = fileUrl.slice(1)
    } else {
      rawPath = fileUrl
    }
  }

  if (ENCODED_TRAVERSAL_PATTERN.test(rawPath) || hasUnsafePathSegments(rawPath)) {
    return null
  }

  let decoded = rawPath
  let stabilized = false
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
    let nextDecoded: string
    try {
      nextDecoded = decodeURIComponent(decoded)
    } catch {
      return null
    }
    if (
      CONTROL_CHAR_PATTERN.test(nextDecoded) ||
      nextDecoded.includes('\\') ||
      ENCODED_TRAVERSAL_PATTERN.test(nextDecoded) ||
      nextDecoded !== nextDecoded.trim() ||
      hasUnsafePathSegments(nextDecoded)
    ) {
      return null
    }
    if (nextDecoded === decoded) {
      stabilized = true
      break
    }
    decoded = nextDecoded
  }

  if (!stabilized) {
    return null
  }

  return decoded
}

export async function deleteFile(fileUrl: string): Promise<boolean> {
  const safeLogUrl = sanitizeUrlForLog(fileUrl)
  try {
    const key = extractSafeStorageKey(fileUrl)
    if (!key) {
      logger.warn('[FileUpload] Rejected unsafe deleteFile target', { fileUrl: safeLogUrl })
      return false
    }

    return await storageProvider.deleteFile(key)
  } catch (error) {
    logger.error(
      '[FileUpload] Failed to delete file',
      error instanceof Error ? error : new Error(String(error)),
      { fileUrl: safeLogUrl }
    )
    return false
  }
}

export const uploadAvatar = createUpload(FileType.AVATAR).single('avatar')
export const uploadDocument = createUpload(FileType.DOCUMENT).single('document')
export const uploadTestAttachment = createUpload(FileType.TEST_ATTACHMENT).single('attachment')
export const uploadCourseThumbnail = createUpload(FileType.COURSE_THUMBNAIL).single('thumbnail')

export default {
  createUpload,
  uploadFileToStorage,
  deleteFile,
  verifyFileMagicBytes,
  getSafeExtensionForMime,
  assertValidUploadedFile,
  FileType,
}
