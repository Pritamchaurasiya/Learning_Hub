import express from 'express'
import request from 'supertest'
import { prisma } from '../../src/prismaClient'
import { ebooksController } from '../../src/controllers/ebooksController'

jest.mock('../../src/prismaClient', () => ({
  prisma: {
    ebookChapter: {
      findFirst: jest.fn(),
    },
    ebookHighlight: {
      create: jest.fn(),
    },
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
app.post('/ebooks/:id/highlights', ebooksController.saveHighlight)

describe('Ebook highlights', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    authenticated = true
  })

  it(
    'validates and creates a highlight only after confirming the chapter belongs to the book',
    async () => {
    const created = { id: 'hl-1', userId: 'reader-1', ebookId: 'book-1' }
    ;(prisma.ebookChapter.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'chapter-1' })
    ;(prisma.ebookHighlight.create as jest.Mock).mockResolvedValueOnce(created)

    const response = await request(app)
      .post('/ebooks/book-1/highlights')
      .send({
        chapterId: 'chapter-1',
        text: '  Important concept  ',
        color: 'coral',
        startOffset: 12,
        note: '  Revise this  ',
      })
      .expect(201)

    expect(prisma.ebookChapter.findFirst).toHaveBeenCalledWith({
      where: { id: 'chapter-1', ebookId: 'book-1' },
      select: { id: true },
    })
    expect(prisma.ebookHighlight.create).toHaveBeenCalledWith({
      data: {
        userId: 'reader-1',
        ebookId: 'book-1',
        chapterId: 'chapter-1',
        text: 'Important concept',
        color: 'coral',
        startOffset: 12,
        endOffset: 29,
        note: 'Revise this',
      },
    })
    expect(response.body.data).toEqual(created)
  })

  it('rejects a chapter that belongs to another book without writing a highlight', async () => {
    ;(prisma.ebookChapter.findFirst as jest.Mock).mockResolvedValueOnce(null)

    const response = await request(app)
      .post('/ebooks/book-1/highlights')
      .send({ chapterId: 'chapter-from-book-2', text: 'A passage' })
      .expect(404)

    expect(response.body.message).toBe('Chapter not found in this book')
    expect(prisma.ebookHighlight.create).not.toHaveBeenCalled()
  })

  it.each([
    ['empty text', { chapterId: 'chapter-1', text: '   ' }],
    ['unsupported color', { chapterId: 'chapter-1', text: 'A passage', color: 'orange' }],
    ['negative offset', { chapterId: 'chapter-1', text: 'A passage', startOffset: -1 }],
    ['fractional offset', { chapterId: 'chapter-1', text: 'A passage', startOffset: 1.5 }],
    [
      'reversed offsets',
      { chapterId: 'chapter-1', text: 'A passage', startOffset: 8, endOffset: 7 },
    ],
    ['oversized note', { chapterId: 'chapter-1', text: 'A passage', note: 'n'.repeat(2001) }],
    ['oversized text', { chapterId: 'chapter-1', text: 'x'.repeat(5001) }],
  ])('rejects invalid highlight data: %s', async (_label, payload) => {
    const response = await request(app).post('/ebooks/book-1/highlights').send(payload).expect(400)

    expect(response.body.message).toBe('Invalid highlight data')
    expect(prisma.ebookChapter.findFirst).not.toHaveBeenCalled()
    expect(prisma.ebookHighlight.create).not.toHaveBeenCalled()
  })

  it('requires an authenticated reader', async () => {
    authenticated = false

    const response = await request(app)
      .post('/ebooks/book-1/highlights')
      .send({ chapterId: 'chapter-1', text: 'A passage' })
      .expect(401)

    expect(response.body.message).toBe('Authentication required')
    expect(prisma.ebookChapter.findFirst).not.toHaveBeenCalled()
    expect(prisma.ebookHighlight.create).not.toHaveBeenCalled()
  })
})
