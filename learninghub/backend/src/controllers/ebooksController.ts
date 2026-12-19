import { Request, Response, NextFunction } from 'express'
import { prisma } from '../prismaClient'
import { asyncHandler } from '../middleware/asyncHandler'
import {
  sendError,
  sendSuccess,
  sendNotFound,
  sendValidationError,
  sendUnauthorized,
} from '../utils/responseHelper'
import { z } from 'zod'

const progressSchema = z.object({
  chapterId: z.string().min(1).max(160),
  progressPercent: z.number().min(0).max(100).optional(),
})

export const ebooksController = {
  getEbooks: asyncHandler(async (req, res) => {
    const { category, search } = z
      .object({
        category: z.string().trim().max(128).optional(),
        search: z.string().trim().max(150).optional(),
      })
      .parse(req.query)
    const books = await prisma.ebook.findMany({
      where: {
        publishedAt: { lte: new Date() },
        ...(category && category !== 'All' ? { category } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
                { author: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { _count: { select: { chapters: true } } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
    })
    sendSuccess(
      res,
      books.map(({ _count, ...book }) => ({ ...book, totalChapters: _count.chapters }))
    )
  }),

  getEbookById: asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const book = await prisma.ebook.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
        publishedAt: { lte: new Date() },
      },
    })
    if (!book) return sendNotFound(res, 'Ebook not found')
    sendSuccess(res, book)
  }),

  getChapters: asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const chapters = await prisma.ebookChapter.findMany({
      where: { ebook: { OR: [{ id }, { slug: id }], publishedAt: { lte: new Date() } } },
      orderBy: { order: 'asc' },
    })
    sendSuccess(res, chapters)
  }),

  getChapterById: asyncHandler(async (req, res) => {
    const id = String(req.params.id)
    const chapter = await prisma.ebookChapter.findFirst({
      where: {
        id: String(req.params.chapterId),
        ebook: { OR: [{ id }, { slug: id }], publishedAt: { lte: new Date() } },
      },
    })
    if (!chapter) return sendNotFound(res, 'Chapter not found')
    sendSuccess(res, chapter)
  }),

  readingList: asyncHandler(async (req, res) => {
    const userId = req.user?.userId
    if (!userId) return sendUnauthorized(res)
    res.set('Cache-Control', 'private, no-store')
    sendSuccess(
      res,
      await prisma.ebookReadingProgress.findMany({
        where: { userId, ebook: { publishedAt: { lte: new Date() } } },
        select: { ebookId: true, lastChapterId: true, lastReadAt: true },
        orderBy: { lastReadAt: 'desc' },
      })
    )
  }),

  saveProgress: asyncHandler(async (req, res) => {
    const userId = req.user?.userId
    if (!userId) return sendUnauthorized(res)
    const ebookId = String(req.params.id)
    const { chapterId, progressPercent } = progressSchema.parse(req.body)
    const chapter = await prisma.ebookChapter.findFirst({
      where: { id: chapterId, ebookId, ebook: { publishedAt: { lte: new Date() } } },
      select: { id: true },
    })
    if (!chapter) return sendValidationError(res, 'Choose a chapter from this ebook.')
    const data = {
      lastChapterId: chapterId,
      percentComplete: progressPercent,
      lastReadAt: new Date(),
    }
    const progress = await prisma.ebookReadingProgress.upsert({
      where: { userId_ebookId: { userId, ebookId } },
      create: { userId, ebookId, ...data },
      update: data,
      select: { lastChapterId: true, percentComplete: true },
    })
    sendSuccess(res, {
      ebookId,
      chapterId: progress.lastChapterId,
      progressPercent: progress.percentComplete,
    })
  }),

  async getHighlights(req: Request, res: Response, next: NextFunction) {
    try {
      const ebookId = String(req.params.id)
      const userId = (req as any).user?.userId
      if (!userId) {
        return res.json({ status: 'success', data: [] })
      }
      const highlights = await (prisma as any).ebookHighlight.findMany({
        where: { userId, ebookId },
        orderBy: { createdAt: 'desc' },
      })
      return res.json({ status: 'success', data: highlights })
    } catch (err) {
      return next(err)
    }
  },

  async saveHighlight(req: Request, res: Response, next: NextFunction) {
    try {
      const ebookId = String(req.params.id)
      const userId = (req as any).user?.userId
      if (!userId) {
        return res.status(401).json({ status: 'error', message: 'Authentication required' })
      }
      const { chapterId, text, color, startOffset, endOffset, note } = req.body
      if (!chapterId || !text) {
        return res.status(400).json({ status: 'error', message: 'chapterId and text required' })
      }
      const highlight = await (prisma as any).ebookHighlight.create({
        data: {
          userId,
          ebookId,
          chapterId,
          text: String(text),
          color: color ? String(color) : 'yellow',
          startOffset: typeof startOffset === 'number' ? startOffset : 0,
          endOffset: typeof endOffset === 'number' ? endOffset : text.length,
          note: note ? String(note) : null,
        },
      })
      return res.status(201).json({ status: 'success', data: highlight })
    } catch (err) {
      return next(err)
    }
  },

  async deleteHighlight(req: Request, res: Response, next: NextFunction) {
    try {
      const { id, highlightId } = req.params
      const userId = (req as any).user?.userId
      if (!userId) {
        return res.status(401).json({ status: 'error', message: 'Authentication required' })
      }
      await (prisma as any).ebookHighlight.deleteMany({
        where: { id: highlightId, userId, ebookId: id },
      })
      return res.json({ status: 'success', data: { deleted: true } })
    } catch (err) {
      return next(err)
    }
  },

  // Legacy clients can still request a source-based digest without an AI subscription.
  summarizeChapterAI: asyncHandler(async (req, res) => {
    const text = z
      .string()
      .trim()
      .min(1)
      .max(100000)
      .parse(req.body.chapterContent ?? req.body.content)
    const passages = text
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 35 && !line.startsWith('#'))
      .slice(0, 6)
    const summary = (passages.shift() ?? text).slice(0, 600)
    const payload = {
      summary,
      keyTakeaways: passages.map(line => line.slice(0, 400)),
      definitions: [],
      mode: 'extract',
    }
    res.json({ status: 'success', ...payload, data: payload })
  }),

  explainParagraphAI: asyncHandler(async (_req, res) => {
    sendError(res, 'Open the passage in AI Tutor for an explanation.', 410, 'USE_TUTOR')
  }),
}
