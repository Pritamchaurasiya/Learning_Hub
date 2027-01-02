import { Router } from 'express'
import { authenticate, authorizeAdmin, optionalAuth } from '../../middleware/authMiddleware'
import { validate } from '../../middleware/validationMiddleware'
import { createRateLimiter, mfaLimiter } from '../../middleware/rateLimiter'
import { requestSigning } from '../../middleware/requestSigning'
import {
  getDashboardStats,
  getUsers,
  getUserById,
  updateUserRole,
  deleteUser,
  getAnalytics,
  getUserAnalytics,
  getDauAnalytics,
  getAuditLogs,
  getSecurityEvents,
  getJobQueueHealth,
  triggerDataExport,
  getAdminCourses,
  createAdminCourse,
  updateAdminCourse,
  deleteAdminCourse,
  getCourseAnalytics,
  generateAICourse,
} from '../../controllers/adminController'
import { getExperimentResults } from '../../controllers/abTestingController'
import {
  adminLogin,
  adminRegister,
  verifyMfa,
  setupAdminMfa,
  disableAdminMfa,
} from '../../controllers/adminAuthController'
import {
  adminLoginSchema,
  adminRegisterSchema,
  verifyMfaSchema,
  adminUpdateRoleSchema,
  adminAnalyticsQuerySchema,
  adminAuditLogQuerySchema,
  adminDauQuerySchema,
  adminSecurityEventsSchema,
} from '../../validations/schemas'
import { validateUUIDParam } from '../../middleware/validationMiddleware'

const router = Router()

// Admin auth rate limiting (stricter than general auth)
const adminAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'admin-auth',
  message: 'Too many admin authentication attempts. Please try again later.',
})

// Auth routes (no admin auth required for initial admin registration)
router.post('/auth/login', adminAuthLimiter, validate(adminLoginSchema), adminLogin)
router.post('/auth/setup-mfa', authenticate, authorizeAdmin, setupAdminMfa)
router.post('/auth/disable-mfa', authenticate, authorizeAdmin, mfaLimiter, disableAdminMfa)
router.post('/auth/verify-mfa', mfaLimiter, optionalAuth, validate(verifyMfaSchema), verifyMfa)
router.post(
  '/auth/register/initial',
  adminAuthLimiter,
  validate(adminRegisterSchema),
  adminRegister
)
router.post(
  '/auth/register',
  authenticate,
  authorizeAdmin,
  validate(adminRegisterSchema),
  adminRegister
)

// Dashboard and user management
router.get('/dashboard', authenticate, authorizeAdmin, getDashboardStats)
router.get('/users', authenticate, authorizeAdmin, getUsers)
router.get('/users/:id', authenticate, authorizeAdmin, validateUUIDParam('id'), getUserById)
router.put(
  '/users/:id/role',
  authenticate,
  authorizeAdmin,
  requestSigning,
  validateUUIDParam('id'),
  validate(adminUpdateRoleSchema),
  updateUserRole
)
router.delete(
  '/users/:id',
  authenticate,
  authorizeAdmin,
  requestSigning,
  validateUUIDParam('id'),
  deleteUser
)
router.get(
  '/analytics',
  authenticate,
  authorizeAdmin,
  validate(adminAnalyticsQuerySchema),
  getAnalytics
)
router.get('/analytics/users', authenticate, authorizeAdmin, getUserAnalytics)

router.get(
  '/analytics/dau',
  authenticate,
  authorizeAdmin,
  validate(adminDauQuerySchema),
  getDauAnalytics
)
router.get(
  '/audit-logs',
  authenticate,
  authorizeAdmin,
  validate(adminAuditLogQuerySchema),
  getAuditLogs
)
router.get(
  '/security',
  authenticate,
  authorizeAdmin,
  validate(adminSecurityEventsSchema),
  getSecurityEvents
)

// System & Data Management
router.get('/system/queues', authenticate, authorizeAdmin, getJobQueueHealth)
router.post(
  '/users/:id/export',
  authenticate,
  authorizeAdmin,
  requestSigning,
  validateUUIDParam('id'),
  triggerDataExport
)

// Course Management (Admin Console)
router.get('/courses', authenticate, authorizeAdmin, getAdminCourses)
router.post('/courses', authenticate, authorizeAdmin, createAdminCourse)
router.put('/courses/:id', authenticate, authorizeAdmin, validateUUIDParam('id'), updateAdminCourse)
router.delete(
  '/courses/:id',
  authenticate,
  authorizeAdmin,
  validateUUIDParam('id'),
  deleteAdminCourse
)
router.get('/analytics/courses', authenticate, authorizeAdmin, getCourseAnalytics)

// AI Course Generator Lab
router.post('/ai/generate-course', authenticate, authorizeAdmin, generateAICourse)

// A/B Testing Admin Results
router.get('/ab-testing/results/:id', authenticate, authorizeAdmin, getExperimentResults)

export default router
