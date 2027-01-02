import { Request, Response } from 'express'
import { prisma } from '../prismaClient'
import { asyncHandler } from '../utils/errorHandler'
import { sendSuccess, sendError, sendNotFound } from '../utils/responseHelper'

// Bounded in-memory store for unauthenticated guest fallback (LRU eviction)
const guestBookmarks = new Map<string, any[]>()
const MAX_GUEST_ENTRIES = 500
const MAX_GUEST_ITEMS = 50

function setGuestBookmarksLru(userId: string, items: any[]): void {
  if (guestBookmarks.has(userId)) {
    guestBookmarks.delete(userId)
  } else if (guestBookmarks.size >= MAX_GUEST_ENTRIES) {
    const oldestKey = guestBookmarks.keys().next().value
    if (oldestKey) guestBookmarks.delete(oldestKey)
  }
  guestBookmarks.set(userId, items)
}

function getGuestBookmarksLru(userId: string): any[] | undefined {
  const list = guestBookmarks.get(userId)
  if (!list) return undefined
  guestBookmarks.delete(userId)
  guestBookmarks.set(userId, list)
  return list
}

function resolveUserId(req: Request): { userId: string; isGuest: boolean } {
  if (req.user?.userId) return { userId: req.user.userId, isGuest: false }
  const guestHeader = req.headers['x-guest-id']
  if (typeof guestHeader === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(guestHeader.trim())) {
    return { userId: `guest_${guestHeader.trim()}`, isGuest: true }
  }
  const cleanIp = (req.ip || 'anonymous').replace(/[^a-zA-Z0-9_.-]/g, '')
  return { userId: `guest_${cleanIp}`, isGuest: true }
}

export const getBookmarks = asyncHandler(async (req: Request, res: Response) => {
  const { userId, isGuest } = resolveUserId(req)

  if (!isGuest) {
    // Authenticated user: retrieve only bookmarks for published, non-deleted tests.
    const qBookmarks = await prisma.questionBookmark.findMany({
      where: { userId, question: { test: { isPublished: true, deletedAt: null } } },
      include: {
        question: {
          select: {
            id: true,
            text: true,
            type: true,
            difficulty: true,
            points: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })

    if (qBookmarks.length > 0) {
      const formatted = qBookmarks.map((b: any) => ({
        id: b.questionId,
        bookmarkId: b.id,
        title: b.question.text.substring(0, 100),
        type: b.question.type,
        difficulty: b.question.difficulty,
        totalMarks: b.question.points,
        notes: b.notes,
        createdAt: b.createdAt,
      }))
      sendSuccess(res, formatted, undefined, 200, { count: formatted.length })
      return
    }
  }

  // Fallback / guest or initial recommendations
  const guestList = getGuestBookmarksLru(userId)
  if (guestList && guestList.length > 0) {
    sendSuccess(res, guestList, undefined, 200, { count: guestList.length })
    return
  }

  // Retrieve published tests as initial catalog bookmarks
  const tests = await prisma.test.findMany({
    where: { isPublished: true, deletedAt: null },
    take: 3,
    select: {
      id: true,
      title: true,
      description: true,
      difficulty: true,
      timeLimit: true,
      totalMarks: true,
      createdAt: true,
    },
  })

  if (isGuest) {
    setGuestBookmarksLru(userId, tests)
  }

  sendSuccess(res, tests, undefined, 200, { count: tests.length })
})

export const addBookmark = asyncHandler(async (req: Request, res: Response) => {
  const { userId, isGuest } = resolveUserId(req)
  const { courseId, testId, questionId, course_id, question_id, notes } = req.body ?? {}
  const rawTarget = questionId || question_id || testId || courseId || course_id
  if (typeof rawTarget !== 'string' || !rawTarget.trim() || rawTarget.trim().length > 160) {
    sendError(res, 'Target ID is required', 400, 'INVALID_INPUT')
    return
  }
  const targetId = rawTarget.trim()
  const safeNotes = typeof notes === 'string' ? notes.slice(0, 1000) : null

  if (!isGuest) {
    // Only allow bookmarking questions belonging to published, non-deleted tests.
    const question = await prisma.question.findFirst({
      where: { id: targetId, test: { isPublished: true, deletedAt: null } },
      select: { id: true },
    })

    if (question) {
      await prisma.questionBookmark.upsert({
        where: {
          userId_questionId: {
            userId,
            questionId: targetId,
          },
        },
        create: {
          userId,
          questionId: targetId,
          notes: safeNotes,
        },
        update: {
          notes: safeNotes,
        },
      })
      sendSuccess(res, { bookmarked: true }, 'Bookmark saved to database')
      return
    }
  }

  // Only allow bookmarking real published, non-deleted tests (never invent placeholders).
  const test = await prisma.test.findFirst({
    where: { id: targetId, isPublished: true, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      difficulty: true,
      timeLimit: true,
      totalMarks: true,
    },
  })
  if (!test) {
    sendNotFound(res, 'Bookmark target not found')
    return
  }

  const list = getGuestBookmarksLru(userId) ?? []
  if (!list.some(b => b.id === targetId)) {
    if (list.length >= MAX_GUEST_ITEMS) {
      sendError(res, `Bookmark limit (${MAX_GUEST_ITEMS}) reached`, 400, 'INVALID_INPUT')
      return
    }
    list.push(test)
  }
  setGuestBookmarksLru(userId, list)

  sendSuccess(res, { bookmarked: true }, 'Bookmark added')
})

export const removeBookmark = asyncHandler(async (req: Request, res: Response) => {
  const { userId, isGuest } = resolveUserId(req)
  const rawId = req.params.id
  if (typeof rawId !== 'string' || !rawId.trim() || rawId.trim().length > 160) {
    sendError(res, 'Invalid bookmark ID', 400, 'INVALID_INPUT')
    return
  }
  const id = rawId.trim()

  if (!isGuest) {
    await prisma.questionBookmark.deleteMany({
      where: {
        userId,
        questionId: id,
      },
    })
  }

  const list = getGuestBookmarksLru(userId)
  if (list) {
    const filtered = list.filter(b => b.id !== id)
    if (filtered.length === 0) {
      guestBookmarks.delete(userId)
    } else {
      setGuestBookmarksLru(userId, filtered)
    }
  }

  sendSuccess(res, { bookmarked: false }, 'Bookmark removed')
})
