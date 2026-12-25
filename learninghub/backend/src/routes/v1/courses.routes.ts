import { prisma } from '../../prismaClient'
import { AppError } from '../../middleware/errorHandler'
import { Router, Request, Response } from 'express'
import { courseService } from '../../services/CourseService'
import { z } from 'zod'
import { authenticate, optionalAuth } from '../../middleware/authMiddleware'
import { redisCacheMiddleware } from '../../middleware/redisCacheMiddleware'
import { asyncHandler } from '../../utils/errorHandler'
import { sendSuccess, sendNotFound } from '../../utils/responseHelper'

function authenticatedUserId(req: Request) {
  const userId = req.user?.userId
  if (!userId) throw new AppError('Authentication required', 401)
  return userId
}

const router = Router()
router.use((_req, _res, next) => {
  _res.setHeader('Cache-Control', 'private, no-store')
  next()
})
const courseIdSchema = z.string().trim().min(1).max(150)

// GET /api/v1/courses (course listing)
router.get(
  '/',
  redisCacheMiddleware(300),
  asyncHandler(async (req: Request, res: Response) => {
    const results = await courseService.getCourses(req.query)
    sendSuccess(res, results.data, undefined, 200, results.meta)
  })
)

// GET /api/v1/courses/featured
router.get(
  '/featured',
  redisCacheMiddleware(600),
  asyncHandler(async (_req: Request, res: Response) => {
    const results = await courseService.getCourses({ limit: 6 })
    sendSuccess(res, results.data, undefined, 200, results.meta)
  })
)

// GET /api/v1/courses/trending
router.get(
  '/trending',
  redisCacheMiddleware(600),
  asyncHandler(async (_req: Request, res: Response) => {
    const results = await courseService.getCourses({ limit: 6 })
    sendSuccess(res, results.data, undefined, 200, results.meta)
  })
)

// GET /api/v1/courses/categories (must come before /:id)
router.get(
  '/categories',
  redisCacheMiddleware(3600),
  asyncHandler(async (_req: Request, res: Response) => {
    const categories = [
      'Algorithms',
      'Data Structures',
      'System Design',
      'Operating Systems',
      'Computer Networks',
      'Cloud Architecture',
      'Database Systems',
      'Machine Learning',
      'Competitive Programming',
    ]
    sendSuccess(res, categories)
  })
)

// GET /api/v1/courses/enrolled
router.get(
  '/enrolled',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const list = await courseService.enrolled(authenticatedUserId(req))
    sendSuccess(res, list, undefined, 200, { count: list.length })
  })
)

router.post(
  ['/enroll', '/:id/enroll'],
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const id = courseIdSchema.parse(req.params.id ?? req.body?.courseId ?? req.body?.course_id)
    const result = await courseService.enroll(authenticatedUserId(req), id)
    sendSuccess(res, result, result.message)
  })
)

// GET /api/v1/courses/:id/reviews
router.get(
  '/:id/reviews',
  asyncHandler(async (req: Request, res: Response) => {
    const id = courseIdSchema.parse(req.params.id)
    const reviews = await courseService.getCourseReviews(id, req.query)
    sendSuccess(res, reviews.data, undefined, 200, reviews.meta)
  })
)

// POST /api/v1/courses/:id/rate
router.post(
  '/:id/rate',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const userId = authenticatedUserId(req)
    const testId = courseIdSchema.parse(req.params.id)
    const { rating } = z.object({ rating: z.number().int().min(1).max(5) }).parse(req.body)
    const enrolled = await prisma.enrollment.findFirst({
      where: { userId, courseId: testId, status: 'ACTIVE' },
      select: { id: true },
    })
    if (!enrolled) throw new AppError('Enroll before rating a set', 403)
    if (!(await courseService.getCourse(testId))) return sendNotFound(res, 'Course not found')
    const saved = await prisma.practiceRating.upsert({
      where: { userId_testId: { userId, testId } },
      update: { rating },
      create: { userId, testId, rating },
      select: { rating: true },
    })
    sendSuccess(res, saved, 'Rating recorded')
  })
)

// GET /api/v1/courses/:id/progress
router.get(
  '/:id/progress',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const id = courseIdSchema.parse(req.params.id)
    const progress = await courseService.getProgress(authenticatedUserId(req), id)
    sendSuccess(res, progress)
  })
)

// POST /api/v1/courses/:id/progress
router.post(
  '/:id/progress',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const id = courseIdSchema.parse(req.params.id)
    const result = await courseService.updateProgress(
      authenticatedUserId(req),
      id,
      z.number().min(0).max(100).parse(req.body?.progress)
    )
    sendSuccess(res, result, 'Progress updated')
  })
)

// Reading progress is private and independent of assessed scores and certificates.
async function lessons(courseId: string) {
  const course = await prisma.test.findFirst({
    where: { id: courseId, isPublished: true, deletedAt: null },
    select: { title: true },
  })
  if (!course) throw new AppError('Course not found', 404)
  const items = await prisma.studyItem.findMany({
    where: {
      practiceId: courseId,
      kind: 'lesson',
      archived: false,
      publishedAt: { lte: new Date() },
    },
    select: { id: true, title: true, summary: true, detail: true },
    take: 100,
    orderBy: { id: 'asc' },
  })
  const rows = items.map((item, index) => ({
    id: item.id,
    title: item.title,
    description: item.summary,
    content: item.detail,
    transcript: item.detail,
    order: index + 1,
    is_free: true,
    url: `/library?lesson=${encodeURIComponent(item.id)}`,
  }))
  return { title: course.title, rows }
}

router.get(
  '/:id/lessons',
  asyncHandler(async (req: Request, res: Response) => {
    const id = courseIdSchema.parse(req.params.id)
    const { title, rows } = await lessons(id)
    sendSuccess(res, rows.length ? [{ id, title, order: 1, lessons: rows }] : [])
  })
)

router.post(
  '/:id/bookmark',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const courseId = courseIdSchema.parse(req.params.id)
    const { rows } = await lessons(courseId)
    const itemId = rows[0]?.id
    if (!itemId) throw new AppError('There is no published lesson to bookmark', 404)
    const userId = authenticatedUserId(req)
    await prisma.studySave.upsert({
      where: { userId_itemId: { userId, itemId } },
      create: { userId, itemId },
      update: { itemId },
    })
    sendSuccess(res, { courseId, bookmarked: true })
  })
)

const lessonRoute = '/:id/lessons/:lessonId'
router.get(
  [lessonRoute, `${lessonRoute}/next`, `${lessonRoute}/previous`],
  asyncHandler(async (req: Request, res: Response) => {
    const { rows } = await lessons(courseIdSchema.parse(req.params.id))
    const itemId = courseIdSchema.parse(req.params.lessonId)
    const index = rows.findIndex(row => row.id === itemId)
    if (index < 0) return sendNotFound(res, 'Lesson not found')
    const offset = req.path.split('/').filter(Boolean)[3]
    sendSuccess(res, rows[index + (offset === 'next' ? 1 : offset === 'previous' ? -1 : 0)] ?? null)
  })
)

const personalLesson = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store')
  const { rows } = await lessons(courseIdSchema.parse(req.params.id))
  const itemId = courseIdSchema.parse(req.params.lessonId)
  if (!rows.some(row => row.id === itemId)) return sendNotFound(res, 'Lesson not found')
  const userId = authenticatedUserId(req)
  const where = { userId_itemId: { userId, itemId } }
  const action = req.path.split('/').filter(Boolean)[3]
  const reading = req.method === 'GET'
  if (action === 'notes') {
    const notes = reading ? '' : z.string().max(10000).parse(req.body?.notes)
    const select = { notes: true, updatedAt: true, progress: true }
    const row = reading
      ? await prisma.lessonState.findUnique({ where, select })
      : await prisma.lessonState.upsert({
          where,
          select,
          create: { userId, itemId, notes },
          update: { notes },
        })
    // Both fields belong to the same private row. The reader needs only one GET.
    return sendSuccess(res, {
      notes: row?.notes ?? '',
      updated_at: row?.updatedAt ?? null,
      completed: row?.progress === 100,
    })
  }
  const progress = reading
    ? 0
    : action === 'complete'
      ? 100
      : z
          .number()
          .int()
          .min(0)
          .max(100)
          .parse(req.body?.progress_percent ?? req.body?.progress)
  const select = { progress: true }
  const row = reading
    ? await prisma.lessonState.findUnique({ where, select })
    : await prisma.lessonState.upsert({
        where,
        select,
        create: { userId, itemId, progress },
        update: { progress },
      })
  sendSuccess(res, { progress_percent: row?.progress ?? 0, completed: row?.progress === 100 })
})
const savedFields = [`${lessonRoute}/notes`, `${lessonRoute}/progress`]
router.get(savedFields, authenticate, personalLesson)
router.put(savedFields, authenticate, personalLesson)
router.post([...savedFields, `${lessonRoute}/complete`], authenticate, personalLesson)

router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const course = await courseService.getCourse(
      courseIdSchema.parse(req.params.id),
      req.user?.userId
    )
    if (!course) return sendNotFound(res, 'Course not found')
    sendSuccess(res, course)
  })
)

export default router
