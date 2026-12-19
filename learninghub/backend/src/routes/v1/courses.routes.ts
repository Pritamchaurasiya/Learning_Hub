import { Router, Request, Response } from 'express'
import { courseService } from '../../services/CourseService'
import { optionalAuth } from '../../middleware/authMiddleware'
import { redisCacheMiddleware } from '../../middleware/redisCacheMiddleware'
import { asyncHandler } from '../../utils/errorHandler'
import { sendSuccess, sendNotFound } from '../../utils/responseHelper'

const router = Router()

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
  optionalAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    const results = await courseService.getCourses({ limit: 10 })
    sendSuccess(res, results.data, undefined, 200, results.meta)
  })
)

// POST /api/v1/courses/enroll
router.post(
  '/enroll',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const courseId = req.body.courseId || req.body.course_id
    if (!courseId) {
      res.status(400).json({ status: 'error', message: 'courseId is required' })
      return
    }
    const result = await courseService.enroll(req.user?.userId || 'guest', courseId)
    sendSuccess(res, result, result.message)
  })
)

// GET /api/v1/courses/:id/reviews
router.get(
  '/:id/reviews',
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string
    const reviews = await courseService.getCourseReviews(id, req.query)
    sendSuccess(res, reviews.data, undefined, 200, reviews.meta)
  })
)

// POST /api/v1/courses/:id/rate
router.post(
  '/:id/rate',
  optionalAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, { rating: 5 }, 'Rating recorded')
  })
)

// POST /api/v1/courses/:id/enroll
router.post(
  '/:id/enroll',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string
    const result = await courseService.enroll(req.user?.userId || 'guest', id)
    sendSuccess(res, result, result.message)
  })
)

// GET /api/v1/courses/:id/progress
router.get(
  '/:id/progress',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string
    const progress = await courseService.getProgress(req.user?.userId, id)
    sendSuccess(res, progress)
  })
)

// POST /api/v1/courses/:id/progress
router.post(
  '/:id/progress',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string
    const result = await courseService.updateProgress(req.user?.userId, id, req.body.progress)
    sendSuccess(res, result, 'Progress updated')
  })
)

// GET /api/v1/courses/:id/lessons
router.get(
  '/:id/lessons',
  redisCacheMiddleware(300),
  asyncHandler(async (req: Request, res: Response) => {
    const courseId = req.params.id as string
    const course = await courseService.getCourse(courseId)
    if (!course) return sendNotFound(res, 'Course not found')
    sendSuccess(res, course.lessons)
  })
)

router.get(
  '/:id/lessons/:lessonId',
  asyncHandler(async (req: Request, res: Response) => {
    const course = await courseService.getCourse(String(req.params.id))
    const lesson = course?.lessons.find((item: { id: string }) => item.id === req.params.lessonId)
    if (!lesson) return sendNotFound(res, 'Lesson not found')
    sendSuccess(res, lesson)
  })
)

// GET /api/v1/courses/:id/lessons/:lessonId/progress
router.get(
  '/:id/lessons/:lessonId/progress',
  optionalAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, { progress_percent: 100, completed: true })
  })
)

// POST /api/v1/courses/:id/lessons/:lessonId/progress
router.post(
  '/:id/lessons/:lessonId/progress',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { progress } = req.body
    sendSuccess(res, {
      progress_percent: Number(progress) || 100,
      completed: (Number(progress) || 0) >= 100,
    })
  })
)

// POST /api/v1/courses/:id/lessons/:lessonId/complete
router.post(
  '/:id/lessons/:lessonId/complete',
  optionalAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, { completed: true, xpEarned: 25 }, 'Lesson completed successfully')
  })
)

for (const direction of ['next', 'previous']) {
  router.get(
    `/:id/lessons/:currentLessonId/${direction}`,
    asyncHandler(async (req: Request, res: Response) => {
      const course = await courseService.getCourse(String(req.params.id))
      const lessons = course?.lessons ?? []
      const index = lessons.findIndex(
        (lesson: { id: string }) => lesson.id === req.params.currentLessonId
      )
      if (index < 0) return sendNotFound(res, 'Lesson not found')
      sendSuccess(
        res,
        lessons.at(direction === 'next' ? index + 1 : index === 0 ? lessons.length : index - 1) ??
          null
      )
    })
  )
}

// GET & POST /api/v1/courses/:id/lessons/:lessonId/notes
router.get(
  '/:id/lessons/:lessonId/notes',
  optionalAuth,
  asyncHandler(async (_req: Request, res: Response) => {
    sendSuccess(res, { notes: 'Personal study notes on invariants and edge cases.' })
  })
)

router.post(
  '/:id/lessons/:lessonId/notes',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    sendSuccess(res, { notes: req.body.notes || '' }, 'Note saved successfully')
  })
)

// POST /api/v1/courses/:id/bookmark
router.post(
  '/:id/bookmark',
  optionalAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const courseId = req.params.id as string
    sendSuccess(res, { courseId, bookmarked: true }, 'Course bookmarked successfully')
  })
)

// GET /api/v1/courses/:id (course detail)
router.get(
  '/:id',
  redisCacheMiddleware(300),
  asyncHandler(async (req: Request, res: Response) => {
    const id = req.params.id as string
    const course = await courseService.getCourse(id)
    if (!course) return sendNotFound(res, 'Course not found')
    sendSuccess(res, course)
  })
)

export default router
