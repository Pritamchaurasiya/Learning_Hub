import express from 'express'
import request from 'supertest'
import { prisma } from '../../src/prismaClient'
import { ebooksController } from '../../src/controllers/ebooksController'

jest.mock('../../src/prismaClient', () => ({
  prisma: {
    ebookChapter: {
      findFirst: jest.fn(),
    },
    ebookReadingProgress: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}))

const app = express()
app.use(express.json())
let authenticated = true
app.use((req, _res, next) => {
  if (authenticated) {
    Object.defineProperty(req, 'user', {
      configurable: true,
      value: { userId: 'reader-1' },
    })
  }
  next()
})
app.post('/ebooks/:id/progress', ebooksController.saveProgress)

describe('Ebook reading progress', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    authenticated = true
    ;(prisma.$transaction as jest.Mock).mockImplementation(
      async (callback: (transaction: unknown) => Promise<unknown>) => callback(prisma)
    )
    ;(prisma.ebookChapter.findFirst as jest.Mock).mockResolvedValue({ id: 'chapter-1' })
    ;(prisma.ebookReadingProgress.findUnique as jest.Mock).mockResolvedValue(null)
    ;(prisma.ebookReadingProgress.upsert as jest.Mock).mockImplementation(
      async ({ update }) => ({ ...update })
    )
  })

  it('persists new progress for a chapter belonging to the requested ebook', async () => {
    await request(app)
      .post('/ebooks/book-1/progress')
      .send({ chapterId: 'chapter-1', progressPercent: 42.5 })
      .expect(200)

    expect(prisma.ebookChapter.findFirst).toHaveBeenCalledWith({
      where: { id: 'chapter-1', ebookId: 'book-1' },
      select: { id: true },
    })
    expect(prisma.ebookReadingProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_ebookId: { userId: 'reader-1', ebookId: 'book-1' } },
        update: expect.objectContaining({
          lastChapterId: 'chapter-1',
          percentComplete: 42.5,
        }),
        create: expect.objectContaining({
          userId: 'reader-1',
          ebookId: 'book-1',
          lastChapterId: 'chapter-1',
          percentComplete: 42.5,
        }),
      })
    )
  })

  it('keeps the best progress when the reader returns to an earlier chapter', async () => {
    ;(prisma.ebookReadingProgress.findUnique as jest.Mock).mockResolvedValueOnce({
      percentComplete: 82,
    })

    const response = await request(app)
      .post('/ebooks/book-1/progress')
      .send({ chapterId: 'chapter-1', progressPercent: 24 })
      .expect(200)

    expect(prisma.ebookReadingProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          lastChapterId: 'chapter-1',
          percentComplete: 82,
        }),
        create: expect.objectContaining({ percentComplete: 82 }),
      })
    )
    expect(response.body.data.percentComplete).toBe(82)
  })

  it('rejects a chapter that does not belong to the ebook', async () => {
    ;(prisma.ebookChapter.findFirst as jest.Mock).mockResolvedValueOnce(null)

    const response = await request(app)
      .post('/ebooks/book-1/progress')
      .send({ chapterId: 'chapter-from-book-2', progressPercent: 30 })
      .expect(404)

    expect(response.body.message).toBe('Chapter not found in this book')
    expect(prisma.ebookReadingProgress.upsert).not.toHaveBeenCalled()
  })

  it('rejects progress outside the valid range', async () => {
    await request(app)
      .post('/ebooks/book-1/progress')
      .send({ chapterId: 'chapter-1', progressPercent: 101 })
      .expect(400)

    expect(prisma.ebookChapter.findFirst).not.toHaveBeenCalled()
    expect(prisma.ebookReadingProgress.upsert).not.toHaveBeenCalled()
  })

  it('requires an authenticated reader', async () => {
    authenticated = false

    await request(app)
      .post('/ebooks/book-1/progress')
      .send({ chapterId: 'chapter-1', progressPercent: 30 })
      .expect(401)

    expect(prisma.ebookReadingProgress.upsert).not.toHaveBeenCalled()
  })
})
