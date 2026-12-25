import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { register } from '../utils/metrics'
import { authenticate, authorizeAdmin } from '../middleware/authMiddleware'

const router = Router()

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB)
}

router.get('/metrics', async (req: Request, res: Response) => {
  const metricsKey = process.env.METRICS_AUTH_KEY
  const rawHeader = req.headers['x-metrics-key']
  const headerKey = typeof rawHeader === 'string' ? rawHeader : undefined
  if (metricsKey && headerKey && safeEquals(headerKey, metricsKey)) {
    res.setHeader('Content-Type', register.contentType)
    const metrics = await register.metrics()
    return res.send(metrics)
  }

  return authenticate(req, res, () => {
    authorizeAdmin(req, res, async () => {
      res.setHeader('Content-Type', register.contentType)
      const metrics = await register.metrics()
      res.send(metrics)
    })
  })
})

export default router
