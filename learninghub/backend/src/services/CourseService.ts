import { prisma } from '../prismaClient'

import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { AppError } from '../middleware/errorHandler'

const query = z.object({
  page: z.coerce.number().int().positive().max(100000).default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
  q: z.string().trim().max(200).optional(),
  search: z.string().trim().max(200).optional(),
  difficulty: z
    .string()
    .toLowerCase()
    .pipe(z.enum(['all', 'easy', 'medium', 'hard', 'mixed', 'adaptive', 'expert']))
    .optional(),
  phase: z.enum(['all', 'beginner', 'intermediate', 'advanced', 'expert']).optional(),
  duration: z.enum(['all', 'short', 'medium', 'long']).optional(),
  sort: z.enum(['relevance', 'name', 'time-asc', 'time-desc']).optional(),
  category: z.string().max(100).optional(),
  examId: z.string().max(150).optional(),
  includeGeneral: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
})
const levels = {
  easy: 'EASY',
  medium: 'MEDIUM',
  hard: 'HARD',
  mixed: 'MIXED',
  adaptive: 'ADAPTIVE',
  expert: 'HARD',
} as const
const phases = {
  beginner: 'EASY',
  intermediate: 'MEDIUM',
  advanced: 'HARD',
  expert: 'HARD',
} as const

// Only coalesce concurrent reads of the same public page within this process.
// The route middleware owns the TTL. No account data or settled promises are kept.
const pendingPages = new Map<string, ReturnType<typeof readCoursePage>>()

async function readCoursePage(params: z.infer<typeof query>) {
  const { page, limit } = params
  const skip = (page - 1) * limit
  const search = params.search || params.q
  const where: Prisma.TestWhereInput = { isPublished: true, deletedAt: null }
  if (search) {
    where.AND = [...new Set(search.toLowerCase().split(/\s+/))].slice(0, 8).map(word => {
      const match = {
        contains: word.replace(/[\\%_]/g, char => `\\${char}`),
        mode: 'insensitive' as const,
      }
      return {
        OR: [
          { title: match },
          { description: match },
          { exam: { name: match } },
          { exam: { slug: match } },
        ],
      }
    })
  }
  if (params.examId) {
    if (params.includeGeneral === true || params.includeGeneral === 'true') {
      where.OR = [{ examId: params.examId }, { examId: null }]
    } else {
      where.examId = params.examId
    }
  } else if (params.category && params.category !== 'All') {
    where.exam = { name: { contains: params.category, mode: 'insensitive' } }
  }
  if (params.difficulty && params.difficulty !== 'all') {
    where.difficulty = levels[params.difficulty]
  }
  if (params.phase && params.phase !== 'all') where.AND = { difficulty: phases[params.phase] }
  if (params.duration === 'short') where.timeLimit = { lt: 15 }
  if (params.duration === 'medium') where.timeLimit = { gte: 15, lte: 45 }
  if (params.duration === 'long') where.timeLimit = { gt: 45 }
  const order: Prisma.TestOrderByWithRelationInput =
    params.sort === 'name'
      ? { title: 'asc' }
      : params.sort === 'time-asc'
        ? { timeLimit: 'asc' }
        : params.sort === 'time-desc'
          ? { timeLimit: 'desc' }
          : { createdAt: 'desc' }
  const [tests, total] = await Promise.all([
    prisma.test.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        timeLimit: true,
        passingScore: true,
        totalMarks: true,
        createdAt: true,
        examId: true,
        exam: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      take: limit,
      skip,
      orderBy: [order, { id: 'asc' }],
    }),
    prisma.test.count({ where }),
  ])

  const pages = Math.ceil(total / limit)

  const result = {
    data: tests.map(t => ({
      id: t.id,
      title: t.title,
      description: t.description ?? '',
      difficulty: t.difficulty,
      timeLimit: t.timeLimit,
      duration: `${t.timeLimit} min`,
      passingScore: t.passingScore,
      totalMarks: t.totalMarks,
      createdAt: t.createdAt,
      examId: t.examId,
      examName: t.exam?.name ?? 'General',
      examSlug: t.exam?.slug ?? 'general',
    })),
    meta: { total, page, limit, pages, hasNext: page < pages, hasPrev: page > 1 },
  }

  return result
}

export const courseService = {
  async getCourses(input: Record<string, unknown>) {
    // Parsing first gives a stable property order, default page/limit and bounded keys.
    const params = query.parse(input)
    const key = JSON.stringify(params)
    const pending = pendingPages.get(key)
    if (pending) return pending

    const page = readCoursePage(params)
    pendingPages.set(key, page)
    try {
      return await page
    } finally {
      pendingPages.delete(key)
    }
  },

  async getCourse(id: string, userId?: string) {
    const test = await prisma.test.findFirst({
      where: { id, isPublished: true, deletedAt: null },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        timeLimit: true,
        passingScore: true,
        totalMarks: true,
        negativeMarks: true,
        isPublished: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { questions: true } },
        practiceRatings: userId ? { where: { userId }, select: { rating: true } } : false,
      },
    })
    if (!test) return null
    const [lesson, enrollment] = await Promise.all([
      prisma.studyItem.findFirst({
        where: {
          practiceId: id,
          kind: 'lesson',
          archived: false,
          publishedAt: { lte: new Date() },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
      userId
        ? prisma.enrollment.findUnique({
            where: { userId_courseId: { userId, courseId: id } },
            select: { status: true },
          })
        : null,
    ])
    const { _count, practiceRatings, ...item } = test
    return {
      ...item,
      is_enrolled: enrollment?.status === 'ACTIVE',
      practice: {
        id,
        questionCount: _count.questions,
        myRating: practiceRatings?.[0]?.rating ?? null,
        lessonId: lesson?.id ?? null,
        timeLimit: item.timeLimit,
        passingScore: item.passingScore,
      },
    }
  },

  async enrolled(userId: string) {
    const rows = await prisma.enrollment.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { courseId: true },
      orderBy: { enrolledAt: 'desc' },
      take: 100,
    })
    const tests = await prisma.test.findMany({
      where: { id: { in: rows.map(row => row.courseId) }, isPublished: true, deletedAt: null },
      select: {
        id: true,
        title: true,
        description: true,
        difficulty: true,
        timeLimit: true,
        examId: true,
      },
    })
    const items = new Map(tests.map(t => [t.id, t]))
    return rows.flatMap(({ courseId }) => {
      const item = items.get(courseId)
      return item ? [{ ...item, is_enrolled: true }] : []
    })
  },

  async getCourseReviews(courseId: string, input: Record<string, unknown>) {
    const { page, limit } = query.parse(input)
    const where = { testId: courseId, test: { isPublished: true, deletedAt: null } }
    const [rows, total] = await Promise.all([
      prisma.practiceRating.findMany({
        where,
        select: { id: true, rating: true, updatedAt: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.practiceRating.count({ where }),
    ])
    return {
      data: rows.map(row => ({
        id: row.id,
        rating: row.rating,
        created_at: row.updatedAt.toISOString(),
        user: { id: null, display_name: 'Anonymous', avatar: null },
        review: '',
      })),
      meta: { total, page, pages: Math.ceil(total / limit) },
    }
  },

  async enroll(userId: string | undefined, courseId: string) {
    if (!userId) {
      throw new Error('Authentication required')
    }

    // Check if test exists and is published
    const test = await prisma.test.findFirst({
      where: { id: courseId, isPublished: true, deletedAt: null },
      select: { id: true, title: true, isPublished: true },
    })
    if (!test) {
      throw new AppError('Course not found or not available', 404)
    }

    // Keep the latest attempt number separate from the saved enrollment.
    const existingAttempt = await prisma.testResult.findFirst({
      where: { userId, testId: courseId },
      select: { id: true, status: true, attemptNumber: true },
      orderBy: { attemptNumber: 'desc' },
    })

    // Do not alter a revoked, completed or paid enrollment on retry.
    const enrollment = await prisma.enrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      create: { userId, courseId, source: 'PRACTICE' },
      update: { courseId },
      select: { id: true, status: true },
    })
    if (enrollment.status !== 'ACTIVE') throw new AppError('Enrollment unavailable', 409)
    return {
      enrollment_id: enrollment.id,
      status: 'enrolled',
      message: existingAttempt ? 'Already enrolled' : 'Access granted',
      course_id: courseId,
      course_title: test.title,
      attempt_number: existingAttempt?.attemptNumber ?? 0,
    }
  },

  async getProgress(userId: string | undefined, courseId: string) {
    if (!userId) {
      return { progress_percent: 0, completed_lessons: 0, total_lessons: 0 }
    }

    const result = await prisma.testResult.findFirst({
      where: { userId, testId: courseId },
      select: { score: true, passed: true, completedAt: true, status: true },
      orderBy: { startedAt: 'desc' },
    })

    if (!result) {
      return {
        progress_percent: 0,
        completed_lessons: 0,
        total_lessons: 0,
        server_computed: true,
      }
    }

    // Server-computed progress based on actual test result state
    // Cannot claim 100% without passing; cannot claim > score
    let progressPercent = 0
    let completedLessons = 0
    const totalLessons = 1 // single test/course in this simplified model

    if (result.passed) {
      progressPercent = 100
      completedLessons = 1
    } else if (result.completedAt) {
      // Attempted but didn't pass: progress reflects score
      progressPercent = Math.min(99, Math.max(0, result.score ?? 0))
      completedLessons = 0
    } else if (result.status === 'IN_PROGRESS') {
      // In progress: low percentage to show "started but not finished"
      progressPercent = 10
      completedLessons = 0
    }

    return {
      progress_percent: progressPercent,
      completed_lessons: completedLessons,
      total_lessons: totalLessons,
      server_computed: true, // signal to frontend this is from server data
    }
  },

  async updateProgress(userId: string | undefined, courseId: string, progress: number) {
    if (!userId) {
      throw new Error('Authentication required')
    }

    // SECURITY: Validate progress value is a finite number between 0 and 100
    if (typeof progress !== 'number' || !Number.isFinite(progress)) {
      throw new Error('Invalid progress value: must be a finite number')
    }
    const clampedProgress = Math.min(100, Math.max(0, progress))

    // Server-computed progress: derive from actual test result performance
    // Client cannot arbitrarily set progress; this value is computed from real data
    const result = await prisma.testResult.findFirst({
      where: { userId, testId: courseId },
      select: { score: true, passed: true, completedAt: true },
      orderBy: { startedAt: 'desc' },
    })

    // SECURITY: Cannot mark 100% complete without having attempted and passed the test
    // This prevents users from faking 100% course completion without doing the work
    if (clampedProgress >= 100) {
      if (!result || !result.passed) {
        // Anti-cheat: cannot claim 100% without actually passing
        throw new AppError('Cannot claim 100% completion without passing the test', 409)
      }
    }

    let serverComputedProgress = 0
    if (result) {
      // If passed: 100% complete. If attempted but not passed: 50% (in progress).
      // If just started: 10% (started).
      if (result.passed) {
        serverComputedProgress = 100
      } else if (result.completedAt) {
        serverComputedProgress = Math.min(99, Math.max(0, result.score ?? 50))
      } else {
        serverComputedProgress = 10 // in progress
      }
    }

    // SERVER-COMPUTED ENFORCEMENT: server-computed progress caps client claim.
    // Client can never inflate beyond what server computed (Canonical Course Contract).
    const effectiveProgress = Math.min(clampedProgress, serverComputedProgress)

    await prisma.enrollment.updateMany({
      where: {
        userId,
        courseId,
        status: 'ACTIVE',
        source: 'PRACTICE',
        progress: { lt: effectiveProgress },
      },
      data: { progress: effectiveProgress },
    })
    return { enrollment: { progress: effectiveProgress } }
  },
}
