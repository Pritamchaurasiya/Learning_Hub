import { Router } from 'express'
import { LtiController } from '../../controllers/ltiController'
import { authenticate, authorizeAdmin } from '../../middleware/authMiddleware'

const router = Router()

// OIDC Third-Party Login Initiation (GET and POST supported)
router.get('/login', LtiController.initiateLogin)
router.post('/login', LtiController.initiateLogin)

// LTI 1.3 Resource Link Launch (fails closed without verified id_token signature)
router.post('/launch', LtiController.launch)

// Public JWKS for LMS signature verification
router.get('/jwks', LtiController.getJwks)

// Assignment and Grade Services (AGS) Grade Passback (admin/service only)
router.post('/grades/passback', authenticate, authorizeAdmin, LtiController.passbackGrade)

// Multi-Tenant Institution Management (admin only)
router.get('/institutions', authenticate, authorizeAdmin, LtiController.getInstitutions)
router.post('/institutions', authenticate, authorizeAdmin, LtiController.registerInstitution)
router.get(
  '/institutions/:id/analytics',
  authenticate,
  authorizeAdmin,
  LtiController.getInstitutionAnalytics
)

// Testing / Demo Launch Simulator (admin only; disabled in production)
router.post('/simulate-launch', authenticate, authorizeAdmin, LtiController.simulateLaunch)

export default router
