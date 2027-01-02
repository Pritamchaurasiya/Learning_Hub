import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../../middleware/authMiddleware'
import { validate } from '../../middleware/validationMiddleware'
import { strictLimiter, mfaLimiter } from '../../middleware/rateLimiter'
import {
  register,
  login,
  googleConfig,
  googleLogin,
  firebaseLogin,
  linkGoogle,
  demoLogin,
  refresh,
  logout,
  me,
  updateProfile,
  changePassword,
  uploadAvatar,
  deleteAccount,
  sendVerificationEmail,
  verifyEmail,
  createRecoveryKey,
  forgotPassword,
  resetPassword,
  exportUserData,
  getPreferences,
  updatePreferences,
  setupMfa,
  verifyAndEnableMfa,
  disableMfa,
  verifyMfaLogin,
  listSessions,
  revokeSession,
} from '../../controllers/authController'
import {
  registerSchema,
  loginSchema,
  refreshSchema,
  updateProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  verifyMfaEnableSchema,
  disableMfaSchema,
  verifyStudentMfaLoginSchema,
} from '../../validations/schemas'
import { createUpload, FileType } from '../../services/FileUploadService'

import {
  passkeyStatus,
  registrationStart,
  registrationFinish,
  enrollOptions,
  enrollPasskey,
  removePasskey,
  loginOptions,
  passkeyLogin,
} from '../../controllers/passkeyController'

import {
  providers,
  connections,
  startSocial,
  finishSocial,
  socialRegister,
  removeSocial,
} from '../../controllers/socialController'

const router = Router()
const avatarUpload = createUpload(FileType.AVATAR)

router.use('/social', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.get('/social/providers', providers)
router.get('/social/connections', authenticate, connections)
router.post('/social/start', strictLimiter, startSocial(false))
router.post('/social/login', strictLimiter, finishSocial(false))
router.post(
  '/social/register',
  strictLimiter,
  validate(
    registerSchema.extend({
      body: registerSchema.shape.body.extend({ provider: z.enum(['google', 'github']) }),
    })
  ),
  socialRegister
)
router.post('/social/connect/start', authenticate, strictLimiter, startSocial(true))
router.post('/social/connect/finish', authenticate, strictLimiter, finishSocial(true))
router.post('/social/remove', authenticate, strictLimiter, removeSocial)

router.use('/passkeys', (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.get('/passkeys', authenticate, passkeyStatus)
router.post('/passkeys/enroll/options', authenticate, strictLimiter, enrollOptions)
router.post('/passkeys/enroll', authenticate, strictLimiter, enrollPasskey)
router.post('/passkeys/remove', authenticate, strictLimiter, removePasskey)
router.post(
  '/passkeys/register/options',
  strictLimiter,
  validate(z.object({ body: registerSchema.shape.body.pick({ email: true }) })),
  registrationStart
)
router.post(
  '/passkeys/register',
  strictLimiter,
  validate(
    z.object({
      body: registerSchema.shape.body.extend({
        userId: z.string().uuid(),
        credential: z.object({ id: z.string().min(1).max(2048) }).passthrough(),
      }),
    })
  ),
  registrationFinish
)
router.post('/passkeys/login/options', loginOptions)
router.post('/passkeys/login', strictLimiter, passkeyLogin)

const firebaseGoogleSchema = z.object({
  body: z.object({
    idToken: z.string().min(1, 'ID token is required').max(16384),
  }),
})

router.post('/register', strictLimiter, validate(registerSchema), register)
router.post('/login', strictLimiter, validate(loginSchema), login)
router.get('/firebase/config', googleConfig)
router.post('/firebase/google', strictLimiter, validate(firebaseGoogleSchema), googleLogin)
router.post('/firebase/login', strictLimiter, validate(firebaseGoogleSchema), firebaseLogin)
router.post(
  '/firebase/link',
  authenticate,
  strictLimiter,
  validate(firebaseGoogleSchema),
  linkGoogle
)
router.post('/demo-login', strictLimiter, demoLogin)
router.post('/logout', authenticate, logout)
router.post('/refresh', strictLimiter, validate(refreshSchema), refresh)
router.get('/me', authenticate, me)
router.put('/profile', authenticate, validate(updateProfileSchema), updateProfile)
router.post(
  '/change-password',
  strictLimiter,
  authenticate,
  validate(changePasswordSchema),
  changePassword
)
router.post('/avatar', authenticate, avatarUpload.single('file'), uploadAvatar)
router.delete('/delete-account', authenticate, deleteAccount)
router.post('/send-verification', authenticate, sendVerificationEmail)
router.get('/verify-email/:token', verifyEmail)
router.post('/verify-email', strictLimiter, verifyEmail)
router.post('/recovery-key', strictLimiter, authenticate, createRecoveryKey)
router.post('/forgot-password', strictLimiter, validate(forgotPasswordSchema), forgotPassword)
router.post('/reset-password', strictLimiter, validate(resetPasswordSchema), resetPassword)
router.get('/export-data', authenticate, strictLimiter, exportUserData)

router.get('/preferences', authenticate, getPreferences)
router.put('/preferences', authenticate, updatePreferences)

// Session management
router.get('/sessions', authenticate, listSessions)
router.delete('/sessions/:id', authenticate, revokeSession)

// MFA routes
router.post('/mfa/setup', authenticate, setupMfa)
router.post(
  '/mfa/verify-enable',
  authenticate,
  mfaLimiter,
  validate(verifyMfaEnableSchema),
  verifyAndEnableMfa
)
router.post('/mfa/disable', authenticate, mfaLimiter, validate(disableMfaSchema), disableMfa)
router.post('/mfa/verify-login', mfaLimiter, validate(verifyStudentMfaLoginSchema), verifyMfaLogin)

export default router
