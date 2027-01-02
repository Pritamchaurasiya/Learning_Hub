import express, { type NextFunction, type Request, type Response } from 'express'
import request from 'supertest'
import { ebooksController } from '../../src/controllers/ebooksController'
import { prisma } from '../../src/prismaClient'

jest.mock('../../src/prismaClient', () => ({
  prisma: {
    ebookChapter: { findFirst: jest.fn() },
    ebookReadingProgress: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  },
}))

const database = prisma as unknown as {
  ebookChapter: { findFirst: jest.Mock }
  ebookReadingProgress: { findUnique: jest.Mock; upsert: jest.Mock }
}

const app = express()
app.use(express.json())
app.use((req: Request, _res: Response, next: NextFunction) => {
  ;(req as Request & { user: { userId: string } }).user = { userId: 'reader-1' }
  next()
})
app.get('/reading/:id', ebooksController.getProgress)
app.post('/reading/:id', ebooksController.saveProgress)

describe('ebook reading position persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns the persisted block offset without allowing shared caching', async () => {
    database.ebookReadingProgress.findUnique.mockResolvedValue({
      lastChapterId: 'chapter-3',
      percentComplete: 40,
      lastBlock: 18,
      lastBlockFraction: 0.45,
      lastReadAt: new Date('2026-12-28T03:00:00.000Z'),
    })

    const response = await request(app).get('/reading/book-1').expect(200)

    expect(response.headers['cache-control']).toContain('private')
    expect(response.headers['cache-control']).toContain('no-store')
    expect(response.body.data).toMatchObject({
      lastChapterId: 'chapter-3',
      lastBlock: 18,
      lastBlockFraction: 0.45,
    })
    expect(database.ebookReadingProgress.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_ebookId: { userId: 'reader-1', ebookId: 'book-1' } },
        select: expect.objectContaining({ lastBlock: true, lastBlockFraction: true }),
      })
    )
  })

  it('validates offsets and saves the position against a chapter in the requested book', async () => {
    database.ebookChapter.findFirst.mockResolvedValue({ id: 'chapter-3' })
    database.ebookReadingProgress.upsert.mockResolvedValue({
      lastChapterId: 'chapter-3',
      percentComplete: 40,
      lastBlock: 18,
      lastBlockFraction: 0.45,
      lastReadAt: new Date('2026-12-28T03:00:00.000Z'),
    })

    const response = await request(app)
      .post('/reading/book-1')
      .send({
        chapterId: 'chapter-3',
        progressPercent: 40,
        blockIndex: 18,
        blockFraction: 0.45,
      })
      .expect(200)

    expect(response.body.data).toMatchObject({
      lastBlock: 18,
      lastBlockFraction: 0.45,
    })
    expect(database.ebookChapter.findFirst).toHaveBeenCalledWith({
      where: { id: 'chapter-3', ebookId: 'book-1' },
      select: { id: true },
    })
    expect(database.ebookReadingProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_ebookId: { userId: 'reader-1', ebookId: 'book-1' } },
        update: expect.objectContaining({
          lastChapterId: 'chapter-3',
          percentComplete: 40,
          lastBlock: 18,
          lastBlockFraction: 0.45,
        }),
        create: expect.objectContaining({
          userId: 'reader-1',
          ebookId: 'book-1',
          lastBlock: 18,
          lastBlockFraction: 0.45,
        }),
        select: expect.objectContaining({ lastBlock: true, lastBlockFraction: true }),
      })
    )
  })

  it('rejects out-of-range or non-integer block offsets before querying the database', async () => {
    await request(app)
      .post('/reading/book-1')
      .send({
        chapterId: 'chapter-3',
        progressPercent: 40,
        blockIndex: 1.5,
        blockFraction: 0.25,
      })
      .expect(400)

    await request(app)
      .post('/reading/book-1')
      .send({
        chapterId: 'chapter-3',
        progressPercent: 40,
        blockIndex: 1,
        blockFraction: 1.01,
      })
      .expect(400)

    expect(database.ebookChapter.findFirst).not.toHaveBeenCalled()
    expect(database.ebookReadingProgress.upsert).not.toHaveBeenCalled()
  })
})
