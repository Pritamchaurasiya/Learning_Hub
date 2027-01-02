import { Router } from 'express'
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { optionalAuth, authenticate, authorize } from '../../middleware/authMiddleware'
import { createUpload, FileType } from '../../services/FileUploadService'
import { uploadAvatar, uploadGenericMedia } from '../../controllers/mediaController'
import { streamMediaAsset } from '../../controllers/videoStreamController'
import { createRateLimiter } from '../../middleware/rateLimiter'

const router = Router()

const uploadRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'media-upload',
  message: 'Too many upload requests. Please try again later.',
})

const streamRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 1200,
  keyPrefix: 'media-stream',
  message: 'Too many media stream requests. Please try again later.',
})

// Video / caption streaming (HTTP Range 206; fail-closed manifest authz)
router.get('/stream/:assetId', optionalAuth, streamRateLimit, streamMediaAsset)

router.use(authenticate)
router.use(uploadRateLimit)

// User avatar upload (memoryStorage, 2MB cap, image MIME allowlist)
router.post('/avatar', createUpload(FileType.AVATAR).single('file'), uploadAvatar)

// Generic media upload (memoryStorage, 10MB cap, document MIME allowlist)
router.post('/generic', createUpload(FileType.DOCUMENT).single('file'), uploadGenericMedia)

export default router
