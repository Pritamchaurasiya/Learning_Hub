import { z } from 'zod'
import { getStudyPlan, getReviewBatch, checkReview } from '../../services/studyPlan'
import { Router } from 'express'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../prismaClient'
import { authenticate } from '../../middleware/authMiddleware'
import { asyncHandler } from '../../utils/errorHandler'
import {
  sendSuccess,
  sendConflict,
  sendNotFound,
  sendValidationError,
} from '../../utils/responseHelper'

const router = Router()
// Cache one bounded list of public titles per instance. Never share user-specific
// fields (saves, interests, progress) between requests. Failed reads are retried.
async function readCatalog() {
  const available = { kind: 'lesson', archived: false, publishedAt: { lte: new Date() } }
  const paths = await prisma.exam.findMany({
    where: { isActive: true, deletedAt: null, studyItems: { some: available } },
    select: {
      name: true,
      slug: true,
      studyItems: {
        where: available,
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        take: 1,
        select: { id: true, title: true },
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: 48,
  })
  return paths.flatMap(({ name, slug, studyItems }) =>
    studyItems.map(lesson => ({ name, slug, lesson }))
  )
}

let catalog: Awaited<ReturnType<typeof readCatalog>> | undefined
let expiresAt = 0
let pending: ReturnType<typeof readCatalog> | undefined
function publicCatalog() {
  if (catalog && Date.now() < expiresAt) return catalog
  pending ??= readCatalog()
    .then(data => {
      catalog = data
      expiresAt = Date.now() + 60000
      return data
    })
    .finally(() => {
      pending = undefined
    })
  return pending
}

router.get(
  '/study/catalog',
  asyncHandler(async (_req, res) => {
    const data = await publicCatalog()
    sendSuccess(res, data)
  })
)

router.use(['/study', '/updates'], authenticate, (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store')
  next()
})

router.get(
  '/study/paths',
  asyncHandler(async (_req, res) => {
    const paths = await prisma.exam.findMany({
      where: { isActive: true, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        countryId: true,
        country: { select: { name: true, code: true, id: true } },
        subjects: {
          where: { deletedAt: null },
          select: { id: true, name: true, slug: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 200,
    })
    sendSuccess(res, paths)
  })
)

function studyView(read: typeof getStudyPlan | typeof getReviewBatch) {
  return asyncHandler(async (req, res) => {
    const { examId } = req.query
    if (examId !== undefined && (typeof examId !== 'string' || !examId || examId.length > 128)) {
      sendValidationError(res, 'Invalid study focus')
      return
    }
    sendSuccess(res, await read(req.user!.userId, examId))
  })
}

router.get('/study/today', studyView(getStudyPlan))
router.get('/study/review', studyView(getReviewBatch))

const identifier = z.string().min(1).max(128)
const submission = z
  .object({
    id: identifier,
    questionId: identifier,
    revision: z.number().int().min(0).max(2147483646),
    selected: z.array(identifier).min(1).max(50),
  })
  .strict()
router.post(
  '/study/review',
  asyncHandler(async (req, res) => {
    const input = submission.safeParse(req.body)
    if (!input.success) return sendValidationError(res, 'Choose an answer from this question')
    const result = await checkReview(req.user!.userId, input.data)
    if (result.status === 'stale')
      return sendConflict(res, 'This review has changed. Refresh your questions.')
    if (result.status === 'invalid')
      return sendValidationError(res, 'Choose an answer from this question')
    sendSuccess(res, result)
  })
)

function list(kind: 'lesson' | 'notice') {
  return asyncHandler(async (req, res) => {
    const { examId, cursor, id } = req.query
    for (const value of [examId, cursor, id]) {
      if (value !== undefined && (typeof value !== 'string' || !value || value.length > 128)) {
        sendValidationError(res, 'Invalid study filter')
        return
      }
    }
    const hasNullByte = (val: unknown) => typeof val === 'string' && val.includes('\0')
    if (hasNullByte(examId) || hasNullByte(id) || hasNullByte(cursor) || hasNullByte(req.query.q)) {
      return sendValidationError(res, 'Invalid filter parameter')
    }
    const now = new Date()
    const userId = req.user!.userId
    const where: Prisma.StudyItemWhereInput = {
      kind,
      archived: false,
      exam: { isActive: true, deletedAt: null },
      publishedAt: { lte: now },
    }
    if (typeof examId === 'string') where.examId = examId
    if (typeof id === 'string') where.id = id
    // Filter before the cursor so an empty first page cannot hide notices.
    if (kind === 'notice' && req.query.source === 'official') where.url = { startsWith: 'https://' }
    if (kind === 'notice' && req.query.source === 'internal') where.source = 'LearningHub'
    if (req.query.saved === 'true') where.saves = { some: { userId } }
    const upcoming = kind === 'notice' && req.query.when === 'upcoming'
    if (kind === 'notice') {
      const { when, q } = req.query
      if (
        (when !== undefined && when !== 'recent' && !upcoming) ||
        (q !== undefined && (typeof q !== 'string' || q.length > 150))
      ) {
        return sendValidationError(res, 'Invalid notice filter')
      }
      // Calendar days in Asia/Kolkata. Include events earlier today even if they
      // were stored at midnight. Undated notices stay in the regular feed.
      const day = 86400000
      const offset = 330 * 60000
      const today = Math.floor((now.getTime() + offset) / day) * day - offset
      if (upcoming) where.eventAt = { gte: new Date(today) }
      if (when === 'recent') where.publishedAt = { gte: new Date(today - 6 * day), lte: now }
      if (typeof q === 'string' && q.trim()) {
        const words = Array.from(new Set(q.trim().toLowerCase().split(/\s+/))).slice(0, 8)
        where.AND = words.map(word => {
          const match = {
            contains: word.replace(/[\\%_]/g, char => `\\${char}`),
            mode: 'insensitive' as const,
          }
          return {
            OR: [
              { title: match },
              { summary: match },
              { detail: match },
              { source: match },
              { takeaway: match },
              { exam: { name: match } },
              { exam: { slug: match } },
            ],
          }
        })
      }
    }
    const items = await prisma.studyItem.findMany({
      where,
      orderBy: upcoming
        ? [{ eventAt: 'asc' }, { id: 'asc' }]
        : [{ publishedAt: 'desc' }, { id: 'asc' }],
      take: 49,
      ...(typeof cursor === 'string' ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        exam: { select: { name: true, slug: true } },
        saves: { where: { userId }, select: { savedAt: true } },
        interests: { where: { userId }, select: { createdAt: true } },
      },
    })
    const rows = items.slice(0, 48).map(({ saves, interests, ...item }) => ({
      ...item,
      saved: Boolean(saves.length),
      interested: Boolean(interests.length),
    }))
    sendSuccess(res, rows, undefined, 200, { next: items.length > 48 ? rows.at(-1)?.id : null })
  })
}
router.get('/study/lessons', list('lesson'))
router.get('/updates', list('notice'))

router.put(
  '/study/saved/:id',
  asyncHandler(async (req, res) => {
    const itemId = String(req.params.id)
    const userId = req.user!.userId
    const item = await prisma.studyItem.findFirst({
      where: {
        id: itemId,
        archived: false,
        publishedAt: { lte: new Date() },
        exam: { isActive: true, deletedAt: null },
      },
      select: { id: true },
    })
    if (!item) {
      sendNotFound(res, 'Resource unavailable')
      return
    }
    await prisma.studySave.upsert({
      where: { userId_itemId: { userId, itemId } },
      create: { userId, itemId },
      update: {},
    })
    sendSuccess(res, { saved: true })
  })
)

router.delete(
  '/study/saved/:id',
  asyncHandler(async (req, res) => {
    await prisma.studySave.deleteMany({
      where: { userId: req.user!.userId, itemId: String(req.params.id) },
    })
    sendSuccess(res, { saved: false })
  })
)
router.put(
  '/study/interest/:id',
  asyncHandler(async (req, res) => {
    const itemId = String(req.params.id)
    const userId = req.user!.userId
    const item = await prisma.studyItem.findFirst({
      where: {
        id: itemId,
        kind: 'lesson',
        archived: false,
        publishedAt: { lte: new Date() },
        exam: { isActive: true, deletedAt: null },
      },
      select: { id: true },
    })
    if (!item) {
      sendNotFound(res, 'Lesson unavailable')
      return
    }
    await prisma.courseInterest.upsert({
      where: { userId_itemId: { userId, itemId } },
      create: { userId, itemId },
      update: {},
    })
    sendSuccess(res, { interested: true })
  })
)
router.delete(
  '/study/interest/:id',
  asyncHandler(async (req, res) => {
    await prisma.courseInterest.deleteMany({
      where: { userId: req.user!.userId, itemId: String(req.params.id) },
    })
    sendSuccess(res, { interested: false })
  })
)
export default router
