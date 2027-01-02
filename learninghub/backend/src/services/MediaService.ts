import multer from 'multer'
import { AppError, ErrorCode } from '../middleware/errorHandler'
import { wrapMulterWithContentValidation } from './FileUploadService'

const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]

const fileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  // Accept images and PDF document types only
  const claimedMime = typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : ''

  if (ALLOWED_MEDIA_MIME_TYPES.includes(claimedMime)) {
    cb(null, true)
  } else {
    cb(
      new AppError(
        'Invalid file type. Only JPG, PNG, WEBP, GIF, and PDF are allowed.',
        415,
        ErrorCode.UNSUPPORTED_MEDIA_TYPE
      )
    )
  }
}

/**
 * Shared multer middleware using memoryStorage so `req.file.buffer` is always
 * populated for `uploadFileToStorage()` (S3/R2 or LocalDisk storage providers).
 * Prefer `createUpload(FileType.*)` from `FileUploadService` for per-type limits.
 */
export const mediaService = wrapMulterWithContentValidation(
  multer({
    storage: multer.memoryStorage(),
    fileFilter,
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB limit
    },
  }),
  ALLOWED_MEDIA_MIME_TYPES
)
