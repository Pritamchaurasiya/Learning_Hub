import multer from 'multer'

const fileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  // Accept images and PDF document types only
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']

  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true)
  } else {
    cb(new Error('Invalid file type. Only JPG, PNG, WEBP, GIF, and PDF are allowed.'))
  }
}

/**
 * Shared multer middleware using memoryStorage so `req.file.buffer` is always
 * populated for `uploadFileToStorage()` (S3/R2 or LocalDisk storage providers).
 * Prefer `createUpload(FileType.*)` from `FileUploadService` for per-type limits.
 */
export const mediaService = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
})
